# encoding: utf-8
require 'type_check_util'

class Color
  include TypeCheckUtil

  attr_reader :red, :green, :blue, :alpha

  def initialize(*args)
    if args.size == 0
      set(0, 0, 0, 0)
    elsif args.size == 1
      check_arguments(args, [Color])
      color = args[0]
      set(color.red, color.green, color.blue, color.alpha)
    elsif args.size == 3
      check_arguments(args, [[Integer, Float], [Integer, Float], [Integer, Float]])
      set(args[0], args[1], args[2], 255)
    elsif args.size == 4
      check_arguments(args, [[Integer, Float], [Integer, Float], [Integer, Float], [Integer, Float]])
      set(args[0], args[1], args[2], args[3])
    else
      raise ArgumentError, 'Invalid number of arguments'
    end
  end

  def set(*args)
    if args.size == 1
      check_arguments(args, [Color])
      color = args[0]
      set(color.red, color.green, color.blue, color.alpha)
    elsif args.size == 3
      check_arguments(args, [[Integer, Float], [Integer, Float], [Integer, Float]])
      @red = clamp(args[0], 0, 255)
      @green = clamp(args[1], 0, 255)
      @blue = clamp(args[2], 0, 255)
      @alpha = 255.0
    elsif args.size == 4
      check_arguments(args, [[Integer, Float], [Integer, Float], [Integer, Float], [Integer, Float]])
      @red = clamp(args[0], 0, 255)
      @green = clamp(args[1], 0, 255)
      @blue = clamp(args[2], 0, 255)
      @alpha = clamp(args[3], 0, 255)
    else
      raise ArgumentError, 'Invalid number of arguments'
    end
    nil
  end

  def red=(value)
    check_type(value, [Integer, Float])
    @red = clamp(value, 0, 255)
  end

  def green=(value)
    check_type(value, [Integer, Float])
    @green = clamp(value, 0, 255)
  end

  def blue=(value)
    check_type(value, [Integer, Float])
    @blue = clamp(value, 0, 255)
  end

  def alpha=(value)
    check_type(value, [Integer, Float])
    @alpha = clamp(value, 0, 255)
  end

  def ==(other)
    other.is_a?(Color) && @red == other.red && @green == other.green && @blue == other.blue && @alpha == other.alpha
  end

  def eql?(other)
    self == other
  end

  def hash
    [@red, @green, @blue, @alpha].hash
  end

  def _dump(depth = 0)
    [@red, @green, @blue, @alpha].pack('d4')
  end

  def self._load(source)
    Color.new(*source.unpack('d4'))
  end

  private

  def clamp(value, min, max)
    return min.to_f if value < min
    return max.to_f if value > max
    value.to_f
  end

  RED = Color.new(255, 0, 0, 255)
  GREEN = Color.new(0, 255, 0, 255)
  BLUE = Color.new(0, 0, 255, 255)
  WHITE = Color.new(255, 255, 255, 255)
  BLACK = Color.new(0, 0, 0, 255)
end
