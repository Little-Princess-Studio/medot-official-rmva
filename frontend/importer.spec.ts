import { beforeEach, describe, expect, it, vi } from 'vitest';
import { unwrapInvoke } from './testing/unwrapInvoke';
import { createPinia, setActivePinia } from 'pinia';
import manifest from './manifest.json';
import { importRmvaFiles, importRmvaMaps, importRmvaMapGraph, extractEventPages, toStoreMap, toStoreMaps } from './importer';
import { mapRmvaTable } from './mapper';
import { useDatabaseStore } from '../../store/useDatabaseStore';

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn()
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: tauriMocks.invoke
}));

let nextRubyId = 1;

function rubyObject(className: string, ivars: Record<string, unknown>) {
  const value = {
    __class: className,
    __id: nextRubyId,
    ivars
  };
  nextRubyId += 1;
  return value;
}

function rubyArray(items: unknown[]) {
  const value = {
    __class: 'Array',
    __id: nextRubyId,
    items
  };
  nextRubyId += 1;
  return value;
}

const actorsFixture = () =>
  rubyArray([
    null,
    rubyObject('RPG::Actor', {
      '@id': 1,
      '@name': 'Harold',
      '@nickname': 'Hero',
      '@note': '<main>',
      '@icon_index': 12,
      '@description': 'Lead party member',
      '@class_id': 1,
      '@initial_level': 1,
      '@max_level': 99,
      '@character_name': 'Actor1',
      '@face_index': 0,
      '@equips': rubyArray([1, 0, 0, 0, 0]),
      '@face_name': 'ActorFace'
    }),
    rubyObject('RPG::Actor', {
      '@id': 2,
      '@name': 'Therese',
      '@nickname': 'Guard',
      '@note': '',
      '@icon_index': 13,
      '@description': 'Frontline guard',
      '@class_id': 2,
      '@initial_level': 3,
      '@max_level': 50,
      '@character_name': 'Actor2',
      '@face_index': 1,
      '@equips': rubyArray([2, 0, 0, 0, 0])
    })
  ]);

const emptyAnimationsFixture = () => rubyArray([null]);

const brokenSkillsFixture = () =>
  rubyArray([
    null,
    rubyObject('RPG::Skill', {
      '@id': 5,
      '@name': 'Fire',
      '@description': 'Deals fire damage.',
      '@note': '',
      '@stype_id': 1,
      '@mp_cost': 4,
      '@tp_cost': 0,
      '@animation_id': 999
    })
  ]);

const richSkillsFixture = () =>
  rubyArray([
    null,
    rubyObject('RPG::Skill', {
      '@id': 7,
      '@name': 'Flame Burst',
      '@description': 'Scorches all foes.',
      '@note': '<fire>',
      '@stype_id': 1,
      '@mp_cost': 8,
      '@tp_cost': 2,
      '@animation_id': 3,
      '@scope': 2,
      '@occasion': 1,
      '@speed': 5,
      '@success_rate': 95,
      '@repeats': 2,
      '@tp_gain': 4,
      '@hit_type': 1,
      '@icon_index': 64,
      '@required_wtype_id1': 1,
      '@required_wtype_id2': 0,
      '@message1': 'casts Flame Burst!',
      '@message2': 'The flames roar!',
      '@damage': rubyObject('RPG::UsableItem::Damage', {
        '@type': 1,
        '@element_id': 3,
        '@formula': 'a.mat * 2 - b.mdf',
        '@variance': 20,
        '@critical': true
      }),
      '@effects': rubyArray([
        rubyObject('RPG::UsableItem::Effect', {
          '@code': 21,
          '@data_id': 4,
          '@value1': 0.5,
          '@value2': 0
        })
      ]),
      '@features': rubyArray([
        rubyObject('RPG::BaseItem::Feature', {
          '@code': 31,
          '@data_id': 3,
          '@value': 1
        })
      ])
    })
  ]);

