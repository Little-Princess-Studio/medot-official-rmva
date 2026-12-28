import { describe, expect, it } from 'vitest';
import { exportRubyStageConstants } from './exportRubyStageConstants';

describe('exportRubyStageConstants', () => {
  it('formats paths, anchors, and occluders into deterministic RGSS3 Ruby module constants', () => {
    const ruby = exportRubyStageConstants({
      id: 'm16-carry-basin',
      title: 'M-16 Carry Basin',
      viewport: { width: 640, height: 416 },
      entities: [
        { id: 'path.walk', kind: 'path', points: [[96, 224], [222, 224], [244, 294]] },
        { id: 'anchor.basin', kind: 'anchor', x: 458, y: 252, zoom: 0.85 },
        {
          id: 'occ.doorframe',
          kind: 'occluder',
          rect: { x: 196, y: 144, width: 54, height: 118 },
          mode: 'whenActorAboveY',
          thresholdY: 248
        }
      ]
    });

    expect(ruby).toContain('module MedotStage_M16CarryBasin');
    expect(ruby).toContain("STAGE_ID = 'm16-carry-basin'");
    expect(ruby).toContain('VIEWPORT = { :width => 640, :height => 416 }');
    expect(ruby).toContain(':PATH_WALK => [[96, 224], [222, 224], [244, 294]],');
    expect(ruby).toContain(':ANCHOR_BASIN => { :x => 458, :y => 252, :zoom => 0.85 },');
    expect(ruby).toContain(':OCC_DOORFRAME => { :x => 196, :y => 144, :width => 54, :height => 118, :mode => :whenActorAboveY, :threshold_y => 248 },');
  });

  it('accepts {x, y} point objects and type-discriminated entities without throwing', () => {
    const ruby = exportRubyStageConstants({
      id: 'act1-opening',
      viewport: { width: 640, height: 416 },
      entities: [
        { id: 'walk-path', type: 'path', points: [{ x: 96, y: 224 }, { x: 222, y: 224 }] },
        { id: 'basin', type: 'anchor', x: 458, y: 252 },
        { id: 'door', type: 'occluder', rect: { x: 196, y: 144, w: 54, h: 118 }, thresholdY: 248 }
      ]
    });
    expect(ruby).toContain('module MedotStage_Act1Opening');
    expect(ruby).toContain(':WALK_PATH => [[96, 224], [222, 224]],');
    expect(ruby).toContain(':BASIN => { :x => 458, :y => 252, :zoom => 1 },');
    expect(ruby).toContain(':DOOR => { :x => 196, :y => 144, :width => 54, :height => 118, :mode => :whenActorAboveY, :threshold_y => 248 },');
  });
});
