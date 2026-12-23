using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Medot.LiveTuning
{
    public sealed class MedotTuningIpcClient : IDisposable
    {
        private const int MaxMessageBytes = 1024 * 1024;

        private readonly object _handlersLock = new();
        private readonly Dictionary<string, Action<JsonElement>> _handlers = new();
        private readonly ConcurrentQueue<(string Key, JsonElement Value)> _pending = new();
        private readonly ConcurrentQueue<bool> _pendingAlwaysOnTop = new();
        private readonly CancellationTokenSource _cts = new();
        private Action<bool>? _alwaysOnTopHandler;
        private Task? _loopTask;

        public void Register(string key, Action<JsonElement> handler)
        {
            lock (_handlersLock)
            {
                _handlers[key] = handler;
            }
        }

        public void SetAlwaysOnTopHandler(Action<bool> handler)
        {
            lock (_handlersLock)
            {
                _alwaysOnTopHandler = handler;
            }
        }

        public void Start(string targetName = "rmva-godot")
        {
            var url = Environment.GetEnvironmentVariable("MEDOT_TUNING_IPC_URL");
            var token = Environment.GetEnvironmentVariable("MEDOT_TUNING_IPC_TOKEN") ?? string.Empty;
            if (string.IsNullOrWhiteSpace(url)) return;
            _loopTask = Task.Run(() => RunLoopAsync(url, token, targetName, _cts.Token));
        }

        public void DrainOnMainThread()
        {
            while (_pending.TryDequeue(out var item))
            {
                Action<JsonElement>? handler;
                lock (_handlersLock)
                {
                    _handlers.TryGetValue(item.Key, out handler);
                }
                handler?.Invoke(item.Value);
            }
            Action<bool>? alwaysOnTopHandler;
            lock (_handlersLock)
            {
                alwaysOnTopHandler = _alwaysOnTopHandler;
            }
            while (_pendingAlwaysOnTop.TryDequeue(out var alwaysOnTop))
            {
                alwaysOnTopHandler?.Invoke(alwaysOnTop);
            }
        }

        private async Task RunLoopAsync(string url, string token, string targetName, CancellationToken ct)
        {
            using var ws = new ClientWebSocket();
            try
            {
                await ws.ConnectAsync(new Uri(url), ct);
                string[] supportedKeys;
                lock (_handlersLock)
                {
                    supportedKeys = new string[_handlers.Count];
                    _handlers.Keys.CopyTo(supportedKeys, 0);
                }
                var hello = JsonSerializer.Serialize(new
                {
                    type = "hello",
                    token,
                    targetName,
                    supportedKeys
                });
                var helloBytes = Encoding.UTF8.GetBytes(hello);
                await ws.SendAsync(helloBytes, WebSocketMessageType.Text, true, ct);

                var buffer = new byte[16384];
                using var messageBuffer = new MemoryStream();
                while (ws.State == WebSocketState.Open && !ct.IsCancellationRequested)
                {
                    messageBuffer.SetLength(0);
                    var oversized = false;
                    while (true)
                    {
                        var result = await ws.ReceiveAsync(buffer.AsMemory(), ct);
                        if (result.MessageType == WebSocketMessageType.Close)
                        {
                            await CloseGracefullyAsync(ws, ct);
                            return;
                        }
                        if (result.MessageType != WebSocketMessageType.Text)
                        {
                            if (result.EndOfMessage) break;
                            continue;
                        }
                        if (!oversized)
                        {
                            if (messageBuffer.Length + result.Count > MaxMessageBytes)
                            {
                                oversized = true;
                                messageBuffer.SetLength(0);
                            }
                            else
                            {
                                messageBuffer.Write(buffer, 0, result.Count);
                            }
                        }
                        if (result.EndOfMessage)
                        {
                            break;
                        }
                    }
                    if (oversized || messageBuffer.Length == 0)
                    {
                        continue;
                    }
                    using var doc = JsonDocument.Parse(
                        messageBuffer.GetBuffer().AsMemory(0, (int)messageBuffer.Length));
                    var root = doc.RootElement;
                    if (root.TryGetProperty("type", out var tProp))
                    {
                        var msgType = tProp.GetString();
                        if (msgType == "set"
                            && root.TryGetProperty("key", out var kProp)
                            && root.TryGetProperty("value", out var vProp))
                        {
                            var key = kProp.GetString();
                            if (!string.IsNullOrEmpty(key))
                            {
                                _pending.Enqueue((key, vProp.Clone()));
                            }
                        }
                        else if (msgType == "window"
                            && root.TryGetProperty("alwaysOnTop", out var topProp)
                            && (topProp.ValueKind == JsonValueKind.True || topProp.ValueKind == JsonValueKind.False))
                        {
                            _pendingAlwaysOnTop.Enqueue(topProp.GetBoolean());
                        }
                    }
                }
            }
            catch
            {
            }
        }

        private static async Task CloseGracefullyAsync(ClientWebSocket ws, CancellationToken ct)
        {
            try
            {
                if (ws.State == WebSocketState.CloseReceived)
                {
                    await ws.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, string.Empty, ct);
                }
            }
            catch
            {
                // The peer may already have torn down the connection; nothing left to close.
            }
        }

        public void Dispose()
        {
            _cts.Cancel();
            _cts.Dispose();
        }
    }
}