const richEnemiesFixture = () =>
  rubyArray([
    null,
    rubyObject('RPG::Enemy', {
      '@id': 4,
      '@name': 'Slime',
      '@note': '<ooze>',
      '@icon_index': 22,
      '@description': 'A weak gelatinous monster.',
      '@battler_name': 'Slime',
      '@params': rubyArray([100, 10, 12, 8, 6, 5, 7, 9]),
      '@exp': 12,
      '@gold': 8,
      '@battler_hue': 30,
      '@drop_items': rubyArray([
        rubyObject('RPG::Enemy::DropItem', {
          '@kind': 1,
          '@data_id': 2,
          '@denominator': 3
        })
      ]),
      '@actions': rubyArray([
        rubyObject('RPG::Enemy::Action', {
          '@skill_id': 1,
          '@condition_type': 0,
          '@condition_param1': 0,
          '@condition_param2': 0,
          '@rating': 5
        })
      ]),
      '@features': rubyArray([
        rubyObject('RPG::BaseItem::Feature', {
          '@code': 11,
          '@data_id': 1,
          '@value': 0.5
        })
      ])
    })
  ]);

const richClassesFixture = () =>
  rubyArray([
    null,
    rubyObject('RPG::Class', {
      '@id': 2,
      '@name': 'Mage',
      '@note': '<caster>',
      '@icon_index': 44,
      '@description': 'Controls elemental magic.',
      '@exp_params': rubyArray([30, 20, 30, 30]),
      '@params': rubyObject('Table', {
        '@xsize': 2,
        '@ysize': 3,
        '@zsize': 4,
        '@data': rubyArray([1, 2, 3, 4, 5, 6, 7, 8])
      }),
      '@learnings': rubyArray([
        rubyObject('RPG::Class::Learning', {
          '@level': 3,
          '@skill_id': 7,
          '@note': 'early fire'
        })
      ])
    })
  ]);

const richStatesFixture = () =>
  rubyArray([
    null,
    rubyObject('RPG::State', {
      '@id': 6,
      '@name': 'Poison',
      '@note': '<dot>',
      '@description': 'Loses HP each turn.',
      '@restriction': 0,
      '@icon_index': 96,
      '@priority': 60,
      '@remove_at_battle_end': true,
      '@remove_by_restriction': false,
      '@auto_removal_timing': 1,
      '@min_turns': 2,
      '@max_turns': 5,
      '@remove_by_damage': true,
      '@chance_by_damage': 35,
      '@remove_by_walking': true,
      '@steps_to_remove': 100,
      '@message1': 'is poisoned!',
      '@message2': 'is still poisoned.',
      '@message3': 'takes poison damage.',
      '@message4': 'is no longer poisoned.',
      '@features': rubyArray([
        rubyObject('RPG::BaseItem::Feature', {
          '@code': 22,
          '@data_id': 7,
          '@value': -0.1
        })
      ])
    })
  ]);

const richSystemFixture = () =>
  rubyObject('RPG::System', {
    '@japanese': false,
    '@game_title': 'Fixture Quest',
    '@currency_unit': 'G',
    '@version_id': 12345,
    '@party_members': rubyArray([1, 2, 3]),
    '@elements': rubyArray(['', 'Physical', 'Fire']),
    '@skill_types': rubyArray(['', 'Magic']),
    '@weapon_types': rubyArray(['', 'Sword']),
    '@armor_types': rubyArray(['', 'Shield']),
    '@switches': rubyArray([null, 'Intro Complete']),
    '@variables': rubyArray([null, 'Gold Earned']),
    '@terms': rubyObject('RPG::System::Terms', {
      '@basic': rubyArray(['Level', 'Lv']),
      '@params': rubyArray(['MHP', 'MMP']),
      '@commands': rubyArray(['Fight', 'Escape'])
    }),
    '@opt_draw_title': false,
    '@opt_use_midi': true,
    '@opt_transparent': true,
    '@opt_followers': false,
    '@opt_slip_death': true,
    '@opt_floor_death': true,
    '@opt_display_tp': false,
    '@opt_extra_exp': true,
    '@test_battlers': rubyArray([
      rubyObject('RPG::System::TestBattler', {
        '@actor_id': 1,
        '@level': 5,
        '@equips': rubyArray([1, 0, 0, 0, 0])
      })
    ]),
    '@test_troop_id': 6,
    '@battleback1_name': 'Grassland',
    '@battleback2_name': 'Clouds',
    '@battler_name': 'HeroBattler',
    '@battler_hue': 45,
    '@edit_map_id': 9
  });

