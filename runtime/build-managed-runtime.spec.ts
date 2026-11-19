import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  assertNativeLibrary,
  isAllowlistedRuntimeFile,
  prepareRuntime,
  RuntimePrepareError,
  stripGodotSharpDir,
  stripSection
} from './build-managed-runtime.mjs';

const ASSEMBLIES = [
  'RGSS-Godot.dll',
  'RGSS-Godot.deps.json',
  'RGSS-Godot.runtimeconfig.json',
  'GodotSharp.dll',
  'GodotSharpEditor.dll',
  'MRuby.Library.dll',
  'ICSharpCode.SharpZipLib.dll',
  'MeltySynth.dll'
] as const;

const PE_HEADER = Buffer.from([0x4d, 0x5a, 0x90, 0x00]);

let workspace: string;

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_MASTER: '1', GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test@example.com' }
  });
}

async function writeFixtureSource(root: string): Promise<void> {
  const files: Record<string, string | Buffer> = {
    'project.godot': [
      'config_version=5',
      '',
      '[application]',
      '',
      'config/name="RGSS-Godot"',
      '',
      '[editor_plugins]',
      '',
      'enabled=PackedStringArray("res://addons/gut/plugin.cfg")',
      '',
      '[rendering]',
      '',
      'textures/vram_compression/import_etc2_astc=true',
      ''
    ].join('\n'),
    'RGSS-Godot.csproj': [
      '<Project Sdk="Godot.NET.Sdk/4.6.1">',
      '  <PropertyGroup>',
      '    <GodotSharpDir Condition="Exists(\'E:\\Godot\\GodotSharp\')">E:\\Godot\\GodotSharp</GodotSharpDir>',
      '  </PropertyGroup>',
      '</Project>',
      ''
    ].join('\n'),
    'Scenes/Boot.tscn': '[gd_scene format=3]\n',
    'Scripts/GameManager.cs': 'class GameManager {}\n',
    'Scripts/notes.md': '# internal notes\n',
    'RGSS/main.rb': "puts 'hi'\n",
    'RGSS/AGENTS.md': '# agent notes\n',
    'Shaders/SpriteShader.gdshader': 'shader_type canvas_item;\n',
    'Shaders/README.md': '# shaders\n',
    'Plugins/windows/libmruby_x64.dll': PE_HEADER,
    'Plugins/windows/readme.txt': 'notes\n',
    'Scripts/cache/state.bin': 'cache',
    'RGSS/tests/fixture.rb': 'test',
    'Scenes/gameData/Data.rvdata2': 'game',
    'tests/runtime.cs': 'class Test {}\n',
    'docs/guide.md': '# guide\n',
    'README.md': '# upstream\n',
    'rm_conf.json': '{}\n',
    'icon.svg': '<svg/>\n'
  };
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, ...path.split('/'));
    await mkdir(join(target, '..'), { recursive: true });
    await writeFile(target, content);
  }
}

/** Build adapter that writes the declared assemblies into Godot's run directory. */
function fakeBuild({ projectDir }: { projectDir: string }): Promise<string> {
  const output = join(projectDir, '.godot', 'mono', 'temp', 'bin', 'Debug');
  return (async () => {
    await mkdir(output, { recursive: true });
    for (const name of ASSEMBLIES) {
      await writeFile(join(output, name), name.toLowerCase().endsWith('.dll') ? PE_HEADER : '{}\n');
    }
    return output;
  })();
}

async function listFiles(root: string, prefix = ''): Promise<string[]> {
  const { readdir } = await import('node:fs/promises');
  const result: string[] = [];
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) result.push(...await listFiles(root, path));
    else result.push(path);
  }
  return result.sort();
}

beforeEach(async () => {
  workspace = await mkdtemp(join(tmpdir(), 'medot-rmva-prepare-spec-'));
});

afterEach(async () => {
  await rm(workspace, { recursive: true, force: true });
});

describe('stripSection', () => {
  it('removes the editor plugin section and keeps the remaining config bytes', () => {
    const text = 'a=1\r\n\r\n[editor_plugins]\r\n\r\nenabled=PackedStringArray("res://addons/gut/plugin.cfg")\r\n\r\n[rendering]\r\nb=2\r\n';
    expect(stripSection(text, 'editor_plugins')).toBe('a=1\r\n\r\n[rendering]\r\nb=2\r\n');
  });

  it('leaves config without the section untouched', () => {
    const text = '[application]\nname="x"\n';
    expect(stripSection(text, 'editor_plugins')).toBe(text);
  });
});

