export const NATIVE_E2E_STEP_KINDS = ['waitFrames', 'keyPress', 'ruby', 'snapshot', 'screenshot'] as const;
export type NativeE2EStepKind = typeof NATIVE_E2E_STEP_KINDS[number];

export interface NativeE2EStep {
  readonly kind: NativeE2EStepKind;
  readonly label?: string;
  readonly frames?: number;
  readonly key?: string;
  readonly holdFrames?: number;
  readonly repeat?: number;
  readonly code?: string;
  readonly filename?: string;
}

export interface NormalizedE2EStepEcho {
  readonly index: number;
  readonly kind: NativeE2EStepKind;
  readonly label: string;
  readonly resolved: Readonly<Record<string, unknown>>;
}

export interface ValidateE2EStepsResult {
  readonly ok: boolean;
  readonly errorCode?: string;
  readonly errorMessage?: string;
  readonly steps: readonly NativeE2EStep[];
  readonly normalized: readonly NormalizedE2EStepEcho[];
}

export function validateAndNormalizeE2ESteps(
  rawSteps: readonly unknown[],
  allowedKinds: readonly NativeE2EStepKind[] = NATIVE_E2E_STEP_KINDS
): ValidateE2EStepsResult {
  const allowed = new Set<string>(allowedKinds);
  const steps: NativeE2EStep[] = [];
  const normalized: NormalizedE2EStepEcho[] = [];
  const list = rawSteps.slice(0, 40);

  for (let index = 0; index < list.length; index += 1) {
    const entry = list[index];
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      return {
        ok: false,
        errorCode: 'invalid_step',
        errorMessage: `steps[${index}] must be an object with required field 'kind' (allowed: ${allowedKinds.join(' | ')}).`,
        steps: [],
        normalized: []
      };
    }
    const rec = entry as Record<string, unknown>;
    if ('type' in rec && !('kind' in rec)) {
      return {
        ok: false,
        errorCode: 'invalid_step_field',
        errorMessage: `steps[${index}] invalid_step_field: expected 'kind', got 'type' (${JSON.stringify(rec.type)}). Allowed kinds: ${allowedKinds.join(' | ')}.`,
        steps: [],
        normalized: []
      };
    }
    if (typeof rec.kind !== 'string' || !allowed.has(rec.kind)) {
      return {
        ok: false,
        errorCode: 'invalid_step_kind',
        errorMessage: `steps[${index}] invalid or missing 'kind': got ${JSON.stringify(rec.kind)}. Allowed kinds: ${allowedKinds.join(' | ')}.`,
        steps: [],
        normalized: []
      };
    }
    const kind = rec.kind as NativeE2EStepKind;
    const label = typeof rec.label === 'string' && rec.label.trim().length > 0 ? rec.label.trim() : `${kind}-${index + 1}`;
    if (kind === 'waitFrames') {
      const frames = Math.max(1, Math.min(600, Math.round(typeof rec.frames === 'number' ? rec.frames : 30)));
      steps.push({ kind, label, frames });
      normalized.push({ index, kind, label, resolved: { frames } });
    } else if (kind === 'keyPress') {
      const key = typeof rec.key === 'string' && rec.key.trim().length > 0 ? rec.key.trim() : 'Enter';
      const symbol = normalizeStepKey(key);
      const holdFrames = Math.max(1, Math.min(60, Math.round(typeof rec.holdFrames === 'number' ? rec.holdFrames : 4)));
      const repeat = Math.max(1, Math.min(20, Math.round(typeof rec.repeat === 'number' ? rec.repeat : 1)));
      steps.push({ kind, label, key, holdFrames, repeat });
      normalized.push({ index, kind, label, resolved: { key, symbol, holdFrames, repeat } });
    } else if (kind === 'screenshot') {
      const rawName = typeof rec.filename === 'string' ? rec.filename.trim() : '';
      const base = rawName
        ? sanitizeFilenameSegment(rawName.replace(/\.png$/i, ''), `frame_${index + 1}`)
        : `${String(index + 1).padStart(2, '0')}_${sanitizeFilenameSegment(label, 'frame')}`;
      const filename = `${base}.png`;
      steps.push({ kind, label, filename });
      normalized.push({ index, kind, label, resolved: { filename } });
    } else if (kind === 'ruby') {
      if (typeof rec.code !== 'string' || rec.code.trim().length === 0) {
        return {
          ok: false,
          errorCode: 'invalid_step_field',
          errorMessage: `steps[${index}] kind='ruby' requires non-empty string field 'code'.`,
          steps: [],
          normalized: []
        };
      }
      steps.push({ kind, label, code: rec.code });
      normalized.push({ index, kind, label, resolved: { codeLength: rec.code.length } });
    } else if (kind === 'snapshot') {
      steps.push({ kind, label });
      normalized.push({ index, kind, label, resolved: {} });
    }
  }

  return { ok: true, steps, normalized };
}