const richItemsFixture = () =>
  rubyArray([
    null,
    rubyObject('RPG::Item', {
      '@id': 3,
      '@name': 'Potion',
      '@description': 'Restores HP.',
      '@note': '<heal>',
      '@itype_id': 1,
      '@price': 50,
      '@consumable': true,
      '@animation_id': 1,
      '@scope': 7,
      '@occasion': 0,
      '@speed': 0,
      '@success_rate': 100,
      '@repeats': 1,
      '@tp_gain': 0,
      '@hit_type': 0,
      '@icon_index': 176,
      '@damage': rubyObject('RPG::UsableItem::Damage', {
        '@type': 0,
        '@element_id': 0,
        '@formula': '0',
        '@variance': 20,
        '@critical': false
      }),
      '@effects': rubyArray([]),
      '@features': rubyArray([
        rubyObject('RPG::BaseItem::Feature', {
          '@code': 22,
          '@data_id': 0,
          '@value': 0.25
        })
      ])
    })
  ]);

describe('rmva-support importer', () => {
  beforeEach(() => {
    nextRubyId = 1;
    tauriMocks.invoke.mockReset();
    setActivePinia(createPinia());
  });

  it('maps 1-based RMVA actor arrays to string-keyed Medot rows', () => {
    const result = mapRmvaTable('actors', actorsFixture());

    expect(result.rows).toEqual({
      '1': {
        id: '1',
        name: 'Harold',
        nickname: 'Hero',
        note: '<main>',
        iconIndex: 12,
        description: 'Lead party member',
        classId: '1',
        initialLevel: 1,
        maxLevel: 99,
        characterName: 'Actor1',
        characterIndex: 0,
        faceName: 'ActorFace',
        faceIndex: 0,
        battlerName: '',
        features: [],
        equips: ['1', 0, 0, 0, 0]
      },
      '2': {
        id: '2',
        name: 'Therese',
        nickname: 'Guard',
        note: '',
        iconIndex: 13,
        description: 'Frontline guard',
        classId: '2',
        initialLevel: 3,
        maxLevel: 50,
        characterName: 'Actor2',
        characterIndex: 0,
        faceName: '',
        faceIndex: 1,
        battlerName: '',
        features: [],
        equips: ['2', 0, 0, 0, 0]
      }
    });
    expect(result.unmapped).not.toContain('actors.1.@face_name');
    expect(result.unmapped).not.toContain('actors.1.@icon_index');
    expect(result.unmapped).not.toContain('actors.1.@description');
  });

  it('maps RMVA item features as JSON feature rows', () => {
    const result = mapRmvaTable('items', richItemsFixture());

    expect(result.rows['3']).toMatchObject({
      id: '3',
      name: 'Potion',
      features: [{ code: 22, dataId: 0, value: 0.25 }]
    });
    expect(result.unmapped).toEqual([]);
  });

  it('maps rich RMVA skill fields including damage, effects, and features', () => {
    const result = mapRmvaTable('skills', richSkillsFixture());

    expect(result.rows['7']).toMatchObject({
      id: '7',
      name: 'Flame Burst',
      scope: 2,
      occasion: 1,
      speed: 5,
      successRate: 95,
      repeats: 2,
      tpGain: 4,
      hitType: 1,
      iconIndex: 64,
      requiredWtypeId1: 1,
      requiredWtypeId2: 0,
      message1: 'casts Flame Burst!',
      message2: 'The flames roar!',
      damage: {
        type: 1,
        elementId: 3,
        formula: 'a.mat * 2 - b.mdf',
        variance: 20,
        critical: true
      },
      effects: [{ code: 21, dataId: 4, value1: 0.5, value2: 0 }],
      features: [{ code: 31, dataId: 3, value: 1 }]
    });
    expect(result.unmapped).toEqual([]);
  });

  it('maps rich RMVA enemy fields including params, drops, actions, and features', () => {
    const result = mapRmvaTable('enemies', richEnemiesFixture());

    expect(result.rows['4']).toMatchObject({
      id: '4',
      name: 'Slime',
      iconIndex: 22,
      description: 'A weak gelatinous monster.',
      params: [100, 10, 12, 8, 6, 5, 7, 9],
      exp: 12,
      gold: 8,
      battlerHue: 30,
      dropItems: [{ kind: 1, dataId: 2, denominator: 3 }],
      actions: [{ skillId: 1, conditionType: 0, conditionParam1: 0, conditionParam2: 0, rating: 5 }],
      features: [{ code: 11, dataId: 1, value: 0.5 }]
    });
    expect(result.unmapped).toEqual([]);
  });

  it('maps class learnings as deep-flattened JSON rows', () => {
    const result = mapRmvaTable('classes', richClassesFixture());

    expect(result.rows['2']).toMatchObject({
      id: '2',
      name: 'Mage',
      iconIndex: 44,
      description: 'Controls elemental magic.',
      expParams: [30, 20, 30, 30],
      params: { xsize: 2, ysize: 3, zsize: 4, data: [1, 2, 3, 4, 5, 6, 7, 8] },
      learnings: [{ level: 3, skillId: 7, note: 'early fire' }]
    });
    expect(result.unmapped).toEqual([]);
  });

  it('maps rich RMVA state settings and features', () => {
    const result = mapRmvaTable('states', richStatesFixture());

    expect(result.rows['6']).toMatchObject({
      id: '6',
      name: 'Poison',
      description: 'Loses HP each turn.',
      iconIndex: 96,
      priority: 60,
      removeAtBattleEnd: true,
      removeByRestriction: false,
      autoRemovalTiming: 1,
      minTurns: 2,
      maxTurns: 5,
      removeByDamage: true,
      chanceByDamage: 35,
      removeByWalking: true,
      stepsToRemove: 100,
      message1: 'is poisoned!',
      message2: 'is still poisoned.',
      message3: 'takes poison damage.',
      message4: 'is no longer poisoned.',
      features: [{ code: 22, dataId: 7, value: -0.1 }]
    });
    expect(result.unmapped).toEqual([]);
  });

  it('maps rich RMVA system lists and terms', () => {
    const result = mapRmvaTable('system', richSystemFixture());

    expect(result.rows['1']).toMatchObject({
      id: '1',
      japanese: false,
      gameTitle: 'Fixture Quest',
      currencyUnit: 'G',
      versionId: 12345,
      partyMembers: [1, 2, 3],
      elements: ['Physical', 'Fire'],
      skillTypes: ['Magic'],
      weaponTypes: ['Sword'],
      armorTypes: ['Shield'],
      switches: ['Intro Complete'],
      variables: ['Gold Earned'],
      terms: {
        basic: ['Level', 'Lv'],
        params: ['MHP', 'MMP'],
        commands: ['Fight', 'Escape']
      },
      optDrawTitle: false,
      optUseMidi: true,
      optTransparent: true,
      optFollowers: false,
      optSlipDeath: true,
      optFloorDeath: true,
      optDisplayTp: false,
      optExtraExp: true,
      testBattlers: [{ actorId: 1, level: 5, equips: [1, 0, 0, 0, 0] }],
      testTroopId: 6,
      battleback1Name: 'Grassland',
      battleback2Name: 'Clouds',
      battlerName: 'HeroBattler',
      battlerHue: 45,
      editMapId: 9
    });
    expect(result.unmapped).toEqual([]);
  });

  it('rejects dangerous RMVA row ids instead of writing prototype keys', () => {
    const result = mapRmvaTable(
      'actors',
      rubyArray([
        null,
        rubyObject('RPG::Actor', {
          '@id': '__proto__',
          '@name': 'Polluter',
          '@nickname': '',
          '@note': '',
          '@class_id': 1,
          '@initial_level': 1,
          '@max_level': 99,
          '@character_name': '',
          '@face_index': 0,
          '@equips': rubyArray([])
        })
      ])
    );

    expect(Object.keys(result.rows)).toEqual([]);
    expect(result.unmapped).toContain('actors.__proto__.@id');
    expect(Object.prototype).not.toHaveProperty('name', 'Polluter');
  });

  it('drops dangerous nested RMVA hash keys while preserving safe keys', () => {
    const result = mapRmvaTable(
      'system',
      rubyObject('RPG::System', {
        '@game_title': 'Safe Hash',
        '@currency_unit': 'G',
        '@version_id': 1,
        '@terms': rubyHash([
          ['__proto__', rubyObject('Object', { '@polluted': true })],
          ['safe', 'kept']
        ])
      })
    );

    expect(result.rows['1'].terms).toEqual({ safe: 'kept' });
    expect(result.rows['1'].terms).not.toHaveProperty('__proto__');
    expect(Object.prototype).not.toHaveProperty('polluted');
  });

  it('imports actor rvdata2 into a FillProposal without mutating the database store', async () => {
    tauriMocks.invoke.mockResolvedValue(actorsFixture());

    const result = await importRmvaFiles([{ tableId: 'actors', path: 'Data/Actors.rvdata2' }]);

    expect(tauriMocks.invoke).toHaveBeenCalledWith('template_invoke', { templateId: 'rmva', method: 'parse_rvdata2', params: { path: 'Data/Actors.rvdata2' } });
    expect(result.ok).toBe(true);

    if (!result.ok) throw new Error('Expected import to pass integrity validation');

    expect(result.report.mapped).toBe(2);
    expect(result.report.unmapped).not.toContain('actors.1.@face_name');
    expect(result.proposal).toMatchObject({
      tableId: 'rmva-import',
      intent: 'Import RMVA Project',
      integrityReport: { ok: true, violations: [] }
    });
    expect(result.proposal.patch).toEqual([
      {
        op: 'set',
        table: 'actors',
        id: '1',
        value: expect.objectContaining({ id: '1', name: 'Harold', classId: '1' })
      },
      {
        op: 'set',
        table: 'actors',
        id: '2',
        value: expect.objectContaining({ id: '2', name: 'Therese', classId: '2' })
      }
    ]);
    expect(useDatabaseStore().database).toEqual({});
  });

  it('returns integrity violations for broken imports without writing to the database store', async () => {
    tauriMocks.invoke.mockImplementation(async (command: string, rawArgs: Record<string, unknown>) => {
      const args = unwrapInvoke(command, rawArgs).args as { path: string };
      if (args.path.endsWith('Animations.rvdata2')) return emptyAnimationsFixture();
      if (args.path.endsWith('Skills.rvdata2')) return brokenSkillsFixture();
      throw new Error(`Unexpected fixture path: ${args.path}`);
    });

    const result = await importRmvaFiles([
      { tableId: 'animations', path: 'Data/Animations.rvdata2' },
      { tableId: 'skills', path: 'Data/Skills.rvdata2' }
    ]);

    expect(tauriMocks.invoke).toHaveBeenCalledWith('template_invoke', { templateId: 'rmva', method: 'parse_rvdata2', params: { path: 'Data/Animations.rvdata2' } });
    expect(tauriMocks.invoke).toHaveBeenCalledWith('template_invoke', { templateId: 'rmva', method: 'parse_rvdata2', params: { path: 'Data/Skills.rvdata2' } });
    expect(result.ok).toBe(false);
    expect(result.report.mapped).toBe(1);
    expect(result.report.violations).toHaveLength(1);
    expect(result.report.violations[0]).toMatchObject({
      table: 'skills',
      rowId: '5',
      field: 'animationId',
      refTable: 'animations',
      badValue: '999'
    });
    expect(useDatabaseStore().database).toEqual({});
  });

  it('declares native-bridge permission and inline RMVA schemas in the manifest', () => {
    expect(manifest.permissions).toContain('native-bridge');
    expect(manifest.contributes.schemas).toHaveLength(1);
    expect(manifest.contributes.schemas[0].tables).toHaveLength(13);
    expect(manifest.contributes.schemas[0]).not.toHaveProperty('entry');
  });
});

