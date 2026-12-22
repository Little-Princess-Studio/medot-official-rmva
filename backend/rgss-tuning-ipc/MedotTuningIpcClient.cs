using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Medot.LiveTuning
{
    public sealed class MedotTuningIpcClient : IDisposable
    {
        private readonly Dictionary<string, Action<JsonElement>> _handlers = new();
        private readonly ConcurrentQueue<(string Key, JsonElement Value)> _pending = new();
        private readonly ConcurrentQueue<bool> _pendingAlwaysOnTop = new();
        private readonly CancellationTokenSource _cts = new();
        private Action<bool>? _alwaysOnTopHandler;
        private Task? _loopTask;

        public void Register(string key, Action<JsonElement> handler)
        {
            _handlers[key] = handler;
        }

        public void SetAlwaysOnTopHandler(Action<bool> handler)
        {
            _alwaysOnTopHandler = handler;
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
                if (_handlers.TryGetValue(item.Key, out var handler))
                {
                    handler(item.Value);
                }
            }
            while (_pendingAlwaysOnTop.TryDequeue(out var alwaysOnTop))
            {
                _alwaysOnTopHandler?.Invoke(alwaysOnTop);
            }
        }

        private async Task RunLoopAsync(string url, string token, string targetName, CancellationToken ct)
        {
            using var ws = new ClientWebSocket();
            try
            {
                await ws.ConnectAsync(new Uri(url), ct);
                var hello = JsonSerializer.Serialize(new
                {
                    type = "hello",
                    token,
                    targetName,
                    supportedKeys = _handlers.Keys
                });
                var helloBytes = Encoding.UTF8.GetBytes(hello);
                await ws.SendAsync(helloBytes, WebSocketMessageType.Text, true, ct);

                var buffer = new byte[16384];
                while (ws.State == WebSocketState.Open && !ct.IsCancellationRequested)
                {
                    var result = await ws.ReceiveAsync(buffer, ct);
                    if (result.MessageType == WebSocketMessageType.Close) break;
                    if (result.MessageType != WebSocketMessageType.Text) continue;
                    using var doc = JsonDocument.Parse(buffer.AsMemory(0, result.Count));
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

        public void Dispose()
        {
            _cts.Cancel();
            _cts.Dispose();
        }
    }
}