export interface NativeE2EDriverOptions {
  readonly steps: readonly NativeE2EStep[];
  readonly resultRelativePath: string;
  readonly screenshotsRelativeDir: string;
  readonly bootFrames?: number;
}

function rubyQuote(value: string): string {
  return JSON.stringify(value);
}

function normalizeStepKey(key: string | undefined): string {
  const raw = (key ?? 'Enter').trim();
  const map: Readonly<Record<string, string>> = {
    Enter: 'C',
    Return: 'C',
    Space: 'C',
    Z: 'C',
    C: 'C',
    Escape: 'B',
    Esc: 'B',
    X: 'B',
    B: 'B',
    Shift: 'A',
    A: 'A',
    Up: 'UP',
    Down: 'DOWN',
    Left: 'LEFT',
    Right: 'RIGHT',
    PageUp: 'L',
    PageDown: 'R',
    L: 'L',
    R: 'R'
  };
  return map[raw] ?? map[raw.toUpperCase()] ?? 'C';
}

function sanitizeFilenameSegment(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 48) : fallback;
}

export function buildNativeRmvaE2ERubyDriver(options: NativeE2EDriverOptions): string {
  const bootFrames = Math.max(1, Math.min(600, Math.round(options.bootFrames ?? 60)));
  const resultPath = options.resultRelativePath.replace(/\\/g, '/');
  const shotsDir = options.screenshotsRelativeDir.replace(/\\/g, '/');

  const stepSpecs = options.steps.slice(0, 40).map((step, index) => {
    const label = step.label || `${step.kind}-${index + 1}`;
    if (step.kind === 'waitFrames') {
      const frames = Math.max(1, Math.min(600, Math.round(step.frames ?? 30)));
      return `{ :kind => "waitFrames", :label => ${rubyQuote(label)}, :frames => ${frames} }`;
    }
    if (step.kind === 'keyPress') {
      const symbol = normalizeStepKey(step.key);
      const holdFrames = Math.max(1, Math.min(60, Math.round(step.holdFrames ?? 4)));
      const repeat = Math.max(1, Math.min(20, Math.round(step.repeat ?? 1)));
      return `{ :kind => "keyPress", :label => ${rubyQuote(label)}, :key => ${rubyQuote(symbol)}, :holdFrames => ${holdFrames}, :repeat => ${repeat} }`;
    }
    if (step.kind === 'screenshot') {
      const base = step.filename
        ? sanitizeFilenameSegment(step.filename.replace(/\.png$/i, ''), `frame_${index + 1}`)
        : `${String(index + 1).padStart(2, '0')}_${sanitizeFilenameSegment(label, 'frame')}`;
      return `{ :kind => "screenshot", :label => ${rubyQuote(label)}, :filename => ${rubyQuote(`${base}.png`)} }`;
    }
    if (step.kind === 'ruby') {
      return `{ :kind => "ruby", :label => ${rubyQuote(label)}, :code => ${rubyQuote(step.code ?? 'true')} }`;
    }
    if (step.kind === 'snapshot') {
      return `{ :kind => "snapshot", :label => ${rubyQuote(label)} }`;
    }
    throw new Error(`Unsupported native E2E step kind at index ${index}: ${String((step as { kind?: unknown }).kind)}`);
  });

  return `# Medot Native RMVA E2E Deterministic Driver (injected into isolated temp copy only)
module MedotNativeE2E
  RESULT_PATH = ${rubyQuote(resultPath)}
  SHOTS_DIR = ${rubyQuote(shotsDir)}
  BOOT_FRAMES = ${bootFrames}
  STEPS = [
    ${stepSpecs.join(',\n    ')}
  ]

  MAX_MSGBOXES = 50
  MAX_MSGBOX_CHARS = 1000
  MAX_BACKTRACE_LINES = 20

  @started = false
  @finished = false
  @frame = 0
  @step_index = 0
  @wait_remaining = BOOT_FRAMES
  @key_state = nil
  @results = []
  @failed = false
  @error = nil
  @backtrace = nil
  @msgboxes = []
  @forced_keys = {}
  @prev_forced_keys = {}

  def self.record_msgbox(args)
    return nil if @msgboxes.length >= MAX_MSGBOXES
    text = args.map { |a| a.to_s }.join(" ")
    text = text[0, MAX_MSGBOX_CHARS] if text.length > MAX_MSGBOX_CHARS
    @msgboxes << text
    nil
  rescue Exception
    nil
  end

  def self.json_escape(str)
    s = str.to_s
    out = ""
    s.each_char do |ch|
      case ch
      when "\\\\" then out << "\\\\\\\\"
      when '"' then out << '\\"'
      when "\\n" then out << "\\n"
      when "\\r" then out << "\\r"
      when "\\t" then out << "\\t"
      else
        ord = ch.ord
        if ord < 0x20
          out << format("\\\\u%04x", ord)
        else
          out << ch
        end
      end
    end
    out
  end

  def self.to_json(obj)
    case obj
    when NilClass then "null"
    when TrueClass then "true"
    when FalseClass then "false"
    when Integer, Float then obj.to_s
    when String, Symbol then "\\"" + json_escape(obj.to_s) + "\\""
    when Array then "[" + obj.map { |v| to_json(v) }.join(",") + "]"
    when Hash
      "{" + obj.map { |k, v| "\\"" + json_escape(k.to_s) + "\\":" + to_json(v) }.join(",") + "}"
    else
      "\\"" + json_escape(obj.to_s) + "\\""
    end
  end

  def self.png_chunk(type, data)
    crc = Zlib.crc32(type + data)
    [data.bytesize].pack("N") + type + data + [crc].pack("N")
  end

  def self.write_bitmap_png(bitmap, path)
    w = bitmap.width
    h = bitmap.height
    raw = "".force_encoding("ASCII-8BIT")
    y = 0
    while y < h
      raw << "\\x00"
      x = 0
      while x < w
        c = bitmap.get_pixel(x, y)
        raw << [c.red.to_i, c.green.to_i, c.blue.to_i, c.alpha.to_i].pack("C4")
        x += 1
      end
      y += 1
    end
    ihdr = [w, h, 8, 6, 0, 0, 0].pack("NNCCCCC")
    idat = Zlib::Deflate.deflate(raw, Zlib::DEFAULT_COMPRESSION)
    png = "\\x89PNG\\r\\n\\x1A\\n".force_encoding("ASCII-8BIT")
    png << png_chunk("IHDR", ihdr)
    png << png_chunk("IDAT", idat)
    png << png_chunk("IEND", "")
    File.open(path, "wb") { |f| f.write(png) }
    { "width" => w, "height" => h, "bytes" => png.bytesize }
  end

  def self.input_sym(name)
    case name
    when "UP" then Input::UP
    when "DOWN" then Input::DOWN
    when "LEFT" then Input::LEFT
    when "RIGHT" then Input::RIGHT
    when "A" then Input::A
    when "B" then Input::B
    when "C" then Input::C
    when "L" then Input::L
    when "R" then Input::R
    else Input::C
    end
  end

  def self.forced_press?(sym)
    @forced_keys[sym] == true
  end

  def self.forced_trigger?(sym)
    @forced_keys[sym] == true && @prev_forced_keys[sym] != true
  end

  def self.forced_dir4
    return 2 if @forced_keys[Input::DOWN]
    return 4 if @forced_keys[Input::LEFT]
    return 6 if @forced_keys[Input::RIGHT]
    return 8 if @forced_keys[Input::UP]
    0
  end

  def self.capture_snapshot(label)
    scene_name = (defined?(SceneManager) && SceneManager.scene) ? SceneManager.scene.class.name : "nil"
    map_id = (defined?($game_map) && $game_map) ? $game_map.map_id : 0
    player = (defined?($game_player) && $game_player) ? $game_player : nil
    px = player ? player.x : -1
    py = player ? player.y : -1
    pdir = player ? player.direction : 0
    char_name = player ? player.character_name.to_s : ""
    char_index = player ? player.character_index.to_i : 0
    interp_busy = (defined?($game_map) && $game_map && $game_map.interpreter && $game_map.interpreter.running?) ? true : false
    msg_busy = (defined?($game_message) && $game_message && $game_message.busy?) ? true : false
    msg_text = msg_busy ? $game_message.texts.join(" | ") : ""
    can_move = player ? (scene_name == "Scene_Map" && !interp_busy && !msg_busy && !player.moving?) : false
    passable = if player && defined?($game_map) && $game_map && $game_map.map_id > 0
      {
        "down" => !!player.passable?(px, py, 2),
        "left" => !!player.passable?(px, py, 4),
        "right" => !!player.passable?(px, py, 6),
        "up" => !!player.passable?(px, py, 8)
      }
    else
      nil
    end
    switches = []
    if defined?($game_switches) && $game_switches
      (1..20).each { |i| switches << i if $game_switches[i] }
    end
    {
      "kind" => "snapshot",
      "label" => label,
      "ok" => true,
      "frame" => @frame,
      "state" => {
        "scene" => scene_name,
        "mapId" => map_id,
        "x" => px,
        "y" => py,
        "direction" => pdir,
        "characterName" => char_name,
        "characterIndex" => char_index,
        "canMove" => can_move,
        "passable" => passable,
        "interpreterBusy" => interp_busy,
        "messageBusy" => msg_busy,
        "message" => msg_text,
        "switches" => switches
      }
    }
  end

  def self.write_result
    payload = {
      "ok" => !@failed && @error.nil?,
      "error" => @error,
      "frames" => @frame,
      "steps" => @results
    }
    payload["backtrace"] = @backtrace if @backtrace
    payload["msgboxes"] = @msgboxes if @msgboxes && !@msgboxes.empty?
    File.open(RESULT_PATH, "wb") { |f| f.write(to_json(payload)) }
  rescue Exception
  end

  def self.finish(err = nil, backtrace = nil, exit_code = 0)
    return if @finished
    @finished = true
    if err
      @error = err
      @failed = true
      @backtrace = backtrace.first(MAX_BACKTRACE_LINES) if backtrace.is_a?(Array)
    end
    @forced_keys.clear
    write_result
    if err
      begin
        exit!(1)
      rescue Exception
        exit(1)
      end
    elsif defined?(SceneManager) && SceneManager.respond_to?(:exit)
      SceneManager.exit
    else
      exit(exit_code.to_i)
    end
  end

  def self.tick
    return if @finished
    @frame += 1
    @prev_forced_keys = @forced_keys.dup

    if @key_state
      ks = @key_state
      if ks[:phase] == :hold
        @forced_keys[ks[:sym]] = true
        ks[:remaining] -= 1
        if ks[:remaining] <= 0
          ks[:phase] = :release
          ks[:remaining] = 2
        end
        return
      else
        @forced_keys.delete(ks[:sym])
        ks[:remaining] -= 1
        if ks[:remaining] <= 0
          ks[:repeats_left] -= 1
          if ks[:repeats_left] > 0
            ks[:phase] = :hold
            ks[:remaining] = ks[:hold_frames]
          else
            @results << { "kind" => "keyPress", "label" => ks[:label], "ok" => true, "frame" => @frame, "key" => ks[:key_name] }
            @key_state = nil
          end
        end
        return
      end
    end

    if @wait_remaining > 0
      @wait_remaining -= 1
      return
    end

    while @step_index < STEPS.length
      step = STEPS[@step_index]
      @step_index += 1
      kind = step[:kind]
      label = step[:label]
      case kind
      when "waitFrames"
        @wait_remaining = [step[:frames].to_i - 1, 0].max
        @results << { "kind" => "waitFrames", "label" => label, "ok" => true, "frame" => @frame, "frames" => step[:frames].to_i }
        return
      when "keyPress"
        sym = input_sym(step[:key])
        @key_state = {
          :sym => sym,
          :key_name => step[:key],
          :label => label,
          :hold_frames => [step[:holdFrames].to_i, 1].max,
          :remaining => [step[:holdFrames].to_i, 1].max,
          :repeats_left => [step[:repeat].to_i, 1].max,
          :phase => :hold
        }
        @forced_keys[sym] = true
        return
      when "snapshot"
        @results << capture_snapshot(label)
      when "screenshot"
        bmp = Graphics.snap_to_bitmap
        begin
          out_path = SHOTS_DIR + "/" + step[:filename]
          meta = write_bitmap_png(bmp, out_path)
          @results << {
            "kind" => "screenshot",
            "label" => label,
            "ok" => true,
            "frame" => @frame,
            "filename" => step[:filename],
            "width" => meta["width"],
            "height" => meta["height"],
            "bytes" => meta["bytes"]
          }
        ensure
          bmp.dispose if bmp && !bmp.disposed?
        end
      when "ruby"
        begin
          val = eval(step[:code], TOPLEVEL_BINDING)
          @results << { "kind" => "ruby", "label" => label, "ok" => true, "frame" => @frame, "value" => val.to_s }
        rescue Exception => e
          @failed = true
          @results << { "kind" => "ruby", "label" => label, "ok" => false, "frame" => @frame, "error" => "#{e.class}: #{e.message}" }
        end
      end
    end

    finish(nil)
  rescue Exception => e
    finish("#{e.class}: #{e.message}", e.backtrace, 1)
  end
end

module Kernel
  unless method_defined?(:_medot_e2e_msgbox) || private_method_defined?(:_medot_e2e_msgbox)
    def msgbox(*args)
      MedotNativeE2E.record_msgbox(args)
    end

    def msgbox_p(*args)
      MedotNativeE2E.record_msgbox(args.map { |a| a.inspect })
    end

    private :msgbox
    private :msgbox_p
  end

  if method_defined?(:rgss_main) || private_method_defined?(:rgss_main)
    unless method_defined?(:_medot_e2e_rgss_main) || private_method_defined?(:_medot_e2e_rgss_main)
      alias _medot_e2e_rgss_main rgss_main

      def rgss_main(&block)
        _medot_e2e_rgss_main do
          begin
            block.call
          rescue SystemExit
            raise
          rescue Exception => e
            MedotNativeE2E.finish("#{e.class}: #{e.message}", e.backtrace, 1)
          end
        end
      end

      private :rgss_main
      private :_medot_e2e_rgss_main
    end
  end
end

class << Input
  alias _medot_e2e_press? press?
  alias _medot_e2e_trigger? trigger?
  alias _medot_e2e_repeat? repeat?
  alias _medot_e2e_dir4 dir4

  def press?(sym)
    MedotNativeE2E.forced_press?(sym) || _medot_e2e_press?(sym)
  end

  def trigger?(sym)
    MedotNativeE2E.forced_trigger?(sym) || _medot_e2e_trigger?(sym)
  end

  def repeat?(sym)
    MedotNativeE2E.forced_trigger?(sym) || _medot_e2e_repeat?(sym)
  end

  def dir4
    d = MedotNativeE2E.forced_dir4
    d != 0 ? d : _medot_e2e_dir4
  end
end

class << Graphics
  alias _medot_e2e_update update

  def update
    _medot_e2e_update
    MedotNativeE2E.tick
  end
end
`;
}

export function injectNativeE2EDriverSection<T extends { readonly id: number; readonly name: string; readonly file: string; readonly source: string }>(
  sections: readonly T[],
  driverSource: string
): readonly { readonly id: number; readonly name: string; readonly file: string; readonly source: string }[] {
  const maxId = sections.reduce((acc, s) => Math.max(acc, s.id), 0);
  const driverSection = {
    id: maxId + 1,
    name: '__MedotNativeE2EDriver',
    file: '__MedotNativeE2EDriver.rb',
    source: driverSource
  };
  let mainIndex = -1;
  for (let i = sections.length - 1; i >= 0; i--) {
    if (sections[i].name.trim().toLowerCase() === 'main') {
      mainIndex = i;
      break;
    }
  }
  const out = sections.map((s) => ({ id: s.id, name: s.name, file: s.file, source: s.source }));
  if (mainIndex >= 0) {
    out.splice(mainIndex, 0, driverSection);
  } else {
    out.push(driverSection);
  }
  return out;
}