function tableData(width: number, height: number, depth: number): number[] {
  return Array.from({ length: width * height * depth }, () => 0);
}

function setTableCell(data: number[], width: number, height: number, x: number, y: number, z: number, value: number): void {
  data[x + y * width + z * width * height] = value;
}

function goldenMapGraph(): Record<string, unknown> {
  nextRubyId = 1;
  const width = 4;
  const height = 4;
  const data = tableData(width, height, 4);
  setTableCell(data, width, height, 0, 0, 0, 100);
  setTableCell(data, width, height, 1, 1, 1, 200);
  setTableCell(data, width, height, 2, 2, 3, 1);

  const commandList = rubyArray([
    rubyObject('RPG::EventCommand', { '@code': 355, '@indent': 0, '@parameters': rubyArray(["puts 'hello'"]) }),
    rubyObject('RPG::EventCommand', { '@code': 655, '@indent': 0, '@parameters': rubyArray(["puts 'world'"]) }),
    rubyObject('RPG::EventCommand', { '@code': 401, '@indent': 0, '@parameters': rubyArray(['text line']) }),
    rubyObject('RPG::EventCommand', { '@code': 0, '@indent': 0, '@parameters': rubyArray([]) })
  ]);
  const page = rubyObject('RPG::Event::Page', { '@trigger': 0, '@list': commandList });
  const event = rubyObject('RPG::Event', {
    '@id': 1,
    '@name': 'Synthetic Script Event',
    '@x': 2,
    '@y': 1,
    '@pages': rubyArray([page])
  });

  return rubyObject('RPG::Map', {
    '@display_name': '',
    '@tileset_id': 1,
    '@width': width,
    '@height': height,
    '@scroll_type': 0,
    '@data': rubyObject('Table', {
      '@xsize': width,
      '@ysize': height,
      '@zsize': 4,
      '@data': rubyArray(data)
    }),
    '@events': rubyHash([[1, event]])
  });
}

