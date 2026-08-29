# encoding: utf-8
require 'type_check_util'

class Rect
  include TypeCheckUtil

  attr_reader :x, :y, :width, :height

  def initialize(*args)
    if args.size == 0
      set(0, 0, 0, 0)
    elsif args.size == 1
      check_arguments(args, [Rect])
      rect = args[0]
      set(rect.x, rect.y, rect.width, rect.height)
    elsif args.size == 4
      check_arguments(args, [Integer, Integer, Integer, Integer])
      set(args[0], args[1], args[2], args[3])
    else
      raise ArgumentError, 'Invalid number of arguments'
    end
  end

  def set(*args)
    if args.size == 1
      check_arguments(args, [Rect])
      rect = args[0]
      set(rect.x, rect.y, rect.width, rect.height)
    elsif args.size == 4
      check_arguments(args, [Integer, Integer, Integer, Integer])
      @x = args[0]
      @y = args[1]
      @width = args[2]
      @height = args[3]
    else
      raise ArgumentError, 'Invalid number of arguments'
    end
    nil
  end

  def empty
    set(0, 0, 0, 0)
  end

  def x=(value)
    check_type(value, Integer)
    @x = value
  end

  def y=(value)
    check_type(value, Integer)
    @y = value
  end

  def width=(value)
    check_type(value, Integer)
    @width = value
  end

  def height=(value)
    check_type(value, Integer)
    @height = value
  end

  alias w width
  alias h height
  alias w= width=
  alias h= height=

  def ==(other)
    other.is_a?(Rect) && @x == other.x && @y == other.y && @width == other.width && @height == other.height
  end

  def eql?(other)
    self == other
  end

  def hash
    [@x, @y, @width, @height].hash
  end

  def _dump(depth = 0)
    [@x, @y, @width, @height].pack('l4')
  end

  def self._load(source)
    Rect.new(*source.unpack('l4'))
  end

  def self.create_default_rect
    Rect.new(0, 0, 0, 0)
  end
end