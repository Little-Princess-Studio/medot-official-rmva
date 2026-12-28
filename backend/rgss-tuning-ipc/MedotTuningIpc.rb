module MedotTuningIpc
  DLL_NAME = 'medot_tuning_ws.dll'
  RETRY_INTERVAL = 2.0
  @started = false
  @connected = false
  @next_retry_at = 0.0
  @handlers = {}
  @poll_buf = "\0" * 16384

  def self.register(key, &block)
    @handlers[key.to_s] = block if block
  end

  def self.committed_value(card_id, key, default = nil)
    ['../.medot/tuning.json', '.medot/tuning.json'].each do |path|
      next unless File.exist?(path)
      raw = File.read(path)
      card_pat = /"#{Regexp.escape(card_id.to_s)}"\s*:\s*\{[\s\S]*?"values"\s*:\s*\{([\s\S]*?)\}/
      card_match = raw.match(card_pat)
      next unless card_match
      val_match = card_match[1].match(/"#{Regexp.escape(key.to_s)}"\s*:\s*([^,}\s]+)/)
      next unless val_match
      return parse_scalar(val_match[1])
    end
    default
  rescue Exception
    default
  end

  def self.close_ffi
    return unless @fn_close
    @fn_close.call
  rescue Exception
    nil
  end

  def self.start(target_name = 'rmva-native')
    return @connected if @started
    @started = false
    @connected = false
    url = ENV['MEDOT_TUNING_IPC_URL']
    token = ENV['MEDOT_TUNING_IPC_TOKEN'] || ''
    if url.nil? || url.empty? || !File.exist?(DLL_NAME)
      @next_retry_at = Time.now.to_f + RETRY_INTERVAL
      return false
    end

    @fn_connect = Win32API.new(DLL_NAME, 'medot_tuning_connect', 'P', 'I')
    @fn_send    = Win32API.new(DLL_NAME, 'medot_tuning_send', 'P', 'I')
    @fn_poll    = Win32API.new(DLL_NAME, 'medot_tuning_poll', 'PI', 'I')
    @fn_close   = Win32API.new(DLL_NAME, 'medot_tuning_close', 'V', 'I')

    url_buf = url.to_s.dup
    unless @fn_connect.call(url_buf) == 0
      @next_retry_at = Time.now.to_f + RETRY_INTERVAL
      return false
    end

    keys_json = @handlers.keys.map { |k| "\"#{k}\"" }.join(',')
    hello = "{\"type\":\"hello\",\"token\":\"#{token}\",\"targetName\":\"#{target_name}\",\"supportedKeys\":[#{keys_json}]}".dup
    unless @fn_send.call(hello) == 0
      close_ffi
      @next_retry_at = Time.now.to_f + RETRY_INTERVAL
      return false
    end

    @connected = true
    @started = true
    true
  rescue Exception
    close_ffi
    @connected = false
    @started = false
    @next_retry_at = Time.now.to_f + RETRY_INTERVAL
    false
  end

  def self.poll
    unless @started
      return if Time.now.to_f < @next_retry_at
      start
    end
    return unless @connected && @fn_poll

    loop do
      len = @fn_poll.call(@poll_buf, @poll_buf.bytesize)
      if len < 0
        # -2: not connected, -3: peer closed, -4: read/protocol error, -99: FFI panic
        close_ffi
        @connected = false
        @started = false
        @next_retry_at = Time.now.to_f + RETRY_INTERVAL
        break
      end
      break if len == 0

      msg = @poll_buf[0, len]
      dispatch_json(msg)
    end
  end

  def self.parse_scalar(raw_val)
    v = raw_val.to_s.strip
    if v.start_with?('"') && v.end_with?('"')
      v[1..-2]
    elsif v == 'true'
      true
    elsif v == 'false'
      false
    elsif v.include?('.')
      v.to_f
    else
      v.to_i
    end
  end

  def self.dispatch_json(raw)
    return unless raw
    if raw.include?('"type":"stage.') && defined?(MedotStageEdit) && MedotStageEdit.respond_to?(:handle_ipc_message)
      MedotStageEdit.handle_ipc_message(raw)
      return
    end
    return unless raw.include?('"type":"set"')
    key_match = raw.match(/"key"\s*:\s*"([^"]+)"/)
    val_match = raw.match(/"value"\s*:\s*([^,}]+)/)
    return unless key_match && val_match

    handler = @handlers[key_match[1]]
    handler.call(parse_scalar(val_match[1])) if handler
  end

  def self.stop
    close_ffi
    @connected = false
    @started = false
    @next_retry_at = 0.0
  end
end

if defined?(Graphics) && !Graphics.respond_to?(:medot_tuning_orig_update)
  class << Graphics
    alias medot_tuning_orig_update update
    def update
      MedotTuningIpc.poll
      medot_tuning_orig_update
    end
  end
end