function rubyHash(entries: [unknown, unknown][]) {
  const value = {
    __class: 'Hash',
    __id: nextRubyId,
    entries
  };
  nextRubyId += 1;
  return value;
}

describe('rmva-support map + event import', () => {
  beforeEach(() => {
    nextRubyId = 1;
    tauriMocks.invoke.mockReset();
    setActivePinia(createPinia());
  });

  it('translates a single parsed RPG::Map graph into layers, events, and grouped command pages', () => {
    const source = goldenMapGraph();

    const result = importRmvaMapGraph('Map001.rvdata2', source);

    expect(result.mapId).toBe('1');
    expect(result.fileName).toBe('Map001.rvdata2');
    expect(result.source).toBe(source);
    expect(result.imported.width).toBe(4);
    expect(result.imported.height).toBe(4);
    expect(result.imported.layers.map((layer) => layer.name)).toEqual(['z0', 'z1', 'z2', 'shadow']);
    expect(result.imported.events).toHaveLength(1);

    // One event, one page; T24 collapses the 355 + 655 script run into one command.
    expect(result.eventPages).toHaveLength(1);
    expect(result.eventPages[0]).toHaveLength(3);
    expect(result.eventPages[0][0]).toMatchObject({
      code: 355,
      parameters: ["puts 'hello'\nputs 'world'"]
    });
    expect(result.eventPages[0][1]).toMatchObject({ code: 401 });
    expect(result.eventPages[0][2]).toMatchObject({ code: 0 });
  });

  it('extractEventPages returns one command list per event page', () => {
    const pages = extractEventPages(goldenMapGraph());
    expect(pages).toHaveLength(1);
    expect(pages[0].map((command) => command.code)).toEqual([355, 401, 0]);
  });

  it('projects per-page navigation summaries for a multi-page event', () => {
    nextRubyId = 1;
    const width = 4;
    const height = 4;
    const data = tableData(width, height, 4);
    const emptyList = () => rubyArray([rubyObject('RPG::EventCommand', { '@code': 0, '@indent': 0, '@parameters': rubyArray([]) })]);
    // Page 0: Action trigger, no condition. Page 1: Autorun (trigger 3) with a switch condition.
    const page0 = rubyObject('RPG::Event::Page', { '@trigger': 0, '@list': emptyList() });
    const page1 = rubyObject('RPG::Event::Page', {
      '@trigger': 3,
      '@condition': rubyObject('RPG::Event::Page::Condition', { '@switch1_valid': true, '@switch1_id': 5 }),
      '@list': emptyList()
    });
    const event = rubyObject('RPG::Event', { '@id': 7, '@name': 'Chest', '@x': 1, '@y': 1, '@pages': rubyArray([page0, page1]) });
    const mapGraph = rubyObject('RPG::Map', {
      '@display_name': '',
      '@tileset_id': 1,
      '@width': width,
      '@height': height,
      '@scroll_type': 0,
      '@data': rubyObject('Table', { '@xsize': width, '@ysize': height, '@zsize': 4, '@data': rubyArray(data) }),
      '@events': rubyHash([[7, event]])
    });

    const storeMap = toStoreMap(importRmvaMapGraph('Map003.rvdata2', mapGraph).imported, 32);
    const stored = storeMap.events['7'];

    expect(stored.pageCount).toBe(2);
    expect(stored.pages).toEqual([
      { pageIndex: 0, documentId: 'map3-ev7-p0', triggerType: 'Action', hasCondition: false },
      { pageIndex: 1, documentId: 'map3-ev7-p1', triggerType: 'Auto', hasCondition: true }
    ]);
  });

  it('parses every Data/MapXXX.rvdata2 file via the native bridge and skips non-map files', async () => {
    tauriMocks.invoke.mockImplementation(async (command: string, rawArgs: Record<string, unknown>) => {
      const args = unwrapInvoke(command, rawArgs).args as { path: string };
      if (args.path.endsWith('Map001.rvdata2')) return goldenMapGraph();
      throw new Error(`Unexpected fixture path: ${args.path}`);
    });

    const result = await importRmvaMaps('/tmp/rmva-project', ['Map001.rvdata2', 'MapInfos.rvdata2', 'notes.txt']);

    expect(tauriMocks.invoke).toHaveBeenCalledTimes(1);
    expect(tauriMocks.invoke).toHaveBeenCalledWith('template_invoke', {
      templateId: 'rmva',
      method: 'parse_rvdata2',
      params: { path: '/tmp/rmva-project/Data/Map001.rvdata2' }
    });
    expect(result.maps).toHaveLength(1);
    expect(result.maps[0].mapId).toBe('1');
    expect(result.maps[0].imported.events).toHaveLength(1);
    expect(result.maps[0].eventPages[0]).toHaveLength(3);
  });
});

