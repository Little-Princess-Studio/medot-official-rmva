begin
  require '__probe_missing__'
rescue NoMethodError
  def require(path)
    file = path
    file = file + '.rb' unless file[-3, 3] == '.rb'
    code = File.open(file, 'r') { |f| f.read }
    code = code[1, code.size - 1] if code[0, 1] == [0xef, 0xbb, 0xbf].pack('C*')
    eval(code)
    true
  end
rescue LoadError
end

def exit(code = 0)
  raise 'exit ' + code.to_s if code != 0
  nil
end

$pass = 0
$fail = 0

require 'table'
require 'tone'
require 'color'
require 'rect'

TABLE_2_2_1_REFERENCE = [
  4, 8, 117, 58, 10, 84, 97, 98, 108, 101, 33,
  2, 0, 0, 0,
  2, 0, 0, 0,
  2, 0, 0, 0,
  1, 0, 0, 0,
  4, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0
].pack('C*')


def assert(condition, message)
  if condition
    $pass += 1
    puts "[PASS] #{message}"
  else
    $fail += 1
    puts "[FAIL] #{message}"
  end
end


def same_bytes?(actual, expected)
  actual == expected
end


def bytes_of(value)
  value.bytes.inspect
end

puts '=== pure-Ruby RGSS Marshal harness ==='
marshal_present = ((Marshal rescue nil) ? true : false)
puts "Marshal present? #{marshal_present ? 'yes' : 'NO'}"

puts ''
puts '--- Table reference vector ---'
table = Table.new(2, 2, 1)
table_dump = Marshal.dump(table)
assert(same_bytes?(table_dump, TABLE_2_2_1_REFERENCE), 'Marshal.dump(Table.new(2,2,1)) matches RGSS3 reference bytes')
puts "actual bytes:   #{bytes_of(table_dump)}"
puts "expected bytes: #{bytes_of(TABLE_2_2_1_REFERENCE)}"

loaded_table = Marshal.load(table_dump)
assert(loaded_table.xsize == 2 && loaded_table.ysize == 2 && loaded_table.zsize == 1, 'Table dimensions survive Marshal.load')
assert(loaded_table[0, 0, 0] == 0 && loaded_table[1, 1, 0] == 0, 'Table default data survives Marshal.load')

bounds = Table.new(1, 8, 1)
bounds[1, 0, 0] = 99
bounds[0, 0, 0] = 7
assert(bounds[1, 0, 0] == nil, 'Table 3D out-of-range read returns nil per dimension')
assert(bounds[1, 0] == nil, 'Table 2D out-of-range read returns nil per dimension')
assert(bounds[0, 0, 0] == 7, 'Table out-of-range write is a silent no-op')

puts ''
puts '--- Tone/Color/Rect round-trip ---'
tone = Tone.new(-12.5, 34.25, 255.0, 128.75)
tone_loaded = Marshal.load(Marshal.dump(tone))
assert(tone_loaded.red == tone.red && tone_loaded.green == tone.green && tone_loaded.blue == tone.blue && tone_loaded.gray == tone.gray, 'Tone round-trip preserves exact doubles')

color = Color.new(1.5, 2.25, 3.75, 254.5)
color_loaded = Marshal.load(Marshal.dump(color))
assert(color_loaded.red == color.red && color_loaded.green == color.green && color_loaded.blue == color.blue && color_loaded.alpha == color.alpha, 'Color round-trip preserves exact doubles')
assert(Color::RED.red == 255 && Color::GREEN.green == 255 && Color::BLUE.blue == 255 && Color::WHITE.alpha == 255 && Color::BLACK.red == 0, 'Color constants are present and correct')

rect = Rect.new(-10, 20, 30, 40)
rect_loaded = Marshal.load(Marshal.dump(rect))
assert(rect_loaded.x == rect.x && rect_loaded.y == rect.y && rect_loaded.width == rect.width && rect_loaded.height == rect.height, 'Rect round-trip preserves exact integers')

puts ''
puts "PASS=#{$pass} FAIL=#{$fail}"
exit($fail > 0 ? 1 : 0)