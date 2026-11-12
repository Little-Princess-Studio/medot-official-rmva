begin
  files = {}
  [
    ['Actors', RPG::Actor],
    ['Classes', RPG::Class],
    ['Skills', RPG::Skill],
    ['Items', RPG::Item],
    ['Weapons', RPG::Weapon],
    ['Armors', RPG::Armor],
    ['Enemies', RPG::Enemy],
    ['Troops', RPG::Troop],
    ['States', RPG::State],
    ['Animations', RPG::Animation],
    ['Tilesets', RPG::Tileset],
    ['CommonEvents', RPG::CommonEvent]
  ].each do |name, klass|
    row = klass.new
    row.id = 1
    files[name + '.rvdata2'] = [nil, row]
  end

  actor = files['Actors.rvdata2'][1]
  actor.name = 'Actor 1'
  actor.class_id = 1
  files['Classes.rvdata2'][1].name = 'Class 1'
  files['Tilesets.rvdata2'][1].name = 'Tileset 1'

  system = RPG::System.new
  system.party_members = [1]
  system.start_map_id = 1
  system.start_x = 8
  system.start_y = 6
  system.edit_map_id = 1
  files['System.rvdata2'] = system

  map_info = RPG::MapInfo.new
  map_info.name = 'Map001'
  map_info.order = 1
  files['MapInfos.rvdata2'] = {1 => map_info}
  files['Map001.rvdata2'] = RPG::Map.new(17, 13)
  files['Event'] = RPG::Event.new(0, 0)
  files
end
