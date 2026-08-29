# encoding: utf-8
require 'type_check_util'

class Table
  include TypeCheckUtil

  attr_reader :xsize, :ysize, :zsize

  def initialize(xsize, ysize = 0, zsize = 0)
    check_arguments([xsize, ysize, zsize], [Integer, Integer, Integer])
    validate_size(xsize, ysize, zsize)

    @xsize = xsize
    @ysize = ysize
    @zsize = zsize
    @data = Array.new(data_size(xsize, ysize, zsize), 0)
  end

  def resize(xsize, ysize = 0, zsize = 0)
    check_arguments([xsize, ysize, zsize], [Integer, Integer, Integer])
    validate_size(xsize, ysize, zsize)

    new_data = Array.new(data_size(xsize, ysize, zsize), 0)
    limit = @data.size < new_data.size ? @data.size : new_data.size
    i = 0
    while i < limit
      new_data[i] = @data[i]
      i += 1
    end

    @xsize = xsize
    @ysize = ysize
    @zsize = zsize
    @data = new_data
    nil
  end

  def [](*args)
    if args.size == 1
      check_arguments(args, [Integer])
      index = args[0]
      return nil if index < 0 || index >= @data.size
      @data[index]
    elsif args.size == 2
      check_arguments(args, [Integer, Integer])
      x, y = args
      return nil if out_of_xy_bounds?(x, y)
      @data[x + y * @xsize]
    elsif args.size == 3
      check_arguments(args, [Integer, Integer, Integer])
      x, y, z = args
      return nil if out_of_xyz_bounds?(x, y, z)
      @data[x + y * @xsize + z * @xsize * @ysize]
    else
      raise ArgumentError, 'Invalid number of arguments'
    end
  end

  def []=(*args)
    if args.size == 2
      check_arguments(args, [Integer, Integer])
      index, value = args
      return nil if index < 0 || index >= @data.size
      @data[index] = normalize_cell(value)
    elsif args.size == 3
      check_arguments(args, [Integer, Integer, Integer])
      x, y, value = args
      return nil if out_of_xy_bounds?(x, y)
      @data[x + y * @xsize] = normalize_cell(value)
    elsif args.size == 4
      check_arguments(args, [Integer, Integer, Integer, Integer])
      x, y, z, value = args
      return nil if out_of_xyz_bounds?(x, y, z)
      @data[x + y * @xsize + z * @xsize * @ysize] = normalize_cell(value)
    else
      raise ArgumentError, 'Invalid number of arguments'
    end
    nil
  end

  def ==(other)
    other.is_a?(Table) && @xsize == other.xsize && @ysize == other.ysize && @zsize == other.zsize && @data == other.__data
  end

  def eql?(other)
    self == other
  end

  def hash
    [@xsize, @ysize, @zsize, @data].hash
  end

  def _dump(depth = 0)
    dumped = [2, @xsize, @ysize, @zsize, @xsize * @ysize * @zsize].pack('L5')
    values = []
    z = 0
    while z < @zsize
      y = 0
      while y < @ysize
        x = 0
        while x < @xsize
          values << self[x, y, z]
          x += 1
        end
        y += 1
      end
      z += 1
    end
    dumped + values.pack('S*')
  end

  def self._load(source)
    header = source[0, 20].unpack('L5')
    nx = header[1]
    ny = header[2]
    nz = header[3]
    values = source[20, source.size - 20].unpack('S*')
    table = Table.new(nx, ny, nz)

    index = 0
    z = 0
    while z < nz
      y = 0
      while y < ny
        x = 0
        while x < nx
          table[x, y, z] = values[index]
          index += 1
          x += 1
        end
        y += 1
      end
      z += 1
    end

    table
  end

  def __data
    @data
  end

  private

  def validate_size(xsize, ysize, zsize)
    raise ArgumentError, 'Invalid size' if xsize < 0 || ysize < 0 || zsize < 0
  end

  def data_size(xsize, ysize, zsize)
    size = xsize
    if ysize != 0
      size *= ysize
      size *= zsize if zsize != 0
    end
    size
  end

  def out_of_xy_bounds?(x, y)
    x < 0 || x >= @xsize || y < 0 || y >= @ysize
  end

  def out_of_xyz_bounds?(x, y, z)
    out_of_xy_bounds?(x, y) || z < 0 || z >= @zsize
  end

  def normalize_cell(value)
    value &= 0xffff
    value >= 0x8000 ? value - 0x10000 : value
  end
end