# encoding: utf-8
require 'type_check_util'

class Tone
  include TypeCheckUtil

  attr_reader :red, :green, :blue, :gray

  def initialize(*args)
    if args.size == 0
      set(0, 0, 0, 0)
    elsif args.size == 1
      check_arguments(args, [Tone])
      tone = args[0]
      set(tone.red, tone.green, tone.blue, tone.gray)
    elsif args.size == 3
      check_arguments(args, [[Integer, Float], [Integer, Float], [Integer, Float]])
      set(args[0], args[1], args[2], 0)
    elsif args.size == 4
      check_arguments(args, [[Integer, Float], [Integer, Float], [Integer, Float], [Integer, Float]])
      set(args[0], args[1], args[2], args[3])
    else
      raise ArgumentError, 'Invalid number of arguments'
    end
  end

  def set(*args)
    if args.size == 1
      check_arguments(args, [Tone])
      tone = args[0]
      set(tone.red, tone.green, tone.blue, tone.gray)
    elsif args.size == 3
      check_arguments(args, [[Integer, Float], [Integer, Float], [Integer, Float]])
      @red = clamp(args[0], -255, 255)
      @green = clamp(args[1], -255, 255)
      @blue = clamp(args[2], -255, 255)
      @gray = 0.0
    elsif args.size == 4
      check_arguments(args, [[Integer, Float], [Integer, Float], [Integer, Float], [Integer, Float]])
      @red = clamp(args[0], -255, 255)
      @green = clamp(args[1], -255, 255)
      @blue = clamp(args[2], -255, 255)
      @gray = clamp(args[3], 0, 255)
    else
      raise ArgumentError, 'Invalid number of arguments'
    end
    nil
  end

  def red=(value)
    check_type(value, [Integer, Float])
    @red = clamp(value, -255, 255)
  end

  def green=(value)
    check_type(value, [Integer, Float])
    @green = clamp(value, -255, 255)
  end

  def blue=(value)
    check_type(value, [Integer, Float])
    @blue = clamp(value, -255, 255)
  end

  def gray=(value)
    check_type(value, [Integer, Float])
    @gray = clamp(value, 0, 255)
  end

  def ==(other)
    other.is_a?(Tone) && @red == other.red && @green == other.green && @blue == other.blue && @gray == other.gray
  end

  def eql?(other)
    self == other
  end

  def hash
    [@red, @green, @blue, @gray].hash
  end

  def _dump(depth = 0)
    [@red, @green, @blue, @gray].pack('d4')
  end

  def self._load(source)
    Tone.new(*source.unpack('d4'))
  end

  private

  def clamp(value, min, max)
    return min.to_f if value < min
    return max.to_f if value > max
    value.to_f
  end
end
