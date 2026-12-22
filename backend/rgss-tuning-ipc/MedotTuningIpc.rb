module MedotTuningIpc
  DLL_NAME = 'medot_tuning_ws.dll'
  @connected = false
  @handlers = {}
  @poll_buf = "\0" * 16384

  def self.register(key, &block)
    @handlers[key.to_s] = block if block
  end

  def self.start(target_name = 'rmva-native')
    url = ENV['MEDOT_TUNING_IPC_URL']
    token = ENV['MEDOT_TUNING_IPC_TOKEN'] || ''
    return false if url.nil? || url.empty?
    return false unless File.exist?(DLL_NAME)

    @fn_connect = Win32API.new(DLL_NAME, 'medot_tuning_connect', 'P', 'I')
    @fn_send    = Win32API.new(DLL_NAME, 'medot_tuning_send', 'P', 'I')
    @fn_poll    = Win32API.new(DLL_NAME, 'medot_tuning_poll', 'PI', 'I')
    @fn_close   = Win32API.new(DLL_NAME, 'medot_tuning_close', 'V', 'I')

    return false unless @fn_connect.call(url) == 0

    @connected = true
    keys_json = @handlers.keys.map { |k| "\"#{k}\"" }.join(',')
    hello = "{\"type\":\"hello\",\"token\":\"#{token}\",\"targetName\":\"#{target_name}\",\"supportedKeys\":[#{keys_json}]}"
    @fn_send.call(hello)
    true
  rescue Exception
    @connected = false
    false
  end

  def self.poll
    return unless @connected && @fn_poll

    loop do
      len = @fn_poll.call(@poll_buf, @poll_buf.bytesize)
      break if len <= 0

      msg = @poll_buf.byteslice(0, len)
      dispatch_json(msg)
    end
  end

  def self.dispatch_json(raw)
    return unless raw && raw.include?('"type":"set"')
    key_match = raw.match(/"key"\s*:\s*"([^"]+)"/)
    val_match = raw.match(/"value"\s*:\s*([^,}]+)/)
    return unless key_match && val_match

    key = key_match[1]
    raw_val = val_match[1].strip
    val =
      if raw_val.start_with?('"') && raw_val.end_with?('"')
        raw_val[1..-2]
      elsif raw_val == 'true'
        true
      elsif raw_val == 'false'
        false
      elsif raw_val.include?('.')
        raw_val.to_f
      else
        raw_val.to_i
      end
    handler = @handlers[key]
    handler.call(val) if handler
  end

  def self.stop
    @fn_close.call if @connected && @fn_close
    @connected = false
  end
end
