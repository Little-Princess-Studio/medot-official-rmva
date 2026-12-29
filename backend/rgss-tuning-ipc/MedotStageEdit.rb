module MedotStageEdit
  @stage_id = nil
  @selected_entity_id = nil
  @overlays = {
    'core.grid16' => true,
    'rmva.tile-grid-32' => true,
    'rmva.dialogue-safe-zone' => true
  }
  @seek_t = 0.0
  @playing = false
  @timeline_raw = nil
  @patches = {}
  @dirty = false

  def self.requested_stage_id
    id = ENV['MEDOT_STAGE_EDIT_ID']
    return nil if id.nil? || id.strip.empty?
    id.strip
  end

  def self.active?
    !requested_stage_id.nil?
  end

  def self.selected_entity_id
    @selected_entity_id
  end

  def self.overlays
    @overlays
  end

  def self.seek_t
    @seek_t
  end

  def self.playing?
    @playing
  end

  def self.timeline_raw
    @timeline_raw
  end

  def self.patches
    @patches
  end

  def self.consume_dirty!
    was = @dirty
    @dirty = false
    was
  end

  def self.stage_file_path(stage_id = requested_stage_id)
    return nil if stage_id.nil?
    [
      "../.medot/stages/#{stage_id}.stage.json",
      ".medot/stages/#{stage_id}.stage.json"
    ].find { |p| File.exist?(p) }
  end

  def self.connect_and_hello(stage_id)
    @stage_id = stage_id
    return false unless defined?(MedotTuningIpc)
    MedotTuningIpc.start('rmva-stage-edit')
    send_raw(
      "{\"type\":\"stage.hello\",\"token\":\"#{ENV['MEDOT_TUNING_IPC_TOKEN'] || ''}\"," \
      "\"stageId\":\"#{stage_id}\",\"engine\":\"rmva-native\",\"targetName\":\"rmva-native\"," \
      "\"viewport\":{\"width\":#{Graphics.width},\"height\":#{Graphics.height}}," \
      "\"capabilities\":[\"patch\",\"seek\",\"state\",\"timeline\",\"overlay\",\"select\",\"reload\"]}"
    )
    true
  rescue Exception
    false
  end

  def self.send_raw(json_str)
    return false unless defined?(MedotTuningIpc)
    fn = MedotTuningIpc.instance_variable_get(:@fn_send)
    return false unless fn
    fn.call(json_str.to_s.dup) == 0
  rescue Exception
    false
  end

  def self.send_patch(entity_id, patch_json)
    send_raw("{\"type\":\"stage.patch\",\"stageId\":\"#{@stage_id || ''}\",\"entityId\":\"#{entity_id}\",\"patch\":#{patch_json}}")
  end

  def self.send_select(entity_id)
    return false if entity_id.nil? || entity_id.to_s.empty?
    @selected_entity_id = entity_id.to_s
    send_raw("{\"type\":\"stage.select\",\"stageId\":\"#{@stage_id || ''}\",\"entityId\":\"#{@selected_entity_id}\"}")
  end

  def self.handle_ipc_message(raw_msg)
    return unless raw_msg.is_a?(String)
    if raw_msg.include?('"type":"stage.state"') || raw_msg.include?('"type":"stage.seek"')
      if (m = raw_msg.match(/"t"\s*:\s*([0-9.+-]+)/))
        @seek_t = [m[1].to_f, 0.0].max
        @dirty = true
      end
      if (pm = raw_msg.match(/"playing"\s*:\s*(true|false)/))
        @playing = (pm[1] == 'true')
        @dirty = true
      end
    elsif raw_msg.include?('"type":"stage.timeline"')
      @timeline_raw = raw_msg
      if (m = raw_msg.match(/"t"\s*:\s*([0-9.+-]+)/))
        @seek_t = [m[1].to_f, 0.0].max
      end
      if (pm = raw_msg.match(/"playing"\s*:\s*(true|false)/))
        @playing = (pm[1] == 'true')
      end
      @dirty = true
    elsif raw_msg.include?('"type":"stage.select"')
      if (id_m = raw_msg.match(/"entityId"\s*:\s*"([^"]+)"/))
        @selected_entity_id = id_m[1]
        @dirty = true
      end
    elsif raw_msg.include?('"type":"stage.overlay"')
      id_m = raw_msg.match(/"(?:overlayId|id)"\s*:\s*"([^"]+)"/)
      en_m = raw_msg.match(/"enabled"\s*:\s*(true|false)/)
      if id_m && en_m
        @overlays[id_m[1]] = (en_m[1] == 'true')
        @dirty = true
      end
    elsif raw_msg.include?('"type":"stage.patch"')
      id_m = raw_msg.match(/"entityId"\s*:\s*"([^"]+)"/)
      if id_m
        @patches[id_m[1]] = raw_msg
        @dirty = true
      end
    elsif raw_msg.include?('"type":"stage.reload"')
      @dirty = true
    end
  end

  def self.boot_if_requested!
    id = requested_stage_id
    return false if id.nil?
    connect_and_hello(id)
    if defined?(SceneManager) && defined?(Scene_MedotStageEdit)
      SceneManager.goto(Scene_MedotStageEdit)
      return true
    end
    run_standalone_loop
    true
  end

  def self.draw_overlays(bmp)
    bmp.clear
    w = Graphics.width
    h = Graphics.height
    if @overlays['core.grid16']
      c = Color.new(255, 255, 255, 18)
      (0...w).step(16) { |x| bmp.fill_rect(x, 0, 1, h, c) }
      (0...h).step(16) { |y| bmp.fill_rect(0, y, w, 1, c) }
    end
    if @overlays['rmva.tile-grid-32']
      c = Color.new(188, 140, 255, 48)
      (0...w).step(32) { |x| bmp.fill_rect(x, 0, 1, h, c) }
      (0...h).step(32) { |y| bmp.fill_rect(0, y, w, 1, c) }
    end
    if @overlays['rmva.dialogue-safe-zone']
      box_h = 96
      box_y = h - box_h - 16
      bmp.fill_rect(16, box_y, w - 32, box_h, Color.new(13, 17, 23, 130))
      border = Color.new(188, 140, 255, 180)
      bmp.fill_rect(16, box_y, w - 32, 1, border)
      bmp.fill_rect(16, box_y + box_h - 1, w - 32, 1, border)
      bmp.fill_rect(16, box_y, 1, box_h, border)
      bmp.fill_rect(w - 17, box_y, 1, box_h, border)
    end
  end

  def self.run_standalone_loop
    id = requested_stage_id || 'default'
    connect_and_hello(id)
    bg = Sprite.new
    bg.z = 0
    bg.bitmap = Bitmap.new(Graphics.width, Graphics.height)
    bg.bitmap.fill_rect(0, 0, Graphics.width, Graphics.height, Color.new(25, 26, 40))
    overlay = Sprite.new
    overlay.z = 9000
    overlay.bitmap = Bitmap.new(Graphics.width, Graphics.height)
    draw_overlays(overlay.bitmap)
    Graphics.transition
    loop do
      Graphics.update
      Input.update
      break if Input.trigger?(:B)
      draw_overlays(overlay.bitmap) if consume_dirty!
    end
  ensure
    [overlay, bg].each do |sp|
      next unless sp
      sp.bitmap.dispose if sp.bitmap
      sp.dispose
    end
  end
end

if defined?(Scene_Base)
  class Scene_MedotStageEdit < Scene_Base
    def start
      super
      @stage_id = MedotStageEdit.requested_stage_id || 'default'
      @overlay_sprite = Sprite.new
      @overlay_sprite.z = 9000
      @overlay_sprite.bitmap = Bitmap.new(Graphics.width, Graphics.height)
      MedotStageEdit.draw_overlays(@overlay_sprite.bitmap)
    end

    def update
      super
      MedotTuningIpc.poll if defined?(MedotTuningIpc)
      MedotStageEdit.draw_overlays(@overlay_sprite.bitmap) if MedotStageEdit.consume_dirty!
    end

    def terminate
      if @overlay_sprite
        @overlay_sprite.bitmap.dispose if @overlay_sprite.bitmap
        @overlay_sprite.dispose
      end
      super
    end
  end
end
