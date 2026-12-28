# Self-authored Medot starter for the RGSS3 runtime. No RPG Maker scripts/assets.
module MedotBootstrap
  def self.run
    return if defined?(MedotStageEdit) && MedotStageEdit.boot_if_requested!
    system = load_data('Data/System.rvdata2')
    map = load_data(sprintf('Data/Map%03d.rvdata2', system.start_map_id))
    tilesets = load_data('Data/Tilesets.rvdata2')
    x, y = system.start_x, system.start_y
    viewport = Viewport.new
    tilemap = Tilemap.new(viewport)
    tilemap.map_data = map.data
    tileset = tilesets[map.tileset_id]
    tilemap.flags = tileset.flags
    tileset.tileset_names.each_with_index do |name, index|
      tilemap.bitmaps[index] = Bitmap.new('Graphics/Tilesets/' + name) unless name.empty?
    end
    background = Sprite.new(viewport)
    background.z = -1
    background.bitmap = Bitmap.new(Graphics.width, Graphics.height)
    background.bitmap.fill_rect(0, 0, Graphics.width, Graphics.height, Color.new(36, 44, 52))
    player = Sprite.new(viewport)
    player.z = 100
    player.bitmap = Bitmap.new(24, 28)
    player.bitmap.fill_rect(0, 0, 24, 28, Color.new(96, 188, 240))
    player.ox, player.oy = 12, 28
    caption = Sprite.new(viewport)
    caption.z = 200
    caption.bitmap = Bitmap.new(Graphics.width, 48)
    caption.bitmap.draw_text(8, 0, Graphics.width - 16, 48, 'Arrow keys: move   Esc: quit')
    Graphics.transition
    loop do
      Graphics.update
      Input.update
      break if Input.trigger?(:B)
      nx, ny = x, y
      nx -= 1 if Input.repeat?(:LEFT)
      nx += 1 if Input.repeat?(:RIGHT)
      ny -= 1 if Input.repeat?(:UP)
      ny += 1 if Input.repeat?(:DOWN)
      x = [[nx, 0].max, map.width - 1].min
      y = [[ny, 0].max, map.height - 1].min
      ox = [[x * 32 - Graphics.width / 2, 0].max, [map.width * 32 - Graphics.width, 0].max].min
      oy = [[y * 32 - Graphics.height / 2, 0].max, [map.height * 32 - Graphics.height, 0].max].min
      tilemap.ox, tilemap.oy = ox, oy
      player.x, player.y = x * 32 + 16 - ox, y * 32 + 32 - oy
      tilemap.update
    end
  ensure
    [caption, player, background].each do |sprite|
      next unless sprite
      sprite.bitmap.dispose if sprite.bitmap
      sprite.dispose
    end
    if tilemap
      tilemap.bitmaps.each { |bitmap| bitmap.dispose if bitmap }
      tilemap.dispose
    end
    viewport.dispose if viewport
  end
end

rgss_main { MedotBootstrap.run }
