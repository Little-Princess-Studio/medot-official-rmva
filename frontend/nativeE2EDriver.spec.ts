import { describe, expect, it } from 'vitest';
import {
  buildNativeRmvaE2ERubyDriver,
  injectNativeE2EDriverSection,
  validateAndNormalizeE2ESteps
} from './nativeE2EDriver';

describe('nativeE2EDriver', () => {
  it('builds a deterministic RGSS3 Ruby driver with snapshot, keyPress, waitFrames, screenshot, and ruby steps', () => {
    const src = buildNativeRmvaE2ERubyDriver({
      bootFrames: 60,
      resultRelativePath: '__medot_e2e_result.json',
      screenshotsRelativeDir: '__medot_e2e_shots',
      steps: [
        { kind: 'snapshot', label: 'title-ready' },
        { kind: 'keyPress', key: 'Enter', holdFrames: 4, repeat: 1, label: 'new-game' },
        { kind: 'waitFrames', frames: 60, label: 'wait-map' },
        { kind: 'snapshot', label: 'map-loaded' },
        { kind: 'screenshot', label: 'player-down', filename: 'player_down.png' },
        { kind: 'ruby', label: 'check-actor', code: '$game_player.character_name' }
      ]
    });

    expect(src).toContain('module MedotNativeE2E');
    expect(src).toContain('Graphics.snap_to_bitmap');
    expect(src).toContain('Zlib::Deflate.deflate');
    expect(src).toContain('"characterName" => char_name');
    expect(src).toContain('"canMove" => can_move');
    expect(src).toContain('"passable" => passable');
    expect(src).toContain('"player_down.png"');
    expect(src).toContain(':key => "C"');
    expect(src).toContain('SceneManager.exit');
  });

  it('injects the driver section immediately before Main without mutating input array', () => {
    const original = [
      { id: 1, name: 'Vocab', file: 'Vocab.rb', source: 'module Vocab; end' },
      { id: 2, name: 'Scene_Map', file: 'Scene_Map.rb', source: 'class Scene_Map; end' },
      { id: 10, name: 'Main', file: 'Main.rb', source: 'rgss_main { SceneManager.run }' }
    ];
    const patched = injectNativeE2EDriverSection(original, '# driver');

    expect(original).toHaveLength(3);
    expect(patched).toHaveLength(4);
    expect(patched[2]).toMatchObject({ id: 11, name: '__MedotNativeE2EDriver', source: '# driver' });
    expect(patched[3]).toMatchObject({ id: 10, name: 'Main' });
  });

  it('appends driver at the end when no Main section exists', () => {
    const original = [{ id: 5, name: 'Custom', file: 'Custom.rb', source: 'puts 1' }];
    const patched = injectNativeE2EDriverSection(original, '# driver');
    expect(patched.map((s) => s.name)).toEqual(['Custom', '__MedotNativeE2EDriver']);
  });

  it('rejects steps using type instead of kind or unknown kinds without silent fallback', () => {
    const badType = validateAndNormalizeE2ESteps([{ type: 'keyPress', key: 'Enter' }]);
    expect(badType.ok).toBe(false);
    expect(badType.errorCode).toBe('invalid_step_field');
    expect(badType.errorMessage).toContain("expected 'kind', got 'type'");

    const missingKind = validateAndNormalizeE2ESteps([{ label: 'oops' }]);
    expect(missingKind.ok).toBe(false);
    expect(missingKind.errorCode).toBe('invalid_step_kind');

    const badKind = validateAndNormalizeE2ESteps([{ kind: 'clickButton' }]);
    expect(badKind.ok).toBe(false);
    expect(badKind.errorCode).toBe('invalid_step_kind');

    const valid = validateAndNormalizeE2ESteps([
      { kind: 'snapshot', label: 'title' },
      { kind: 'keyPress', key: 'Enter', holdFrames: 4 },
      { kind: 'screenshot', label: 'shot', filename: 'map.png' }
    ]);
    expect(valid.ok).toBe(true);
    expect(valid.normalized).toHaveLength(3);
    expect(valid.normalized[1]).toMatchObject({ index: 1, kind: 'keyPress', resolved: { key: 'Enter', symbol: 'C', holdFrames: 4, repeat: 1 } });
  });
});