describe('stripGodotSharpDir', () => {
  it('drops the machine-local override and nothing else', () => {
    const text = '<Project>\n  <GodotSharpDir Condition="Exists(\'E:\\Godot\')">E:\\Godot</GodotSharpDir>\n  <Other/>\n</Project>\n';
    expect(stripGodotSharpDir(text)).toBe('<Project>\n  <Other/>\n</Project>\n');
  });
});

describe('isAllowlistedRuntimeFile', () => {
  it.each([
    ['Scenes/Boot.tscn', true],
    ['Scripts/RubyClasses/Bitmap.cs', true],
    ['RGSS/rpg/actor.rb', true],
    ['Shaders/SpriteShader.gdshader', true],
    ['Plugins/windows/libmruby_x64.dll', true],
    ['Plugins/macos/libmruby_x64.dylib', true],
    ['Plugins/windows/readme.txt', false],
    ['Plugins/windows/audio/ffmpeg.exe', true],
    ['Plugins/linux/audio/ffmpeg', true],
    ['Plugins/macos/audio/ffmpeg', true],
    ['Plugins/windows/audio/LICENSE.txt', true],
    ['Plugins/linux/audio/ffmpeg-8.1.3.tar.xz', true],
    ['Plugins/midi/TimGM6mb.sf2', true],
    ['Plugins/midi/GPL-2.0.txt', true],
    ['Plugins/midi/timgm6mb-soundfont_1.3.orig.tar.gz', true],
    ['Plugins/midi/unknown.sf2', false],
    ['Scripts/cache/state.bin', false],
    ['Scripts/tests/Runtime.cs', false],
    ['RGSS/tests/fixture.rb', false],
    ['RGSS/gameData/Data.rvdata2', false],
    ['Scenes/.godot/cache', false],
    ['project.godot', true],
    ['RGSS-Godot.csproj', true],
    ['icon.svg', true],
    ['tests/runtime.cs', false],
    ['docs/guide.md', false],
    ['README.md', false],
    ['rm_conf.json', false],
    ['.github/workflows/ci.yml', false],
    ['mruby-ext/xmake.lua', false],
    ['RGSS/AGENTS.md', false]
  ])('classifies %s as %s', (path, expected) => {
    expect(isAllowlistedRuntimeFile(path)).toBe(expected);
  });
});

describe('assertNativeLibrary', () => {
  it.each([
    ['empty', Buffer.alloc(0), /empty/],
    ['a Git LFS pointer', Buffer.from('version https://git-lfs.github.com/spec/v1\noid sha256:abc\n'), /LFS pointer/],
    ['a text placeholder', Buffer.from('not a dll'), /invalid header/]
  ])('rejects %s', (_label, bytes, reason) => {
    expect(() => assertNativeLibrary('Plugins/windows/libmruby_x64.dll', bytes)).toThrow(reason);
  });

  it('accepts a real PE image', () => {
    expect(() => assertNativeLibrary('Plugins/windows/libmruby_x64.dll', PE_HEADER)).not.toThrow();
  });
});