describe('rmva-support store projection', () => {
  beforeEach(() => {
    nextRubyId = 1;
  });

  it('toStoreMap projects layers directly and keys events by eventId with the injected tileSize', () => {
    const imported = importRmvaMapGraph('Map001.rvdata2', goldenMapGraph()).imported;

    const storeMap = toStoreMap(imported, 48);

    expect(storeMap.width).toBe(4);
    expect(storeMap.height).toBe(4);
    expect(storeMap.tileSize).toBe(48);
    expect(storeMap.layers).toBe(imported.layers);
    // Array of events collapses to an eventId-keyed dict; the raw _rmvaEvent graph is dropped.
    expect(Object.keys(storeMap.events)).toEqual(['1']);
    expect(storeMap.events['1']).toEqual({
      eventId: '1',
      x: 2,
      y: 1,
      triggerType: 'Action',
      pageCount: 1,
      pages: [{ pageIndex: 0, documentId: 'map1-ev1-p0', triggerType: 'Action', hasCondition: false }]
    });
    expect(storeMap.events['1']).not.toHaveProperty('_rmvaEvent');
  });

  it('toStoreMaps keys each projected map by its mapId', () => {
    const maps = [importRmvaMapGraph('Map001.rvdata2', goldenMapGraph())];

    const storeMaps = toStoreMaps(maps, 32);

    expect(Object.keys(storeMaps)).toEqual(['1']);
    expect(storeMaps['1'].tileSize).toBe(32);
    expect(storeMaps['1'].width).toBe(4);
  });
});