describe('prepareRuntime', () => {
  async function createSource(): Promise<{ source: string; pin: string }> {
    const source = join(workspace, 'source');
    await writeFixtureSource(source);
    git(source, 'init', '--quiet');
    // The fixture must keep the bytes it writes: a global autocrlf would
    // rewrite them on add and make the copied-content assertions meaningless.
    git(source, 'config', 'core.autocrlf', 'false');
    git(source, 'add', '--all');
    git(source, 'commit', '--quiet', '-m', 'fixture');
    // Untracked developer state must never reach the snapshot.
    await mkdir(join(source, 'gameData'), { recursive: true });
    await writeFile(join(source, 'gameData', 'Data.rvdata2'), 'game');
    await mkdir(join(source, '.godot'), { recursive: true });
    await writeFile(join(source, '.godot', 'cache'), 'cache');
    return { source, pin: git(source, 'rev-parse', 'HEAD').trim() };
  }

  it('copies only allowlisted content and records provenance', async () => {
    const { source, pin } = await createSource();
    const output = join(workspace, 'out');

    const result = await prepareRuntime({ sourceDir: source, pin, outputDir: output, build: fakeBuild });

    expect(result.commit).toBe(pin);
    expect(await listFiles(output)).toEqual([
      'Plugins/windows/libmruby_x64.dll',
      'RGSS-Godot.csproj',
      'RGSS/main.rb',
      'Scenes/Boot.tscn',
      'Scripts/GameManager.cs',
      'Shaders/SpriteShader.gdshader',
      'icon.svg',
      'managed/GodotSharp.dll',
      'managed/GodotSharpEditor.dll',
      'managed/ICSharpCode.SharpZipLib.dll',
      'managed/MRuby.Library.dll',
      'managed/MeltySynth.dll',
      'managed/RGSS-Godot.deps.json',
      'managed/RGSS-Godot.dll',
      'managed/RGSS-Godot.runtimeconfig.json',
      'project.godot',
      'provenance.json'
    ]);
    const provenance: unknown = JSON.parse(await readFile(join(output, 'provenance.json'), 'utf8'));
    expect(provenance).toEqual({ formatVersion: 1, source, commit: pin, managedAssemblies: [...ASSEMBLIES] });
  });

  it('strips developer-only config from the generated project files', async () => {
    const { source, pin } = await createSource();
    const output = join(workspace, 'out');

    await prepareRuntime({ sourceDir: source, pin, outputDir: output, build: fakeBuild });

    const project = await readFile(join(output, 'project.godot'), 'utf8');
    expect(project).not.toContain('[editor_plugins]');
    expect(project).toContain('[rendering]');
    const csproj = await readFile(join(output, 'RGSS-Godot.csproj'), 'utf8');
    expect(csproj).not.toContain('GodotSharpDir');
    expect(csproj).toContain('<Project Sdk="Godot.NET.Sdk/4.6.1">');
  });

  it('refuses a source checkout that is not at the pinned commit', async () => {
    const { source } = await createSource();
    await expect(
      prepareRuntime({ sourceDir: source, pin: '0'.repeat(40), outputDir: join(workspace, 'out'), build: fakeBuild })
    ).rejects.toThrow(/pins 0{40}/);
  });

  it('refuses modified tracked source files', async () => {
    const { source, pin } = await createSource();
    await writeFile(join(source, 'Scripts', 'GameManager.cs'), 'class Changed {}\n');
    await expect(
      prepareRuntime({ sourceDir: source, pin, outputDir: join(workspace, 'out'), build: fakeBuild })
    ).rejects.toThrow(/modified tracked files:[\s\S]*GameManager\.cs/);
  });

  it('refuses an uninitialized source checkout', async () => {
    const source = join(workspace, 'missing');
    await mkdir(source, { recursive: true });
    await expect(
      prepareRuntime({ sourceDir: source, pin: 'a'.repeat(40), outputDir: join(workspace, 'out'), build: fakeBuild })
    ).rejects.toThrow(/not an initialized git checkout/);
  });

  it('refuses a source missing required runtime content', async () => {
    const { source, pin } = await createSource();
    git(source, 'rm', '--quiet', '--cached', '-r', 'Scenes');
    await rm(join(source, 'Scenes'), { recursive: true, force: true });
    git(source, 'commit', '--quiet', '-m', 'drop scenes');
    const head = git(source, 'rev-parse', 'HEAD').trim();
    await expect(
      prepareRuntime({ sourceDir: source, pin: head, outputDir: join(workspace, 'out'), build: fakeBuild })
    ).rejects.toThrow(/missing required content: Scenes\//);
    expect(head).not.toBe(pin);
  });

  it('keeps the previous snapshot when the build fails', async () => {
    const { source, pin } = await createSource();
    const output = join(workspace, 'out');
    await prepareRuntime({ sourceDir: source, pin, outputDir: output, build: fakeBuild });
    const before = await readFile(join(output, 'provenance.json'), 'utf8');

    await expect(
      prepareRuntime({
        sourceDir: source,
        pin,
        outputDir: output,
        build: async () => { throw new RuntimePrepareError('dotnet build failed'); }
      })
    ).rejects.toThrow(/dotnet build failed/);

    expect(await readFile(join(output, 'provenance.json'), 'utf8')).toBe(before);
    expect(await stat(join(output, 'managed', 'RGSS-Godot.dll')).then((info) => info.size)).toBeGreaterThan(0);
  });

  it('rejects a build that produces a non-PE assembly', async () => {
    const { source, pin } = await createSource();
    await expect(
      prepareRuntime({
        sourceDir: source,
        pin,
        outputDir: join(workspace, 'out'),
        build: async ({ projectDir }: { projectDir: string }) => {
          const output = join(projectDir, '.godot', 'mono', 'temp', 'bin', 'Debug');
          await mkdir(output, { recursive: true });
          for (const name of ASSEMBLIES) {
            await writeFile(join(output, name), name === 'RGSS-Godot.dll' ? 'fake' : '{}');
          }
          return output;
        }
      })
    ).rejects.toThrow(/RGSS-Godot\.dll \(not a PE image\)/);
    await expect(stat(join(workspace, 'out'))).rejects.toThrow();
  });
});
