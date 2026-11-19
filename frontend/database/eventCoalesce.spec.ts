import { describe, expect, it } from 'vitest';
import {
  textCoalescer,
  commentCoalescer,
  switchCoalescer,
  selfSwitchCoalescer,
  waitCoalescer,
  goldCoalescer,
  transferCoalescer,
  itemCoalescer,
  weaponCoalescer,
  armorCoalescer,
  variableCoalescer,
  labelCoalescer,
  jumpCoalescer,
  shakeCoalescer,
  changeHpCoalescer,
  changeMpCoalescer,
  recoverAllCoalescer,
  changeExpCoalescer,
  changeLevelCoalescer,
  changeStateCoalescer,
  changeSkillsCoalescer,
  nameInputCoalescer,
  showPictureCoalescer,
  rotatePictureCoalescer,
  erasePictureCoalescer,
  fadeoutBgmCoalescer,
  fadeoutBgsCoalescer,
  tintScreenCoalescer,
  flashScreenCoalescer,
  tintPictureCoalescer,
  playBgmCoalescer,
  playBgsCoalescer,
  playMeCoalescer,
  playSeCoalescer,
  moveRouteCoalescer,
  weatherCoalescer,
  parallaxCoalescer,
  movePictureCoalescer,
  actorGraphicCoalescer,
  vehicleGraphicCoalescer,
  locationInfoCoalescer,
  exitEventCoalescer,
  breakLoopCoalescer,
  gatherFollowersCoalescer,
  stopSeCoalescer,
  abortBattleCoalescer,
  openMenuCoalescer,
  openSaveCoalescer,
  gameOverCoalescer,
  returnToTitleCoalescer,
  saveBgmCoalescer,
  resumeBgmCoalescer,
  transparencyCoalescer,
  fadeoutScreenCoalescer,
  fadeinScreenCoalescer,
  scrollMapCoalescer,
  playMovieCoalescer,
  getOnOffVehicleCoalescer,
  eraseEventCoalescer,
  setVehicleLocationCoalescer,
  setEventLocationCoalescer,
  showAnimationCoalescer,
  showBalloonCoalescer,
  changePartyMemberCoalescer,
  changeBattleBgmCoalescer,
  changeVictoryMeCoalescer,
  changeSaveAccessCoalescer,
  changeMenuAccessCoalescer,
  changeEncounterCoalescer,
  changeFormationAccessCoalescer,
  changeWindowColorCoalescer,
  changePlayerFollowersCoalescer,
  inputNumberCoalescer,
  selectItemCoalescer,
  callCommonEventCoalescer,
  controlTimerCoalescer,
  scrollingTextCoalescer,
  changeParametersCoalescer,
  changeEquipmentCoalescer,
  changeNameCoalescer,
  changeNicknameCoalescer,
  changeClassCoalescer,
  shopCoalescer,
  scriptCoalescer,
  changeEnemyHpCoalescer,
  changeEnemyMpCoalescer,
  changeEnemyStateCoalescer,
  enemyRecoverAllCoalescer,
  enemyAppearCoalescer,
  enemyTransformCoalescer,
  showBattleAnimationCoalescer,
  forceActionCoalescer,
  changeMapNameDisplayCoalescer,
  changeTilesetCoalescer,
  changeBattleBackCoalescer,
  RICH_COALESCERS,
  coalescerMap,
  RMVA_TEXT_NODE_TYPE,
  RMVA_COMMENT_NODE_TYPE,
  RMVA_SWITCH_NODE_TYPE,
  RMVA_SELF_SWITCH_NODE_TYPE,
  RMVA_WAIT_NODE_TYPE,
  RMVA_GOLD_NODE_TYPE,
  RMVA_TRANSFER_NODE_TYPE,
  RMVA_ITEM_NODE_TYPE,
  RMVA_WEAPON_NODE_TYPE,
  RMVA_ARMOR_NODE_TYPE,
  RMVA_VARIABLE_NODE_TYPE,
  RMVA_LABEL_NODE_TYPE,
  RMVA_JUMP_NODE_TYPE,
  RMVA_SHAKE_NODE_TYPE,
  RMVA_CHANGE_HP_NODE_TYPE,
  RMVA_CHANGE_MP_NODE_TYPE,
  RMVA_RECOVER_ALL_NODE_TYPE,
  RMVA_CHANGE_EXP_NODE_TYPE,
  RMVA_CHANGE_LEVEL_NODE_TYPE,
  RMVA_CHANGE_STATE_NODE_TYPE,
  RMVA_CHANGE_SKILLS_NODE_TYPE,
  RMVA_NAME_INPUT_NODE_TYPE,
  RMVA_SHOW_PICTURE_NODE_TYPE,
  RMVA_ROTATE_PICTURE_NODE_TYPE,
  RMVA_ERASE_PICTURE_NODE_TYPE,
  RMVA_FADEOUT_BGM_NODE_TYPE,
  RMVA_FADEOUT_BGS_NODE_TYPE,
  RMVA_TINT_SCREEN_NODE_TYPE,
  RMVA_FLASH_SCREEN_NODE_TYPE,
  RMVA_TINT_PICTURE_NODE_TYPE,
  RMVA_PLAY_BGM_NODE_TYPE,
  RMVA_PLAY_BGS_NODE_TYPE,
  RMVA_PLAY_ME_NODE_TYPE,
  RMVA_PLAY_SE_NODE_TYPE,
  RMVA_MOVE_ROUTE_NODE_TYPE,
  RMVA_WEATHER_NODE_TYPE,
  RMVA_PARALLAX_NODE_TYPE,
  RMVA_MOVE_PICTURE_NODE_TYPE,
  RMVA_ACTOR_GRAPHIC_NODE_TYPE,
  RMVA_VEHICLE_GRAPHIC_NODE_TYPE,
  RMVA_LOCATION_INFO_NODE_TYPE,
  RMVA_SHOP_NODE_TYPE,
  RMVA_SCRIPT_NODE_TYPE,
  RMVA_CHANGE_ENEMY_HP_NODE_TYPE,
  RMVA_CHANGE_ENEMY_MP_NODE_TYPE,
  RMVA_CHANGE_ENEMY_STATE_NODE_TYPE,
  RMVA_ENEMY_RECOVER_ALL_NODE_TYPE,
  RMVA_ENEMY_APPEAR_NODE_TYPE,
  RMVA_ENEMY_TRANSFORM_NODE_TYPE,
  RMVA_SHOW_BATTLE_ANIMATION_NODE_TYPE,
  RMVA_FORCE_ACTION_NODE_TYPE,
  RMVA_CHANGE_MAP_NAME_DISPLAY_NODE_TYPE,
  RMVA_CHANGE_TILESET_NODE_TYPE,
  RMVA_CHANGE_BATTLE_BACK_NODE_TYPE
} from './eventCoalesce';
import type { CommandTreeNode } from './eventTree';
import type { RmvaEventCommand } from '../eventCommands';

function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
  return { command: { code, indent, parameters }, children: [] };
}

function withChild(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
  return { command: { code, indent, parameters }, children: [leaf(0, indent + 1, [])] };
}

describe('eventCoalesce — textCoalescer (101 + 401×N)', () => {
  const siblings: CommandTreeNode[] = [
    leaf(101, 0, ['Face', 3, 0, 2]),
    leaf(401, 0, ['line one']),
    leaf(401, 0, ['line two']),
    leaf(0, 0, [])
  ];

  it('matches a Show Text run and extracts header + joined lines', () => {
    const match = textCoalescer.match(siblings, 0);
    expect(match).not.toBeNull();
    expect(match?.consumed).toBe(3);
    expect(match?.params.faceName).toBe('Face');
    expect(match?.params.faceIndex).toBe(3);
    expect(match?.params.position).toBe(2);
    expect(match?.params.text).toBe('line one\nline two');
  });

  it('returns null when the head is not 101', () => {
    expect(textCoalescer.match(siblings, 1)).toBeNull();
  });

  it('does not match a 101 that owns a nested block', () => {
    expect(textCoalescer.match([withChild(101, 0, ['', 0, 0, 2])], 0)).toBeNull();
  });

  it('expand(match(run)) === run exactly when not dirty (byte-identity)', () => {
    const match = textCoalescer.match(siblings, 0);
    const expanded = textCoalescer.expand(match?.params ?? {});
    expect(expanded).toEqual(siblings.slice(0, 3).map((node) => node.command));
  });

  it('preserves origin command references when not dirty', () => {
    const match = textCoalescer.match(siblings, 0);
    const expanded = textCoalescer.expand(match?.params ?? {});
    expanded.forEach((command, i) => expect(command).toBe(siblings[i].command));
  });

  it('regenerates a valid 101+401 run when edited (dirty)', () => {
    const match = textCoalescer.match(siblings, 0);
    const params = { ...(match?.params ?? {}), text: 'edited A\nedited B\nedited C', __rmvaDirty: true };
    const expanded = textCoalescer.expand(params);

    expect(expanded.map((c) => c.code)).toEqual([101, 401, 401, 401]);
    expect(expanded.every((c) => c.indent === 0)).toBe(true);
    expect(expanded.slice(1).map((c) => c.parameters[0])).toEqual(['edited A', 'edited B', 'edited C']);
    // Header params preserved from the original face/background/position.
    expect(expanded[0].parameters).toEqual(['Face', 3, 0, 2]);
  });

  it('regenerates a header-only 101 when text is cleared', () => {
    const match = textCoalescer.match(siblings, 0);
    const expanded = textCoalescer.expand({ ...(match?.params ?? {}), text: '', __rmvaDirty: true });
    expect(expanded.map((c) => c.code)).toEqual([101]);
  });

  it('matches a 101 with no following 401 lines', () => {
    const headerOnly: CommandTreeNode[] = [leaf(101, 1, ['', 0, 0, 2]), leaf(0, 1, [])];
    const match = textCoalescer.match(headerOnly, 0);
    expect(match?.consumed).toBe(1);
    expect(match?.params.text).toBe('');
    expect(textCoalescer.expand(match?.params ?? {})).toEqual([headerOnly[0].command]);
  });
});

describe('eventCoalesce — commentCoalescer (108 + 408×N)', () => {
  const siblings: CommandTreeNode[] = [
    leaf(108, 2, ['first comment']),
    leaf(408, 2, ['second line']),
    leaf(0, 2, [])
  ];

  it('matches a comment run and joins lines', () => {
    const match = commentCoalescer.match(siblings, 0);
    expect(match?.consumed).toBe(2);
    expect(match?.params.text).toBe('first comment\nsecond line');
  });

  it('expand(match(run)) === run exactly when not dirty', () => {
    const match = commentCoalescer.match(siblings, 0);
    expect(commentCoalescer.expand(match?.params ?? {})).toEqual([siblings[0].command, siblings[1].command]);
  });

  it('regenerates 108 + 408 lines preserving indent when edited', () => {
    const match = commentCoalescer.match(siblings, 0);
    const expanded = commentCoalescer.expand({ ...(match?.params ?? {}), text: 'a\nb', __rmvaDirty: true });
    expect(expanded.map((c) => c.code)).toEqual([108, 408]);
    expect(expanded.every((c) => c.indent === 2)).toBe(true);
    expect(expanded.map((c) => c.parameters[0])).toEqual(['a', 'b']);
  });

  it('regenerates a single 108 for empty text', () => {
    const expanded = commentCoalescer.expand({ __rmvaIndent: 0, text: '', __rmvaDirty: true });
    expect(expanded.map((c) => c.code)).toEqual([108]);
  });
});

describe('eventCoalesce — registry', () => {
  it('RICH_COALESCERS exposes text + comment', () => {
    expect(RICH_COALESCERS.map((c) => c.nodeType)).toEqual([
      RMVA_TEXT_NODE_TYPE,
      RMVA_COMMENT_NODE_TYPE,
      RMVA_SWITCH_NODE_TYPE,
      RMVA_SELF_SWITCH_NODE_TYPE,
      RMVA_WAIT_NODE_TYPE,
      RMVA_GOLD_NODE_TYPE,
      RMVA_TRANSFER_NODE_TYPE,
      RMVA_ITEM_NODE_TYPE,
      RMVA_WEAPON_NODE_TYPE,
      RMVA_ARMOR_NODE_TYPE,
      RMVA_VARIABLE_NODE_TYPE,
      RMVA_LABEL_NODE_TYPE,
      RMVA_JUMP_NODE_TYPE,
      RMVA_SHAKE_NODE_TYPE,
      RMVA_CHANGE_HP_NODE_TYPE,
      RMVA_CHANGE_MP_NODE_TYPE,
      RMVA_RECOVER_ALL_NODE_TYPE,
      RMVA_CHANGE_EXP_NODE_TYPE,
      RMVA_CHANGE_LEVEL_NODE_TYPE,
      RMVA_CHANGE_STATE_NODE_TYPE,
      RMVA_CHANGE_SKILLS_NODE_TYPE,
      RMVA_NAME_INPUT_NODE_TYPE,
      RMVA_SHOW_PICTURE_NODE_TYPE,
      RMVA_ROTATE_PICTURE_NODE_TYPE,
      RMVA_ERASE_PICTURE_NODE_TYPE,
      RMVA_FADEOUT_BGM_NODE_TYPE,
      RMVA_FADEOUT_BGS_NODE_TYPE,
      RMVA_TINT_SCREEN_NODE_TYPE,
      RMVA_FLASH_SCREEN_NODE_TYPE,
      RMVA_TINT_PICTURE_NODE_TYPE,
      RMVA_PLAY_BGM_NODE_TYPE,
      RMVA_PLAY_BGS_NODE_TYPE,
      RMVA_PLAY_ME_NODE_TYPE,
      RMVA_PLAY_SE_NODE_TYPE,
      RMVA_MOVE_ROUTE_NODE_TYPE,
      RMVA_WEATHER_NODE_TYPE,
      RMVA_PARALLAX_NODE_TYPE,
      RMVA_MOVE_PICTURE_NODE_TYPE,
      RMVA_ACTOR_GRAPHIC_NODE_TYPE,
      RMVA_VEHICLE_GRAPHIC_NODE_TYPE,
      RMVA_LOCATION_INFO_NODE_TYPE,
      'rmva.exitEvent',
      'rmva.breakLoop',
      'rmva.gatherFollowers',
      'rmva.stopSe',
      'rmva.abortBattle',
      'rmva.openMenu',
      'rmva.openSave',
      'rmva.gameOver',
      'rmva.returnToTitle',
      'rmva.saveBgm',
      'rmva.resumeBgm',
      'rmva.transparency',
      'rmva.fadeoutScreen',
      'rmva.fadeinScreen',
      'rmva.scrollMap',
      'rmva.playMovie',
      'rmva.getOnOffVehicle',
      'rmva.eraseEvent',
      'rmva.setVehicleLocation',
      'rmva.setEventLocation',
      'rmva.showAnimation',
      'rmva.showBalloon',
      'rmva.changePartyMember',
      'rmva.changeBattleBgm',
      'rmva.changeVictoryMe',
      'rmva.changeSaveAccess',
      'rmva.changeMenuAccess',
      'rmva.changeEncounter',
      'rmva.changeFormationAccess',
      'rmva.changeWindowColor',
      'rmva.changePlayerFollowers',
      'rmva.inputNumber',
      'rmva.selectItem',
      'rmva.callCommonEvent',
      'rmva.controlTimer',
      'rmva.scrollingText',
      'rmva.changeParameters',
      'rmva.changeEquipment',
      'rmva.changeName',
      'rmva.changeNickname',
      'rmva.changeClass',
       RMVA_SHOP_NODE_TYPE,
       RMVA_SCRIPT_NODE_TYPE,
       RMVA_CHANGE_ENEMY_HP_NODE_TYPE,
       RMVA_CHANGE_ENEMY_MP_NODE_TYPE,
       RMVA_CHANGE_ENEMY_STATE_NODE_TYPE,
       RMVA_ENEMY_RECOVER_ALL_NODE_TYPE,
       RMVA_ENEMY_APPEAR_NODE_TYPE,
       RMVA_ENEMY_TRANSFORM_NODE_TYPE,
       RMVA_SHOW_BATTLE_ANIMATION_NODE_TYPE,
       RMVA_FORCE_ACTION_NODE_TYPE,
       RMVA_CHANGE_MAP_NAME_DISPLAY_NODE_TYPE,
       RMVA_CHANGE_TILESET_NODE_TYPE,
       RMVA_CHANGE_BATTLE_BACK_NODE_TYPE
    ]);
  });

  it('coalescerMap maps node types to coalescers', () => {
    const map = coalescerMap(RICH_COALESCERS);
    expect(map.get(RMVA_TEXT_NODE_TYPE)).toBe(textCoalescer);
    expect(map.get(RMVA_COMMENT_NODE_TYPE)).toBe(commentCoalescer);
    expect(map.get('nope')).toBeUndefined();
  });

  it('dirty expand falls back to retained run when fields are absent', () => {
    // A dirty node with no retained run and no fields still yields a valid command.
    const expanded = textCoalescer.expand({ __rmvaIndent: 0, __rmvaDirty: true });
    expect(expanded[0].code).toBe(101);
  });

  it('non-dirty expand without a retained run regenerates from fields', () => {
    const expanded: RmvaEventCommand[] = textCoalescer.expand({ __rmvaIndent: 1, text: 'hi' });
    expect(expanded.map((c) => c.code)).toEqual([101, 401]);
    expect(expanded[1].parameters[0]).toBe('hi');
  });
});

describe('eventCoalesce — Wave G (battle/map-change)', () => {
  it('coalesces Change Enemy HP (331) and regenerates an edited stat command', () => {
    const command = leaf(331, 2, [-1, 1, 0, 30, true]);
    const match = changeEnemyHpCoalescer.match([command], 0);
    expect(match?.params).toMatchObject({ enemyIndex: -1, operation: 1, operandType: 0, constantValue: 30, allowKnockout: true });
    expect(changeEnemyHpCoalescer.expand(match?.params ?? {})[0]).toBe(command.command);
    expect(changeEnemyHpCoalescer.expand({ ...(match?.params ?? {}), enemyIndex: 2, operation: 0, constantValue: 45, allowKnockout: false, __rmvaDirty: true })).toEqual([{ code: 331, indent: 2, parameters: [2, 0, 0, 45, false] }]);
  });

  it('coalesces Change Enemy MP (332) and regenerates an edited stat command', () => {
    const command = leaf(332, 1, [3, 0, 0, 12]);
    const match = changeEnemyMpCoalescer.match([command], 0);
    expect(match?.params).toMatchObject({ enemyIndex: 3, operation: 0, operandType: 0, constantValue: 12 });
    expect(changeEnemyMpCoalescer.expand(match?.params ?? {})[0]).toBe(command.command);
    expect(changeEnemyMpCoalescer.expand({ ...(match?.params ?? {}), operation: 1, constantValue: 9, __rmvaDirty: true })).toEqual([{ code: 332, indent: 1, parameters: [3, 1, 0, 9] }]);
  });

  it('coalesces Change Enemy State (333) and regenerates an edited state command', () => {
    const command = leaf(333, 3, [-1, 0, 4]);
    const match = changeEnemyStateCoalescer.match([command], 0);
    expect(match?.params).toMatchObject({ enemyIndex: -1, operation: 0, stateId: 4 });
    expect(changeEnemyStateCoalescer.expand(match?.params ?? {})[0]).toBe(command.command);
    expect(changeEnemyStateCoalescer.expand({ ...(match?.params ?? {}), enemyIndex: 1, operation: 1, stateId: 7, __rmvaDirty: true })).toEqual([{ code: 333, indent: 3, parameters: [1, 1, 7] }]);
  });

  it('coalesces Enemy Recover All (334) and regenerates an edited target', () => {
    const command = leaf(334, 0, [-1]);
    const match = enemyRecoverAllCoalescer.match([command], 0);
    expect(match?.params.enemyIndex).toBe(-1);
    expect(enemyRecoverAllCoalescer.expand(match?.params ?? {})[0]).toBe(command.command);
    expect(enemyRecoverAllCoalescer.expand({ ...(match?.params ?? {}), enemyIndex: 2, __rmvaDirty: true })).toEqual([{ code: 334, indent: 0, parameters: [2] }]);
  });

  it('coalesces Enemy Appear (335) and regenerates an edited target', () => {
    const command = leaf(335, 1, [2]);
    const match = enemyAppearCoalescer.match([command], 0);
    expect(match?.params.enemyIndex).toBe(2);
    expect(enemyAppearCoalescer.expand(match?.params ?? {})[0]).toBe(command.command);
    expect(enemyAppearCoalescer.expand({ ...(match?.params ?? {}), enemyIndex: -1, __rmvaDirty: true })).toEqual([{ code: 335, indent: 1, parameters: [-1] }]);
  });

  it('coalesces Enemy Transform (336) and regenerates an edited enemy id', () => {
    const command = leaf(336, 2, [1, 9]);
    const match = enemyTransformCoalescer.match([command], 0);
    expect(match?.params).toMatchObject({ enemyIndex: 1, newEnemyId: 9 });
    expect(enemyTransformCoalescer.expand(match?.params ?? {})[0]).toBe(command.command);
    expect(enemyTransformCoalescer.expand({ ...(match?.params ?? {}), newEnemyId: 11, __rmvaDirty: true })).toEqual([{ code: 336, indent: 2, parameters: [1, 11] }]);
  });

  it('coalesces Show Battle Animation (337) and regenerates an edited animation id', () => {
    const command = leaf(337, 3, [-1, 8]);
    const match = showBattleAnimationCoalescer.match([command], 0);
    expect(match?.params).toMatchObject({ enemyIndex: -1, animationId: 8 });
    expect(showBattleAnimationCoalescer.expand(match?.params ?? {})[0]).toBe(command.command);
    expect(showBattleAnimationCoalescer.expand({ ...(match?.params ?? {}), enemyIndex: 0, animationId: 12, __rmvaDirty: true })).toEqual([{ code: 337, indent: 3, parameters: [0, 12] }]);
  });

  it('coalesces Force Action (339) and regenerates an edited actor action', () => {
    const command = leaf(339, 1, [0, 2, 5, 0]);
    const match = forceActionCoalescer.match([command], 0);
    expect(match?.params).toMatchObject({ battlerType: 0, battlerIndexOrId: 2, skillId: 5, targetIndex: 0 });
    expect(forceActionCoalescer.expand(match?.params ?? {})[0]).toBe(command.command);
    expect(forceActionCoalescer.expand({ ...(match?.params ?? {}), battlerType: 1, battlerIndexOrId: 4, skillId: 9, targetIndex: -2, __rmvaDirty: true })).toEqual([{ code: 339, indent: 1, parameters: [1, 4, 9, -2] }]);
  });

  it('coalesces Change Map Name Display (281) and regenerates an edited flag', () => {
    const command = leaf(281, 0, [0]);
    const match = changeMapNameDisplayCoalescer.match([command], 0);
    expect(match?.params.displayFlag).toBe(0);
    expect(changeMapNameDisplayCoalescer.expand(match?.params ?? {})[0]).toBe(command.command);
    expect(changeMapNameDisplayCoalescer.expand({ ...(match?.params ?? {}), displayFlag: 1, __rmvaDirty: true })).toEqual([{ code: 281, indent: 0, parameters: [1] }]);
  });

  it('coalesces Change Tileset (282) and regenerates an edited tileset id', () => {
    const command = leaf(282, 2, [3]);
    const match = changeTilesetCoalescer.match([command], 0);
    expect(match?.params.tilesetId).toBe(3);
    expect(changeTilesetCoalescer.expand(match?.params ?? {})[0]).toBe(command.command);
    expect(changeTilesetCoalescer.expand({ ...(match?.params ?? {}), tilesetId: 8, __rmvaDirty: true })).toEqual([{ code: 282, indent: 2, parameters: [8] }]);
  });

  it('coalesces Change Battle Back (283) and regenerates edited filenames', () => {
    const command = leaf(283, 1, ['Floor', 'Wall']);
    const match = changeBattleBackCoalescer.match([command], 0);
    expect(match?.params).toMatchObject({ battleback1Name: 'Floor', battleback2Name: 'Wall' });
    expect(changeBattleBackCoalescer.expand(match?.params ?? {})[0]).toBe(command.command);
    expect(changeBattleBackCoalescer.expand({ ...(match?.params ?? {}), battleback1Name: 'Grassland', battleback2Name: 'Forest', __rmvaDirty: true })).toEqual([{ code: 283, indent: 1, parameters: ['Grassland', 'Forest'] }]);
  });
});

describe('eventCoalesce — switchCoalescer (121 Control Switches)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('matches a single 121 and extracts start/end/value', () => {
    const match = switchCoalescer.match([leaf(121, 0, [3, 5, 0])], 0);
    expect(match?.consumed).toBe(1);
    expect(match?.params.startId).toBe(3);
    expect(match?.params.endId).toBe(5);
    expect(match?.params.value).toBe(0);
  });

  it('returns null for a non-121 or a 121 that owns children', () => {
    expect(switchCoalescer.match([leaf(122, 0, [])], 0)).toBeNull();
    expect(switchCoalescer.match([{ command: { code: 121, indent: 0, parameters: [] }, children: [leaf(0, 1, [])] }], 0)).toBeNull();
  });

  it('expand(match(run)) === run exactly when not dirty (byte-identity)', () => {
    const siblings = [leaf(121, 2, [1, 1, 0])];
    const match = switchCoalescer.match(siblings, 0);
    const expanded = switchCoalescer.expand(match?.params ?? {});
    expect(expanded).toEqual([siblings[0].command]);
    expect(expanded[0]).toBe(siblings[0].command); // reference preserved
  });

  it('regenerates a valid 121 with the edited value (ON->OFF), preserving indent', () => {
    const match = switchCoalescer.match([leaf(121, 3, [7, 7, 0])], 0);
    const expanded = switchCoalescer.expand({ ...(match?.params ?? {}), value: 1, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 121, indent: 3, parameters: [7, 7, 1] }]);
  });

  it('regenerates an edited switch range', () => {
    const match = switchCoalescer.match([leaf(121, 0, [1, 1, 0])], 0);
    const expanded = switchCoalescer.expand({ ...(match?.params ?? {}), startId: 4, endId: 8, __rmvaDirty: true });
    expect(expanded[0].parameters).toEqual([4, 8, 0]);
  });
});

describe('eventCoalesce — Phase 2 database-picker node identity guards', () => {
  it('preserves origin command references for every migrated node when unedited', () => {
    const cases = [
      [switchCoalescer, 121, [1, 1, 0]],
      [variableCoalescer, 122, [1, 1, 0, 0, 0]],
      [inputNumberCoalescer, 103, [1, 2]],
      [selectItemCoalescer, 104, [1, 0]],
      [locationInfoCoalescer, 285, [1, 0, 0, 0, 0]],
      [changePartyMemberCoalescer, 129, [1, 0, false]],
      [changeNameCoalescer, 320, [1, 'Ralph']],
      [changeClassCoalescer, 321, [1, 1]],
      [changeNicknameCoalescer, 324, [1, 'Hero']],
      [changeEquipmentCoalescer, 319, [1, 0, 1]],
      [actorGraphicCoalescer, 322, [1, 'Actor1', 0, 'Actor1', 0]],
      [itemCoalescer, 126, [1, 0, 0, 1]],
      [changeSkillsCoalescer, 318, [0, 1, 0, 1]],
      [forceActionCoalescer, 339, [0, 0, 1, 0]],
      [callCommonEventCoalescer, 117, [1]]
    ] as const;

    for (const [coalescer, code, parameters] of cases) {
      const node = leaf(code, 0, [...parameters]);
      const expanded = coalescer.expand(coalescer.match([node], 0)?.params ?? {});
      expect(expanded[0]).toBe(node.command);
    }
  });
});

describe('eventCoalesce — selfSwitchCoalescer (123 Control Self Switch)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('matches a single 123 and extracts char/value', () => {
    const match = selfSwitchCoalescer.match([leaf(123, 0, ['B', 0])], 0);
    expect(match?.consumed).toBe(1);
    expect(match?.params.ch).toBe('B');
    expect(match?.params.value).toBe(0);
  });

  it('defaults an unknown self-switch char to A', () => {
    const match = selfSwitchCoalescer.match([leaf(123, 0, ['Z', 1])], 0);
    expect(match?.params.ch).toBe('A');
  });

  it('expand(match(run)) === run exactly when not dirty', () => {
    const siblings = [leaf(123, 1, ['C', 1])];
    const match = selfSwitchCoalescer.match(siblings, 0);
    expect(selfSwitchCoalescer.expand(match?.params ?? {})).toEqual([siblings[0].command]);
  });

  it('regenerates a valid 123 with the edited char + value', () => {
    const match = selfSwitchCoalescer.match([leaf(123, 2, ['A', 0])], 0);
    const expanded = selfSwitchCoalescer.expand({ ...(match?.params ?? {}), ch: 'D', value: 1, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 123, indent: 2, parameters: ['D', 1] }]);
  });
});

describe('eventCoalesce — waitCoalescer (230 Wait)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('matches a single 230 and extracts frames', () => {
    const match = waitCoalescer.match([leaf(230, 0, [45])], 0);
    expect(match?.consumed).toBe(1);
    expect(match?.params.frames).toBe(45);
  });

  it('expand(match(run)) === run exactly when not dirty', () => {
    const siblings = [leaf(230, 1, [60])];
    const match = waitCoalescer.match(siblings, 0);
    expect(waitCoalescer.expand(match?.params ?? {})).toEqual([siblings[0].command]);
  });

  it('regenerates a 230 with edited frames (clamped to a non-negative integer)', () => {
    const match = waitCoalescer.match([leaf(230, 2, [60])], 0);
    expect(waitCoalescer.expand({ ...(match?.params ?? {}), frames: 12, __rmvaDirty: true })).toEqual([
      { code: 230, indent: 2, parameters: [12] }
    ]);
    expect(waitCoalescer.expand({ ...(match?.params ?? {}), frames: -5, __rmvaDirty: true })).toEqual([
      { code: 230, indent: 2, parameters: [0] }
    ]);
  });
});

describe('eventCoalesce — goldCoalescer (125 Change Gold)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('matches a single 125 and extracts operation/operandType/operand', () => {
    const match = goldCoalescer.match([leaf(125, 0, [0, 0, 1000])], 0);
    expect(match?.params.operation).toBe(0);
    expect(match?.params.operandType).toBe(0);
    expect(match?.params.operand).toBe(1000);
  });

  it('expand(match(run)) === run exactly when not dirty', () => {
    const siblings = [leaf(125, 0, [1, 0, 500])];
    const match = goldCoalescer.match(siblings, 0);
    expect(goldCoalescer.expand(match?.params ?? {})).toEqual([siblings[0].command]);
  });

  it('regenerates a 125 with the edited amount + operation (increase->decrease)', () => {
    const match = goldCoalescer.match([leaf(125, 1, [0, 0, 100])], 0);
    const expanded = goldCoalescer.expand({ ...(match?.params ?? {}), operation: 1, operand: 250, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 125, indent: 1, parameters: [1, 0, 250] }]);
  });
});

describe('eventCoalesce — transferCoalescer (201 Transfer Player)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('matches a single 201 and extracts designation/map/x/y/dir/fade', () => {
    const match = transferCoalescer.match([leaf(201, 0, [0, 3, 10, 12, 2, 0])], 0);
    expect(match?.params.designation).toBe(0);
    expect(match?.params.mapId).toBe(3);
    expect(match?.params.x).toBe(10);
    expect(match?.params.y).toBe(12);
    expect(match?.params.direction).toBe(2);
    expect(match?.params.fade).toBe(0);
  });

  it('expand(match(run)) === run exactly when not dirty', () => {
    const siblings = [leaf(201, 2, [0, 5, 4, 8, 8, 1])];
    const match = transferCoalescer.match(siblings, 0);
    expect(transferCoalescer.expand(match?.params ?? {})).toEqual([siblings[0].command]);
  });

  it('regenerates a 201 with edited destination coordinates', () => {
    const match = transferCoalescer.match([leaf(201, 0, [0, 1, 0, 0, 0, 0])], 0);
    const expanded = transferCoalescer.expand({
      ...(match?.params ?? {}),
      mapId: 7,
      x: 15,
      y: 20,
      __rmvaDirty: true
    });
    expect(expanded).toEqual([{ code: 201, indent: 0, parameters: [0, 7, 15, 20, 0, 0] }]);
  });
});

describe('eventCoalesce — gain-item family (126 items / 127 weapons / 128 armors)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('itemCoalescer (126) matches and extracts id/operation/operandType/operand (no equip flag)', () => {
    const match = itemCoalescer.match([leaf(126, 0, [4, 0, 0, 3])], 0);
    expect(match?.params.dataId).toBe(4);
    expect(match?.params.operation).toBe(0);
    expect(match?.params.operandType).toBe(0);
    expect(match?.params.operand).toBe(3);
    expect(match?.params.includeEquip).toBeUndefined();
  });

  it('weaponCoalescer (127) and armorCoalescer (128) carry the includeEquip flag', () => {
    const w = weaponCoalescer.match([leaf(127, 0, [2, 0, 0, 1, true])], 0);
    expect(w?.params.dataId).toBe(2);
    expect(w?.params.includeEquip).toBe(true);
    const a = armorCoalescer.match([leaf(128, 0, [5, 1, 0, 1, false])], 0);
    expect(a?.params.includeEquip).toBe(false);
  });

  it('expand(match(run)) === run exactly when not dirty (all three)', () => {
    const item = [leaf(126, 1, [4, 0, 0, 3])];
    expect(itemCoalescer.expand(itemCoalescer.match(item, 0)?.params ?? {})).toEqual([item[0].command]);
    const weapon = [leaf(127, 2, [2, 0, 0, 1, true])];
    expect(weaponCoalescer.expand(weaponCoalescer.match(weapon, 0)?.params ?? {})).toEqual([weapon[0].command]);
    const armor = [leaf(128, 0, [5, 1, 0, 1, false])];
    expect(armorCoalescer.expand(armorCoalescer.match(armor, 0)?.params ?? {})).toEqual([armor[0].command]);
  });

  it('regenerates a 126 with edited item id + amount (4 params, no equip)', () => {
    const match = itemCoalescer.match([leaf(126, 0, [1, 0, 0, 1])], 0);
    const expanded = itemCoalescer.expand({ ...(match?.params ?? {}), dataId: 7, operand: 5, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 126, indent: 0, parameters: [7, 0, 0, 5] }]);
  });

  it('regenerates a 127 preserving the includeEquip flag (5 params)', () => {
    const match = weaponCoalescer.match([leaf(127, 1, [2, 0, 0, 1, true])], 0);
    const expanded = weaponCoalescer.expand({ ...(match?.params ?? {}), operation: 1, operand: 2, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 127, indent: 1, parameters: [2, 1, 0, 2, true] }]);
  });

  it('returns null for the wrong code', () => {
    expect(itemCoalescer.match([leaf(127, 0, [])], 0)).toBeNull();
    expect(weaponCoalescer.match([leaf(126, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — variableCoalescer (122 Control Variables, multi-operand)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('matches a constant-operand 122 and extracts range/operation/constant value', () => {
    // [start, end, op, operandKind=0 constant, value]
    const match = variableCoalescer.match([leaf(122, 0, [3, 5, 1, 0, 100])], 0);
    expect(match?.params.startId).toBe(3);
    expect(match?.params.endId).toBe(5);
    expect(match?.params.operationType).toBe(1);
    expect(match?.params.operandKind).toBe(0);
    expect(match?.params.constantValue).toBe(100);
  });

  it('preserves the operand tail for every operand kind (byte-identity)', () => {
    const cases: unknown[][] = [
      [1, 1, 0, 0, 42], // constant
      [1, 1, 0, 1, 7], // variable (varId 7)
      [1, 1, 0, 2, 1, 6], // random (min 1, max 6) — 2-arg tail
      [1, 1, 0, 3, 1, 2, 0], // game data — 3-arg tail
      [2, 2, 0, 4, '$game_party.gold'] // script — string tail
    ];
    for (const params of cases) {
      const siblings = [leaf(122, 0, params)];
      const match = variableCoalescer.match(siblings, 0);
      // Not dirty -> exact origin command returned by reference.
      expect(variableCoalescer.expand(match?.params ?? {})).toEqual([siblings[0].command]);
    }
  });

  it('regenerates a constant-operand 122 with edited range/operation/value', () => {
    const match = variableCoalescer.match([leaf(122, 1, [1, 1, 0, 0, 5])], 0);
    const expanded = variableCoalescer.expand({
      ...(match?.params ?? {}),
      startId: 2,
      endId: 4,
      operationType: 2,
      constantValue: 50,
      __rmvaDirty: true
    });
    expect(expanded).toEqual([{ code: 122, indent: 1, parameters: [2, 4, 2, 0, 50] }]);
  });

  it('editing range/operation on a NON-constant operand replays the operand tail verbatim', () => {
    // random operand [min 1, max 6]; edit only the operation, keep operand intact.
    const match = variableCoalescer.match([leaf(122, 0, [1, 1, 0, 2, 1, 6])], 0);
    const expanded = variableCoalescer.expand({
      ...(match?.params ?? {}),
      operationType: 1,
      __rmvaDirty: true
    });
    expect(expanded).toEqual([{ code: 122, indent: 0, parameters: [1, 1, 1, 2, 1, 6] }]);
  });

  it('clamps the operation type into 0..5', () => {
    const match = variableCoalescer.match([leaf(122, 0, [1, 1, 0, 0, 1])], 0);
    const expanded = variableCoalescer.expand({ ...(match?.params ?? {}), operationType: 99, __rmvaDirty: true });
    expect(expanded[0].parameters[2]).toBe(5);
  });

  it('returns null for the wrong code', () => {
    expect(variableCoalescer.match([leaf(121, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — label/jump (118/119) + shake (225)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('labelCoalescer (118) and jumpCoalescer (119) extract the label name', () => {
    expect(labelCoalescer.match([leaf(118, 0, ['start'])], 0)?.params.name).toBe('start');
    expect(jumpCoalescer.match([leaf(119, 0, ['start'])], 0)?.params.name).toBe('start');
  });

  it('label/jump match only their own code', () => {
    expect(labelCoalescer.match([leaf(119, 0, ['x'])], 0)).toBeNull();
    expect(jumpCoalescer.match([leaf(118, 0, ['x'])], 0)).toBeNull();
  });

  it('label/jump expand byte-identical when not dirty', () => {
    const label = [leaf(118, 1, ['loop_top'])];
    expect(labelCoalescer.expand(labelCoalescer.match(label, 0)?.params ?? {})).toEqual([label[0].command]);
    const jump = [leaf(119, 2, ['loop_top'])];
    expect(jumpCoalescer.expand(jumpCoalescer.match(jump, 0)?.params ?? {})).toEqual([jump[0].command]);
  });

  it('label/jump regenerate with an edited name', () => {
    const match = labelCoalescer.match([leaf(118, 0, ['old'])], 0);
    expect(labelCoalescer.expand({ ...(match?.params ?? {}), name: 'renamed', __rmvaDirty: true })).toEqual([
      { code: 118, indent: 0, parameters: ['renamed'] }
    ]);
    const jmatch = jumpCoalescer.match([leaf(119, 0, ['old'])], 0);
    expect(jumpCoalescer.expand({ ...(jmatch?.params ?? {}), name: 'renamed', __rmvaDirty: true })).toEqual([
      { code: 119, indent: 0, parameters: ['renamed'] }
    ]);
  });

  it('shakeCoalescer (225) extracts power/speed/duration', () => {
    const match = shakeCoalescer.match([leaf(225, 0, [5, 6, 60])], 0);
    expect(match?.params.power).toBe(5);
    expect(match?.params.speed).toBe(6);
    expect(match?.params.duration).toBe(60);
  });

  it('shake expand byte-identical when not dirty', () => {
    const siblings = [leaf(225, 1, [3, 4, 30])];
    expect(shakeCoalescer.expand(shakeCoalescer.match(siblings, 0)?.params ?? {})).toEqual([siblings[0].command]);
  });

  it('shake regenerates with edited params, clamping power/speed to 0..9', () => {
    const match = shakeCoalescer.match([leaf(225, 0, [5, 5, 60])], 0);
    const expanded = shakeCoalescer.expand({ ...(match?.params ?? {}), power: 99, speed: 7, duration: 120, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 225, indent: 0, parameters: [9, 7, 120] }]);
  });
});

describe('eventCoalesce — actor stat family (311 HP / 312 MP / 314 Recover All)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('changeHpCoalescer (311) extracts actor target + operation + constant + knockout flag', () => {
    // [desig, actorId, op, operandType=0 const, value, allowKO]
    const match = changeHpCoalescer.match([leaf(311, 0, [0, 1, 0, 0, 50, true])], 0);
    expect(match?.params.actorDesignation).toBe(0);
    expect(match?.params.actorId).toBe(1);
    expect(match?.params.operation).toBe(0);
    expect(match?.params.constantValue).toBe(50);
    expect(match?.params.allowKnockout).toBe(true);
  });

  it('changeMpCoalescer (312) has no knockout flag (5 params)', () => {
    const match = changeMpCoalescer.match([leaf(312, 0, [0, 1, 1, 0, 20])], 0);
    expect(match?.params.constantValue).toBe(20);
    expect(match?.params.allowKnockout).toBeUndefined();
  });

  it('HP/MP/recover expand byte-identical when not dirty (all operand kinds)', () => {
    const hpConst = [leaf(311, 1, [0, 1, 0, 0, 50, false])];
    expect(changeHpCoalescer.expand(changeHpCoalescer.match(hpConst, 0)?.params ?? {})).toEqual([hpConst[0].command]);
    const hpVar = [leaf(311, 0, [1, 3, 1, 1, 7, true])]; // variable actor + variable operand
    expect(changeHpCoalescer.expand(changeHpCoalescer.match(hpVar, 0)?.params ?? {})).toEqual([hpVar[0].command]);
    const mp = [leaf(312, 0, [0, 2, 0, 0, 15])];
    expect(changeMpCoalescer.expand(changeMpCoalescer.match(mp, 0)?.params ?? {})).toEqual([mp[0].command]);
    const recover = [leaf(314, 2, [0, 0])];
    expect(recoverAllCoalescer.expand(recoverAllCoalescer.match(recover, 0)?.params ?? {})).toEqual([recover[0].command]);
  });

  it('regenerates a 311 with edited constant value + operation, preserving knockout', () => {
    const match = changeHpCoalescer.match([leaf(311, 0, [0, 1, 0, 0, 50, true])], 0);
    const expanded = changeHpCoalescer.expand({ ...(match?.params ?? {}), operation: 1, constantValue: 100, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 311, indent: 0, parameters: [0, 1, 1, 0, 100, true] }]);
  });

  it('editing a VARIABLE-operand 311 replays the preserved operand (never corrupts it)', () => {
    // operandType 1 => operand is a variable id (7); editing operation must keep it.
    const match = changeHpCoalescer.match([leaf(311, 0, [0, 1, 0, 1, 7, false])], 0);
    const expanded = changeHpCoalescer.expand({ ...(match?.params ?? {}), operation: 1, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 311, indent: 0, parameters: [0, 1, 1, 1, 7, false] }]);
  });

  it('regenerates a 314 with an edited actor target', () => {
    const match = recoverAllCoalescer.match([leaf(314, 0, [0, 0])], 0);
    const expanded = recoverAllCoalescer.expand({ ...(match?.params ?? {}), actorId: 3, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 314, indent: 0, parameters: [0, 3] }]);
  });

  it('each matches only its own code', () => {
    expect(changeHpCoalescer.match([leaf(312, 0, [])], 0)).toBeNull();
    expect(changeMpCoalescer.match([leaf(311, 0, [])], 0)).toBeNull();
    expect(recoverAllCoalescer.match([leaf(311, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — EXP/Level (315/316, showLevelUp flag)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('changeExpCoalescer (315) extracts actor target + constant + showLevelUp', () => {
    const match = changeExpCoalescer.match([leaf(315, 0, [0, 1, 0, 0, 500, true])], 0);
    expect(match?.params.actorId).toBe(1);
    expect(match?.params.constantValue).toBe(500);
    expect(match?.params.showLevelUp).toBe(true);
  });

  it('changeLevelCoalescer (316) has the same shape', () => {
    const match = changeLevelCoalescer.match([leaf(316, 0, [0, 2, 1, 0, 3, false])], 0);
    expect(match?.params.actorId).toBe(2);
    expect(match?.params.operation).toBe(1);
    expect(match?.params.showLevelUp).toBe(false);
  });

  it('EXP/Level expand byte-identical when not dirty (incl variable operand)', () => {
    const exp = [leaf(315, 1, [0, 1, 0, 0, 500, true])];
    expect(changeExpCoalescer.expand(changeExpCoalescer.match(exp, 0)?.params ?? {})).toEqual([exp[0].command]);
    const lvlVar = [leaf(316, 0, [1, 3, 0, 1, 7, false])]; // variable actor + variable operand
    expect(changeLevelCoalescer.expand(changeLevelCoalescer.match(lvlVar, 0)?.params ?? {})).toEqual([lvlVar[0].command]);
  });

  it('regenerates a 315 with edited amount preserving showLevelUp', () => {
    const match = changeExpCoalescer.match([leaf(315, 0, [0, 1, 0, 0, 500, true])], 0);
    const expanded = changeExpCoalescer.expand({ ...(match?.params ?? {}), operation: 1, constantValue: 1000, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 315, indent: 0, parameters: [0, 1, 1, 0, 1000, true] }]);
  });

  it('editing a VARIABLE-operand 316 replays the preserved operand', () => {
    const match = changeLevelCoalescer.match([leaf(316, 0, [0, 1, 0, 1, 7, false])], 0);
    const expanded = changeLevelCoalescer.expand({ ...(match?.params ?? {}), operation: 1, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 316, indent: 0, parameters: [0, 1, 1, 1, 7, false] }]);
  });

  it('each matches only its own code', () => {
    expect(changeExpCoalescer.match([leaf(316, 0, [])], 0)).toBeNull();
    expect(changeLevelCoalescer.match([leaf(315, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — add/remove family (313 Change State / 318 Change Skills)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('changeStateCoalescer (313) extracts actor target + operation + stateId', () => {
    const match = changeStateCoalescer.match([leaf(313, 0, [0, 1, 0, 5])], 0);
    expect(match?.params.actorId).toBe(1);
    expect(match?.params.operation).toBe(0);
    expect(match?.params.dataId).toBe(5);
  });

  it('changeSkillsCoalescer (318) has the same shape with skillId', () => {
    const match = changeSkillsCoalescer.match([leaf(318, 0, [0, 2, 1, 12])], 0);
    expect(match?.params.actorId).toBe(2);
    expect(match?.params.operation).toBe(1);
    expect(match?.params.dataId).toBe(12);
  });

  it('expand byte-identical when not dirty (incl variable actor designation)', () => {
    const st = [leaf(313, 1, [0, 1, 0, 5])];
    expect(changeStateCoalescer.expand(changeStateCoalescer.match(st, 0)?.params ?? {})).toEqual([st[0].command]);
    const skVar = [leaf(318, 0, [1, 3, 0, 8])]; // variable actor designation
    expect(changeSkillsCoalescer.expand(changeSkillsCoalescer.match(skVar, 0)?.params ?? {})).toEqual([skVar[0].command]);
  });

  it('regenerates a 313 with edited operation + stateId', () => {
    const match = changeStateCoalescer.match([leaf(313, 0, [0, 1, 0, 5])], 0);
    const expanded = changeStateCoalescer.expand({ ...(match?.params ?? {}), operation: 1, dataId: 9, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 313, indent: 0, parameters: [0, 1, 1, 9] }]);
  });

  it('each matches only its own code', () => {
    expect(changeStateCoalescer.match([leaf(318, 0, [])], 0)).toBeNull();
    expect(changeSkillsCoalescer.match([leaf(313, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — nameInputCoalescer (303 Name Input Processing)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('extracts actorId + maxChars', () => {
    const match = nameInputCoalescer.match([leaf(303, 0, [3, 10])], 0);
    expect(match?.params.actorId).toBe(3);
    expect(match?.params.maxChars).toBe(10);
  });

  it('expand byte-identical when not dirty', () => {
    const run = [leaf(303, 2, [3, 10])];
    expect(nameInputCoalescer.expand(nameInputCoalescer.match(run, 0)?.params ?? {})).toEqual([run[0].command]);
  });

  it('regenerates with edited fields and clamps maxChars to 1-16', () => {
    const match = nameInputCoalescer.match([leaf(303, 0, [3, 10])], 0);
    const expanded = nameInputCoalescer.expand({ ...(match?.params ?? {}), actorId: 4, maxChars: 99, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 303, indent: 0, parameters: [4, 16] }]);
  });

  it('matches only code 303', () => {
    expect(nameInputCoalescer.match([leaf(313, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — picture family (231 Show / 233 Rotate / 235 Erase)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('showPictureCoalescer (231) extracts all ten fields', () => {
    const match = showPictureCoalescer.match([leaf(231, 0, [1, 'Title', 0, 0, 100, 200, 100, 100, 255, 0])], 0);
    expect(match?.params.pictureId).toBe(1);
    expect(match?.params.name).toBe('Title');
    expect(match?.params.x).toBe(100);
    expect(match?.params.y).toBe(200);
    expect(match?.params.opacity).toBe(255);
  });

  it('231 expand byte-identical when not dirty (incl variable position)', () => {
    const direct = [leaf(231, 0, [1, 'Title', 0, 0, 100, 200, 100, 100, 255, 0])];
    expect(showPictureCoalescer.expand(showPictureCoalescer.match(direct, 0)?.params ?? {})).toEqual([direct[0].command]);
    const varPos = [leaf(231, 1, [2, 'Bg', 1, 1, 7, 8, 100, 100, 255, 1])]; // variable position: x/y = var ids
    expect(showPictureCoalescer.expand(showPictureCoalescer.match(varPos, 0)?.params ?? {})).toEqual([varPos[0].command]);
  });

  it('231 regenerates with edited position + opacity (clamped)', () => {
    const match = showPictureCoalescer.match([leaf(231, 0, [1, 'Title', 0, 0, 100, 200, 100, 100, 255, 0])], 0);
    const expanded = showPictureCoalescer.expand({ ...(match?.params ?? {}), x: 50, y: 60, opacity: 999, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 231, indent: 0, parameters: [1, 'Title', 0, 0, 50, 60, 100, 100, 255, 0] }]);
  });

  it('rotatePictureCoalescer (233) round-trips [id, speed] and regenerates', () => {
    const run = [leaf(233, 0, [1, 5])];
    expect(rotatePictureCoalescer.expand(rotatePictureCoalescer.match(run, 0)?.params ?? {})).toEqual([run[0].command]);
    const match = rotatePictureCoalescer.match(run, 0);
    const expanded = rotatePictureCoalescer.expand({ ...(match?.params ?? {}), speed: -3, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 233, indent: 0, parameters: [1, -3] }]);
  });

  it('erasePictureCoalescer (235) round-trips [id] and regenerates', () => {
    const run = [leaf(235, 0, [2])];
    expect(erasePictureCoalescer.expand(erasePictureCoalescer.match(run, 0)?.params ?? {})).toEqual([run[0].command]);
    const match = erasePictureCoalescer.match(run, 0);
    const expanded = erasePictureCoalescer.expand({ ...(match?.params ?? {}), pictureId: 4, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 235, indent: 0, parameters: [4] }]);
  });

  it('each matches only its own code', () => {
    expect(showPictureCoalescer.match([leaf(233, 0, [])], 0)).toBeNull();
    expect(rotatePictureCoalescer.match([leaf(231, 0, [])], 0)).toBeNull();
    expect(erasePictureCoalescer.match([leaf(233, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — audio fade family (242 BGM / 246 BGS)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('fadeoutBgmCoalescer (242) extracts seconds and round-trips', () => {
    const run = [leaf(242, 0, [10])];
    expect(fadeoutBgmCoalescer.match(run, 0)?.params.seconds).toBe(10);
    expect(fadeoutBgmCoalescer.expand(fadeoutBgmCoalescer.match(run, 0)?.params ?? {})).toEqual([run[0].command]);
  });

  it('fadeoutBgsCoalescer (246) regenerates with edited seconds (non-negative)', () => {
    const match = fadeoutBgsCoalescer.match([leaf(246, 0, [5])], 0);
    const expanded = fadeoutBgsCoalescer.expand({ ...(match?.params ?? {}), seconds: -2, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 246, indent: 0, parameters: [0] }]);
  });

  it('each matches only its own code', () => {
    expect(fadeoutBgmCoalescer.match([leaf(246, 0, [])], 0)).toBeNull();
    expect(fadeoutBgsCoalescer.match([leaf(242, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — screen/picture color family (223 Tint / 224 Flash / 234 Picture Tint)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }
  // A Ruby Tone/Color object graph — must be preserved VERBATIM (never rebuilt).
  const tone = { __class: 'Tone', __id: 42, ivars: { '@red': -68, '@green': -68, '@blue': 0, '@gray': 68 } };
  const color = { __class: 'Color', __id: 43, ivars: { '@red': 255, '@green': 255, '@blue': 255, '@alpha': 255 } };

  it('tintScreenCoalescer (223) preserves the Tone object + edits duration/wait', () => {
    const match = tintScreenCoalescer.match([leaf(223, 0, [tone, 60, true])], 0);
    expect(match?.params.__rmvaColorObject).toBe(tone);
    expect(match?.params.duration).toBe(60);
    expect(match?.params.wait).toBe(true);
  });

  it('223 expand byte-identical when not dirty (object preserved by reference)', () => {
    const run = [leaf(223, 1, [tone, 60, true])];
    const out = tintScreenCoalescer.expand(tintScreenCoalescer.match(run, 0)?.params ?? {});
    expect(out).toEqual([run[0].command]);
    expect(out[0].parameters[0]).toBe(tone);
  });

  it('223 regenerates with edited duration/wait, replaying the SAME Tone object', () => {
    const match = tintScreenCoalescer.match([leaf(223, 0, [tone, 60, true])], 0);
    const out = tintScreenCoalescer.expand({ ...(match?.params ?? {}), duration: 120, wait: false, __rmvaDirty: true });
    expect(out).toEqual([{ code: 223, indent: 0, parameters: [tone, 120, false] }]);
    expect(out[0].parameters[0]).toBe(tone); // never reconstructed
  });

  it('flashScreenCoalescer (224) preserves the Color object', () => {
    const run = [leaf(224, 0, [color, 30, false])];
    const out = flashScreenCoalescer.expand(flashScreenCoalescer.match(run, 0)?.params ?? {});
    expect(out).toEqual([run[0].command]);
    expect(out[0].parameters[0]).toBe(color);
  });

  it('tintPictureCoalescer (234) preserves Tone at params[1] + edits pictureId/duration/wait', () => {
    const match = tintPictureCoalescer.match([leaf(234, 0, [3, tone, 60, true])], 0);
    expect(match?.params.pictureId).toBe(3);
    expect(match?.params.__rmvaColorObject).toBe(tone);
    const out = tintPictureCoalescer.expand({ ...(match?.params ?? {}), pictureId: 5, duration: 90, __rmvaDirty: true });
    expect(out).toEqual([{ code: 234, indent: 0, parameters: [5, tone, 90, true] }]);
    expect(out[0].parameters[1]).toBe(tone);
  });

  it('each matches only its own code', () => {
    expect(tintScreenCoalescer.match([leaf(224, 0, [])], 0)).toBeNull();
    expect(flashScreenCoalescer.match([leaf(223, 0, [])], 0)).toBeNull();
    expect(tintPictureCoalescer.match([leaf(223, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — audio play family (241 BGM / 245 BGS / 249 ME / 250 SE)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }
  // A Ruby RPG::AudioFile object graph.
  function audio(name: string, volume: number, pitch: number): unknown {
    return { __class: 'RPG::AudioFile', __id: 77, ivars: { '@name': name, '@volume': volume, '@pitch': pitch } };
  }

  it('playBgmCoalescer (241) extracts name/volume/pitch + preserves the object', () => {
    const obj = audio('Theme', 90, 100);
    const match = playBgmCoalescer.match([leaf(241, 0, [obj])], 0);
    expect(match?.params.name).toBe('Theme');
    expect(match?.params.volume).toBe(90);
    expect(match?.params.pitch).toBe(100);
    expect(match?.params.__rmvaAudioObject).toBe(obj);
  });

  it('241 expand byte-identical when not dirty', () => {
    const run = [leaf(241, 1, [audio('Theme', 90, 100)])];
    expect(playBgmCoalescer.expand(playBgmCoalescer.match(run, 0)?.params ?? {})).toEqual([run[0].command]);
  });

  it('241 regenerates overwriting only the three ivars, keeping class/id', () => {
    const match = playBgmCoalescer.match([leaf(241, 0, [audio('Theme', 90, 100)])], 0);
    const out = playBgmCoalescer.expand({ ...(match?.params ?? {}), name: 'Battle', volume: 80, __rmvaDirty: true });
    expect(out).toEqual([{
      code: 241,
      indent: 0,
      parameters: [{ __class: 'RPG::AudioFile', __id: 77, ivars: { '@name': 'Battle', '@volume': 80, '@pitch': 100 } }]
    }]);
  });

  it('245/249/250 share the same shape', () => {
    expect(playBgsCoalescer.match([leaf(245, 0, [audio('Rain', 50, 100)])], 0)?.params.name).toBe('Rain');
    expect(playMeCoalescer.match([leaf(249, 0, [audio('Victory', 100, 100)])], 0)?.params.name).toBe('Victory');
    expect(playSeCoalescer.match([leaf(250, 0, [audio('Cursor', 80, 100)])], 0)?.params.name).toBe('Cursor');
  });

  it('each matches only its own code', () => {
    expect(playBgmCoalescer.match([leaf(245, 0, [])], 0)).toBeNull();
    expect(playBgsCoalescer.match([leaf(241, 0, [])], 0)).toBeNull();
    expect(playMeCoalescer.match([leaf(250, 0, [])], 0)).toBeNull();
    expect(playSeCoalescer.match([leaf(249, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — moveRouteCoalescer (205 + 505xN, nested sub-language)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }
  // A Ruby RPG::MoveRoute object with a @list (the move-command sub-language).
  function moveRoute(repeat: boolean, skippable: boolean, wait: boolean): unknown {
    return {
      __class: 'RPG::MoveRoute',
      __id: 88,
      ivars: {
        '@repeat': repeat,
        '@skippable': skippable,
        '@wait': wait,
        '@list': { __class: 'Array', __id: 89, items: [
          { __class: 'RPG::MoveCommand', __id: 90, ivars: { '@code': 1, '@parameters': { __class: 'Array', items: [] } } },
          { __class: 'RPG::MoveCommand', __id: 91, ivars: { '@code': 0, '@parameters': { __class: 'Array', items: [] } } }
        ] }
      }
    };
  }

  it('absorbs 205 + trailing 505 rows into one node, preserving object + flags + charId', () => {
    const route = moveRoute(false, true, true);
    const siblings = [
      leaf(205, 0, [3, route]),
      leaf(505, 0, [{ __class: 'RPG::MoveCommand', __id: 90, ivars: { '@code': 1, '@parameters': { __class: 'Array', items: [] } } }]),
      leaf(505, 0, [{ __class: 'RPG::MoveCommand', __id: 91, ivars: { '@code': 0, '@parameters': { __class: 'Array', items: [] } } }])
    ];
    const match = moveRouteCoalescer.match(siblings, 0);
    expect(match?.consumed).toBe(3); // head + 2 display rows
    expect(match?.params.charId).toBe(3);
    expect(match?.params.repeat).toBe(false);
    expect(match?.params.skippable).toBe(true);
    expect(match?.params.wait).toBe(true);
    expect(match?.params.__rmvaRouteObject).toBe(route);
  });

  it('expand byte-identical when not dirty (505 rows + @list replayed verbatim)', () => {
    const siblings = [
      leaf(205, 1, [3, moveRoute(false, true, true)]),
      leaf(505, 1, [{ __class: 'RPG::MoveCommand', __id: 90, ivars: { '@code': 1, '@parameters': { __class: 'Array', items: [] } } }])
    ];
    const out = moveRouteCoalescer.expand(moveRouteCoalescer.match(siblings, 0)?.params ?? {});
    expect(out).toEqual(siblings.map((s) => s.command));
  });

  it('editing charId + flags overwrites only top-level ivars, keeping @list + 505 rows', () => {
    const route = moveRoute(false, true, true) as { ivars: Record<string, unknown> };
    const row = { __class: 'RPG::MoveCommand', __id: 90, ivars: { '@code': 1, '@parameters': { __class: 'Array', items: [] } } };
    const siblings = [leaf(205, 0, [3, route]), leaf(505, 0, [row])];
    const match = moveRouteCoalescer.match(siblings, 0);
    const out = moveRouteCoalescer.expand({ ...(match?.params ?? {}), charId: -1, repeat: true, wait: false, __rmvaDirty: true });

    expect(out).toHaveLength(2);
    expect(out[0].code).toBe(205);
    expect(out[0].parameters[0]).toBe(-1);
    const rebuilt = out[0].parameters[1] as { __class: string; __id: number; ivars: Record<string, unknown> };
    expect(rebuilt.__class).toBe('RPG::MoveRoute');
    expect(rebuilt.__id).toBe(88); // id kept
    expect(rebuilt.ivars['@repeat']).toBe(true);
    expect(rebuilt.ivars['@skippable']).toBe(true); // untouched flag preserved
    expect(rebuilt.ivars['@wait']).toBe(false);
    expect(rebuilt.ivars['@list']).toBe(route.ivars['@list']); // @list preserved by reference
    // The 505 display row is replayed verbatim.
    expect(out[1].code).toBe(505);
    expect(out[1].parameters[0]).toBe(row);
  });

  it('matches only a 205 head', () => {
    expect(moveRouteCoalescer.match([leaf(505, 0, [])], 0)).toBeNull();
    expect(moveRouteCoalescer.match([leaf(201, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — weatherCoalescer (236 Set Weather, Symbol type)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }
  const rain = { __symbol: 'rain' };

  it('extracts type symbol name + power/duration/wait, preserving the symbol', () => {
    const match = weatherCoalescer.match([leaf(236, 0, [rain, 5, 60, true])], 0);
    expect(match?.params.weatherType).toBe('rain');
    expect(match?.params.power).toBe(5);
    expect(match?.params.duration).toBe(60);
    expect(match?.params.wait).toBe(true);
    expect(match?.params.__rmvaWeatherSymbol).toBe(rain);
  });

  it('expand byte-identical when not dirty (symbol preserved by reference)', () => {
    const run = [leaf(236, 1, [rain, 5, 60, true])];
    const out = weatherCoalescer.expand(weatherCoalescer.match(run, 0)?.params ?? {});
    expect(out).toEqual([run[0].command]);
    expect(out[0].parameters[0]).toBe(rain);
  });

  it('replays the SAME symbol when type unchanged; authors a fresh symbol when changed', () => {
    const match = weatherCoalescer.match([leaf(236, 0, [rain, 5, 60, true])], 0);
    const same = weatherCoalescer.expand({ ...(match?.params ?? {}), power: 9, __rmvaDirty: true });
    expect(same[0].parameters[0]).toBe(rain);
    expect(same[0].parameters[1]).toBe(9);
    const changed = weatherCoalescer.expand({ ...(match?.params ?? {}), weatherType: 'snow', __rmvaDirty: true });
    expect(changed[0].parameters[0]).toEqual({ __symbol: 'snow' });
  });

  it('matches only code 236', () => {
    expect(weatherCoalescer.match([leaf(284, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — parallaxCoalescer (284 Change Parallax)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('extracts name + loop flags + scroll speeds', () => {
    const match = parallaxCoalescer.match([leaf(284, 0, ['BlueSky', true, false, 2, 0])], 0);
    expect(match?.params.name).toBe('BlueSky');
    expect(match?.params.loopX).toBe(true);
    expect(match?.params.loopY).toBe(false);
    expect(match?.params.scrollX).toBe(2);
  });

  it('round-trips byte-identical and regenerates with edits', () => {
    const run = [leaf(284, 0, ['BlueSky', true, false, 2, 0])];
    expect(parallaxCoalescer.expand(parallaxCoalescer.match(run, 0)?.params ?? {})).toEqual([run[0].command]);
    const match = parallaxCoalescer.match(run, 0);
    const out = parallaxCoalescer.expand({ ...(match?.params ?? {}), name: 'Cloud', scrollY: 3, __rmvaDirty: true });
    expect(out).toEqual([{ code: 284, indent: 0, parameters: ['Cloud', true, false, 2, 3] }]);
  });

  it('matches only code 284', () => {
    expect(parallaxCoalescer.match([leaf(236, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — movePictureCoalescer (232 Move Picture)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('extracts all fields + preserves the reserved params[1]', () => {
    const match = movePictureCoalescer.match([leaf(232, 0, [1, 0, 0, 0, 100, 200, 100, 100, 255, 0, 30, true])], 0);
    expect(match?.params.pictureId).toBe(1);
    expect(match?.params.duration).toBe(30);
    expect(match?.params.wait).toBe(true);
    expect(match?.params.__rmvaReserved).toBe(0);
  });

  it('round-trips byte-identical (incl variable position)', () => {
    const direct = [leaf(232, 0, [1, 0, 0, 0, 100, 200, 100, 100, 255, 0, 30, true])];
    expect(movePictureCoalescer.expand(movePictureCoalescer.match(direct, 0)?.params ?? {})).toEqual([direct[0].command]);
    const varPos = [leaf(232, 1, [2, 0, 1, 1, 7, 8, 100, 100, 255, 1, 60, false])];
    expect(movePictureCoalescer.expand(movePictureCoalescer.match(varPos, 0)?.params ?? {})).toEqual([varPos[0].command]);
  });

  it('regenerates with edited position + duration, preserving reserved', () => {
    const match = movePictureCoalescer.match([leaf(232, 0, [1, 0, 0, 0, 100, 200, 100, 100, 255, 0, 30, true])], 0);
    const out = movePictureCoalescer.expand({ ...(match?.params ?? {}), x: 50, duration: 90, __rmvaDirty: true });
    expect(out).toEqual([{ code: 232, indent: 0, parameters: [1, 0, 0, 0, 50, 200, 100, 100, 255, 0, 90, true] }]);
  });

  it('matches only code 232', () => {
    expect(movePictureCoalescer.match([leaf(231, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — graphic family (322 Change Actor Graphic / 323 Change Vehicle Graphic)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('actorGraphicCoalescer (322) extracts all five fields', () => {
    const match = actorGraphicCoalescer.match([leaf(322, 0, [1, 'Actor1', 3, 'Face1', 5])], 0);
    expect(match?.params.actorId).toBe(1);
    expect(match?.params.characterName).toBe('Actor1');
    expect(match?.params.characterIndex).toBe(3);
    expect(match?.params.faceName).toBe('Face1');
    expect(match?.params.faceIndex).toBe(5);
  });

  it('322 round-trips byte-identical and regenerates with edits', () => {
    const run = [leaf(322, 0, [1, 'Actor1', 3, 'Face1', 5])];
    expect(actorGraphicCoalescer.expand(actorGraphicCoalescer.match(run, 0)?.params ?? {})).toEqual([run[0].command]);
    const match = actorGraphicCoalescer.match(run, 0);
    const out = actorGraphicCoalescer.expand({ ...(match?.params ?? {}), characterName: 'Hero', faceIndex: 2, __rmvaDirty: true });
    expect(out).toEqual([{ code: 322, indent: 0, parameters: [1, 'Hero', 3, 'Face1', 2] }]);
  });

  it('vehicleGraphicCoalescer (323) extracts type + name + index', () => {
    const match = vehicleGraphicCoalescer.match([leaf(323, 0, [2, 'Vehicle', 1])], 0);
    expect(match?.params.vehicleType).toBe(2);
    expect(match?.params.characterName).toBe('Vehicle');
    expect(match?.params.characterIndex).toBe(1);
  });

  it('323 round-trips byte-identical and clamps vehicleType on edit', () => {
    const run = [leaf(323, 0, [1, 'Ship', 0])];
    expect(vehicleGraphicCoalescer.expand(vehicleGraphicCoalescer.match(run, 0)?.params ?? {})).toEqual([run[0].command]);
    const match = vehicleGraphicCoalescer.match(run, 0);
    const out = vehicleGraphicCoalescer.expand({ ...(match?.params ?? {}), vehicleType: 9, __rmvaDirty: true });
    expect(out).toEqual([{ code: 323, indent: 0, parameters: [2, 'Ship', 0] }]);
  });

  it('each matches only its own code', () => {
    expect(actorGraphicCoalescer.match([leaf(323, 0, [])], 0)).toBeNull();
    expect(vehicleGraphicCoalescer.match([leaf(322, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — locationInfoCoalescer (285 Get Location Info)', () => {
  function leaf(code: number, indent: number, parameters: unknown[]): CommandTreeNode {
    return { command: { code, indent, parameters }, children: [] };
  }

  it('extracts variableId/infoType/designation/x/y', () => {
    const match = locationInfoCoalescer.match([leaf(285, 0, [5, 1, 0, 10, 20])], 0);
    expect(match?.params.variableId).toBe(5);
    expect(match?.params.infoType).toBe(1);
    expect(match?.params.designation).toBe(0);
    expect(match?.params.x).toBe(10);
    expect(match?.params.y).toBe(20);
  });

  it('round-trips byte-identical (incl variable-designation position)', () => {
    const direct = [leaf(285, 0, [5, 1, 0, 10, 20])];
    expect(locationInfoCoalescer.expand(locationInfoCoalescer.match(direct, 0)?.params ?? {})).toEqual([direct[0].command]);
    const varPos = [leaf(285, 1, [3, 5, 1, 7, 8])]; // variable designation: x/y = var ids
    expect(locationInfoCoalescer.expand(locationInfoCoalescer.match(varPos, 0)?.params ?? {})).toEqual([varPos[0].command]);
  });

  it('regenerates with edited fields, clamping infoType to 0-5', () => {
    const match = locationInfoCoalescer.match([leaf(285, 0, [5, 1, 0, 10, 20])], 0);
    const out = locationInfoCoalescer.expand({ ...(match?.params ?? {}), variableId: 9, infoType: 99, x: 3, __rmvaDirty: true });
    expect(out).toEqual([{ code: 285, indent: 0, parameters: [9, 5, 0, 3, 20] }]);
  });

  it('matches only code 285', () => {
    expect(locationInfoCoalescer.match([leaf(284, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — Wave A no-param coalescers', () => {
  const cases: { name: string; coalescer: typeof exitEventCoalescer; code: number }[] = [
    { name: 'exitEvent', coalescer: exitEventCoalescer, code: 115 },
    { name: 'breakLoop', coalescer: breakLoopCoalescer, code: 113 },
    { name: 'gatherFollowers', coalescer: gatherFollowersCoalescer, code: 217 },
    { name: 'stopSe', coalescer: stopSeCoalescer, code: 251 },
    { name: 'abortBattle', coalescer: abortBattleCoalescer, code: 340 },
    { name: 'openMenu', coalescer: openMenuCoalescer, code: 351 },
    { name: 'openSave', coalescer: openSaveCoalescer, code: 352 },
    { name: 'gameOver', coalescer: gameOverCoalescer, code: 353 },
    { name: 'returnToTitle', coalescer: returnToTitleCoalescer, code: 354 },
    { name: 'saveBgm', coalescer: saveBgmCoalescer, code: 243 },
    { name: 'resumeBgm', coalescer: resumeBgmCoalescer, code: 244 }
  ];

  for (const { name, coalescer, code } of cases) {
    it(`${name} matches only code ${code} and consumes one`, () => {
      const match = coalescer.match([leaf(code, 0, [])], 0);
      expect(match?.consumed).toBe(1);
      // A one-off wrong code must not match.
      expect(coalescer.match([leaf(code + 1, 0, [])], 0)).toBeNull();
    });

    it(`${name} expand(match(run)) === run exactly (byte-identity)`, () => {
      const siblings = [leaf(code, 2, [])];
      const match = coalescer.match(siblings, 0);
      const expanded = coalescer.expand(match?.params ?? {});
      expect(expanded).toEqual([siblings[0].command]);
      expect(expanded[0]).toBe(siblings[0].command); // reference preserved
    });

    it(`${name} synthesizes a bare command when authored from scratch`, () => {
      const expanded = coalescer.expand({ __rmvaIndent: 1 });
      expect(expanded).toEqual([{ code, indent: 1, parameters: [] }]);
    });
  }

  it('does not match a command that owns children', () => {
    expect(exitEventCoalescer.match([withChild(115, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — transparencyCoalescer (211 single flag)', () => {
  it('matches a single 211 and extracts the transparency flag', () => {
    const match = transparencyCoalescer.match([leaf(211, 0, [1])], 0);
    expect(match?.consumed).toBe(1);
    expect(match?.params.transparency).toBe(1);
  });

  it('normalizes a non-0 flag to 1', () => {
    const match = transparencyCoalescer.match([leaf(211, 0, [0])], 0);
    expect(match?.params.transparency).toBe(0);
  });

  it('expand(match(run)) === run exactly when not dirty (byte-identity)', () => {
    const siblings = [leaf(211, 3, [0])];
    const match = transparencyCoalescer.match(siblings, 0);
    const expanded = transparencyCoalescer.expand(match?.params ?? {});
    expect(expanded).toEqual([siblings[0].command]);
    expect(expanded[0]).toBe(siblings[0].command);
  });

  it('regenerates a valid 211 with the edited flag, preserving indent', () => {
    const match = transparencyCoalescer.match([leaf(211, 2, [0])], 0);
    const expanded = transparencyCoalescer.expand({ ...(match?.params ?? {}), transparency: 1, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 211, indent: 2, parameters: [1] }]);
  });
});

describe('eventCoalesce — Wave B (fade/scroll/movie)', () => {
  it('fadeoutScreen matches only 221 and round-trips byte-identically', () => {
    const siblings = [leaf(221, 2, [])];
    const match = fadeoutScreenCoalescer.match(siblings, 0);
    expect(match?.consumed).toBe(1);
    expect(fadeoutScreenCoalescer.match([leaf(222, 0, [])], 0)).toBeNull();
    const expanded = fadeoutScreenCoalescer.expand(match?.params ?? {});
    expect(expanded[0]).toBe(siblings[0].command);
  });

  it('fadeinScreen matches only 222 and round-trips byte-identically', () => {
    const siblings = [leaf(222, 1, [])];
    const match = fadeinScreenCoalescer.match(siblings, 0);
    expect(match?.consumed).toBe(1);
    expect(fadeinScreenCoalescer.match([leaf(221, 0, [])], 0)).toBeNull();
    expect(fadeinScreenCoalescer.expand(match?.params ?? {})[0]).toBe(siblings[0].command);
  });

  it('scrollMap matches 204 and extracts direction/distance/speed', () => {
    const match = scrollMapCoalescer.match([leaf(204, 0, [6, 3, 5])], 0);
    expect(match?.consumed).toBe(1);
    expect(match?.params.direction).toBe(6);
    expect(match?.params.distance).toBe(3);
    expect(match?.params.speed).toBe(5);
  });

  it('scrollMap expand(match(run)) === run exactly when not dirty', () => {
    const siblings = [leaf(204, 2, [4, 2, 4])];
    const match = scrollMapCoalescer.match(siblings, 0);
    const expanded = scrollMapCoalescer.expand(match?.params ?? {});
    expect(expanded).toEqual([siblings[0].command]);
    expect(expanded[0]).toBe(siblings[0].command);
  });

  it('scrollMap regenerates an edited 204 (speed clamped to 1..6, distance non-negative)', () => {
    const match = scrollMapCoalescer.match([leaf(204, 3, [2, 1, 4])], 0);
    const expanded = scrollMapCoalescer.expand({ ...(match?.params ?? {}), direction: 8, distance: 5, speed: 9, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 204, indent: 3, parameters: [8, 5, 6] }]);
    const clamped = scrollMapCoalescer.expand({ ...(match?.params ?? {}), distance: -3, speed: 0, __rmvaDirty: true });
    expect(clamped[0].parameters).toEqual([2, 0, 1]);
  });

  it('playMovie matches 261 and extracts the filename', () => {
    const match = playMovieCoalescer.match([leaf(261, 0, ['Opening'])], 0);
    expect(match?.consumed).toBe(1);
    expect(match?.params.filename).toBe('Opening');
  });

  it('playMovie expand(match(run)) === run exactly when not dirty', () => {
    const siblings = [leaf(261, 1, ['Ending'])];
    const match = playMovieCoalescer.match(siblings, 0);
    const expanded = playMovieCoalescer.expand(match?.params ?? {});
    expect(expanded).toEqual([siblings[0].command]);
    expect(expanded[0]).toBe(siblings[0].command);
  });

  it('playMovie regenerates an edited 261 with the new filename, preserving indent', () => {
    const match = playMovieCoalescer.match([leaf(261, 2, ['Old'])], 0);
    const expanded = playMovieCoalescer.expand({ ...(match?.params ?? {}), filename: 'New', __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 261, indent: 2, parameters: ['New'] }]);
  });
});

describe('eventCoalesce — Wave C (locations/animations/vehicle/erase)', () => {
  it('getOnOffVehicle matches only 206 and round-trips byte-identically', () => {
    const siblings = [leaf(206, 1, [])];
    const match = getOnOffVehicleCoalescer.match(siblings, 0);
    expect(match?.consumed).toBe(1);
    expect(getOnOffVehicleCoalescer.match([leaf(214, 0, [])], 0)).toBeNull();
    expect(getOnOffVehicleCoalescer.expand(match?.params ?? {})[0]).toBe(siblings[0].command);
  });

  it('eraseEvent matches only 214 and round-trips byte-identically', () => {
    const siblings = [leaf(214, 2, [])];
    const match = eraseEventCoalescer.match(siblings, 0);
    expect(match?.consumed).toBe(1);
    expect(eraseEventCoalescer.expand(match?.params ?? {})[0]).toBe(siblings[0].command);
  });

  it('setVehicleLocation matches 202 and extracts vehicle/designation/x/y', () => {
    const match = setVehicleLocationCoalescer.match([leaf(202, 0, [1, 0, 5, 7])], 0);
    expect(match?.params.vehicle).toBe(1);
    expect(match?.params.designation).toBe(0);
    expect(match?.params.x).toBe(5);
    expect(match?.params.y).toBe(7);
  });

  it('setVehicleLocation expand(match(run)) === run exactly when not dirty', () => {
    const siblings = [leaf(202, 1, [2, 1, 3, 4])];
    const match = setVehicleLocationCoalescer.match(siblings, 0);
    const expanded = setVehicleLocationCoalescer.expand(match?.params ?? {});
    expect(expanded).toEqual([siblings[0].command]);
    expect(expanded[0]).toBe(siblings[0].command);
  });

  it('setVehicleLocation regenerates edited 202 (vehicle clamped 0..2)', () => {
    const match = setVehicleLocationCoalescer.match([leaf(202, 3, [0, 0, 0, 0])], 0);
    const expanded = setVehicleLocationCoalescer.expand({ ...(match?.params ?? {}), vehicle: 5, designation: 1, x: 9, y: 8, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 202, indent: 3, parameters: [2, 1, 9, 8] }]);
  });

  it('setEventLocation matches 203 and extracts eventId/designation/x/y/direction', () => {
    const match = setEventLocationCoalescer.match([leaf(203, 0, [4, 0, 6, 2, 8])], 0);
    expect(match?.params.eventId).toBe(4);
    expect(match?.params.designation).toBe(0);
    expect(match?.params.x).toBe(6);
    expect(match?.params.y).toBe(2);
    expect(match?.params.direction).toBe(8);
  });

  it('setEventLocation expand(match(run)) === run exactly when not dirty', () => {
    const siblings = [leaf(203, 2, [0, 0, 1, 1, 0])];
    const match = setEventLocationCoalescer.match(siblings, 0);
    expect(setEventLocationCoalescer.expand(match?.params ?? {})[0]).toBe(siblings[0].command);
  });

  it('setEventLocation regenerates edited 203 (designation clamped 0..2)', () => {
    const match = setEventLocationCoalescer.match([leaf(203, 1, [0, 0, 0, 0, 0])], 0);
    const expanded = setEventLocationCoalescer.expand({ ...(match?.params ?? {}), eventId: 7, designation: 9, x: 3, y: 4, direction: 4, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 203, indent: 1, parameters: [7, 2, 3, 4, 4] }]);
  });

  it('showAnimation matches 212 and extracts target/animationId/wait', () => {
    const match = showAnimationCoalescer.match([leaf(212, 0, [-1, 5, true])], 0);
    expect(match?.params.target).toBe(-1);
    expect(match?.params.animationId).toBe(5);
    expect(match?.params.wait).toBe(true);
  });

  it('showAnimation expand(match(run)) === run exactly when not dirty', () => {
    const siblings = [leaf(212, 1, [0, 3, false])];
    const match = showAnimationCoalescer.match(siblings, 0);
    const expanded = showAnimationCoalescer.expand(match?.params ?? {});
    expect(expanded).toEqual([siblings[0].command]);
    expect(expanded[0]).toBe(siblings[0].command);
  });

  it('showAnimation regenerates an edited 212 with a boolean wait', () => {
    const match = showAnimationCoalescer.match([leaf(212, 2, [0, 1, false])], 0);
    const expanded = showAnimationCoalescer.expand({ ...(match?.params ?? {}), target: 3, animationId: 12, wait: true, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 212, indent: 2, parameters: [3, 12, true] }]);
  });

  it('showBalloon matches 213 and extracts target/balloonId/wait', () => {
    const match = showBalloonCoalescer.match([leaf(213, 0, [0, 2, false])], 0);
    expect(match?.params.target).toBe(0);
    expect(match?.params.balloonId).toBe(2);
    expect(match?.params.wait).toBe(false);
  });

  it('showBalloon regenerates an edited 213, preserving indent', () => {
    const match = showBalloonCoalescer.match([leaf(213, 3, [0, 1, false])], 0);
    const expanded = showBalloonCoalescer.expand({ ...(match?.params ?? {}), balloonId: 7, wait: true, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 213, indent: 3, parameters: [0, 7, true] }]);
  });
});

describe('eventCoalesce — Wave D (party/system toggles/audio/window color)', () => {
  it('changePartyMember matches 129 and extracts actorId/operation/initialize', () => {
    const match = changePartyMemberCoalescer.match([leaf(129, 0, [4, 0, true])], 0);
    expect(match?.params.actorId).toBe(4);
    expect(match?.params.operation).toBe(0);
    expect(match?.params.initialize).toBe(true);
  });

  it('changePartyMember expand(match(run)) === run exactly when not dirty', () => {
    const siblings = [leaf(129, 1, [2, 1, false])];
    const match = changePartyMemberCoalescer.match(siblings, 0);
    const expanded = changePartyMemberCoalescer.expand(match?.params ?? {});
    expect(expanded).toEqual([siblings[0].command]);
    expect(expanded[0]).toBe(siblings[0].command);
  });

  it('changePartyMember regenerates an edited 129 (boolean initialize)', () => {
    const match = changePartyMemberCoalescer.match([leaf(129, 2, [1, 0, false])], 0);
    const expanded = changePartyMemberCoalescer.expand({ ...(match?.params ?? {}), actorId: 7, operation: 1, initialize: true, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 129, indent: 2, parameters: [7, 1, true] }]);
  });

  it('changeBattleBgm matches 132 and preserves the AudioFile object round-trip', () => {
    const audio = { __class: 'RPG::AudioFile', __id: 9, ivars: { '@name': 'Battle1', '@volume': 90, '@pitch': 100 } };
    const siblings = [leaf(132, 0, [audio])];
    const match = changeBattleBgmCoalescer.match(siblings, 0);
    expect(match?.params.name).toBe('Battle1');
    expect(match?.params.volume).toBe(90);
    const expanded = changeBattleBgmCoalescer.expand(match?.params ?? {});
    expect(expanded[0]).toBe(siblings[0].command);
  });

  it('changeVictoryMe regenerates an edited 133, cloning the AudioFile and overwriting ivars', () => {
    const audio = { __class: 'RPG::AudioFile', __id: 3, ivars: { '@name': 'Victory1', '@volume': 100, '@pitch': 100 } };
    const match = changeVictoryMeCoalescer.match([leaf(133, 1, [audio])], 0);
    const expanded = changeVictoryMeCoalescer.expand({ ...(match?.params ?? {}), name: 'Fanfare', volume: 80, __rmvaDirty: true });
    const outAudio = expanded[0].parameters[0] as { __class: string; ivars: Record<string, unknown> };
    expect(outAudio.__class).toBe('RPG::AudioFile');
    expect(outAudio.ivars['@name']).toBe('Fanfare');
    expect(outAudio.ivars['@volume']).toBe(80);
    expect(outAudio.ivars['@pitch']).toBe(100);
  });

  it('single-flag system commands match their codes and round-trip byte-identically', () => {
    const flags: { coalescer: typeof changeSaveAccessCoalescer; code: number; key: string }[] = [
      { coalescer: changeSaveAccessCoalescer, code: 134, key: 'enabled' },
      { coalescer: changeMenuAccessCoalescer, code: 135, key: 'enabled' },
      { coalescer: changeEncounterCoalescer, code: 136, key: 'enabled' },
      { coalescer: changeFormationAccessCoalescer, code: 137, key: 'enabled' },
      { coalescer: changePlayerFollowersCoalescer, code: 216, key: 'visible' }
    ];
    for (const { coalescer, code, key } of flags) {
      const match = coalescer.match([leaf(code, 0, [0])], 0);
      expect(match?.params[key]).toBe(0);
      const siblings = [leaf(code, 2, [1])];
      const m2 = coalescer.match(siblings, 0);
      expect(coalescer.expand(m2?.params ?? {})[0]).toBe(siblings[0].command);
      const edited = coalescer.expand({ ...(m2?.params ?? {}), [key]: 0, __rmvaDirty: true });
      expect(edited).toEqual([{ code, indent: 2, parameters: [0] }]);
    }
  });

  it('changeWindowColor matches 138 and preserves the Tone object round-trip', () => {
    const tone = { __class: 'Tone', __id: 5, ivars: { '@red': 10, '@green': 20, '@blue': 30, '@gray': 0 } };
    const siblings = [leaf(138, 0, [tone])];
    const match = changeWindowColorCoalescer.match(siblings, 0);
    expect(match?.params.red).toBe(10);
    expect(match?.params.green).toBe(20);
    expect(match?.params.blue).toBe(30);
    expect(changeWindowColorCoalescer.expand(match?.params ?? {})[0]).toBe(siblings[0].command);
  });

  it('changeWindowColor regenerates an edited 138, cloning the Tone and keeping @gray', () => {
    const tone = { __class: 'Tone', __id: 5, ivars: { '@red': 0, '@green': 0, '@blue': 0, '@gray': 50 } };
    const match = changeWindowColorCoalescer.match([leaf(138, 1, [tone])], 0);
    const expanded = changeWindowColorCoalescer.expand({ ...(match?.params ?? {}), red: 100, green: -50, blue: 25, __rmvaDirty: true });
    const outTone = expanded[0].parameters[0] as { __class: string; ivars: Record<string, unknown> };
    expect(outTone.ivars['@red']).toBe(100);
    expect(outTone.ivars['@green']).toBe(-50);
    expect(outTone.ivars['@blue']).toBe(25);
    expect(outTone.ivars['@gray']).toBe(50);
  });
});

describe('eventCoalesce — Wave E (input/timer/common event/scrolling text)', () => {
  it('inputNumber matches 103 and extracts variableId/digits', () => {
    const match = inputNumberCoalescer.match([leaf(103, 0, [7, 4])], 0);
    expect(match?.params.variableId).toBe(7);
    expect(match?.params.digits).toBe(4);
  });

  it('inputNumber expand(match(run)) === run exactly when not dirty', () => {
    const siblings = [leaf(103, 1, [2, 3])];
    const match = inputNumberCoalescer.match(siblings, 0);
    const expanded = inputNumberCoalescer.expand(match?.params ?? {});
    expect(expanded).toEqual([siblings[0].command]);
    expect(expanded[0]).toBe(siblings[0].command);
  });

  it('inputNumber regenerates an edited 103, preserving indent', () => {
    const match = inputNumberCoalescer.match([leaf(103, 2, [1, 2])], 0);
    const expanded = inputNumberCoalescer.expand({ ...(match?.params ?? {}), variableId: 9, digits: 6, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 103, indent: 2, parameters: [9, 6] }]);
  });

  it('selectItem matches 104 and round-trips byte-identically', () => {
    const siblings = [leaf(104, 0, [5, 1])];
    const match = selectItemCoalescer.match(siblings, 0);
    expect(match?.params.variableId).toBe(5);
    expect(match?.params.itemType).toBe(1);
    expect(selectItemCoalescer.expand(match?.params ?? {})[0]).toBe(siblings[0].command);
  });

  it('callCommonEvent matches 117 and regenerates an edited id', () => {
    const siblings = [leaf(117, 1, [3])];
    const match = callCommonEventCoalescer.match(siblings, 0);
    expect(match?.params.commonEventId).toBe(3);
    expect(callCommonEventCoalescer.expand(match?.params ?? {})[0]).toBe(siblings[0].command);
    const edited = callCommonEventCoalescer.expand({ ...(match?.params ?? {}), commonEventId: 12, __rmvaDirty: true });
    expect(edited).toEqual([{ code: 117, indent: 1, parameters: [12] }]);
  });

  it('controlTimer matches 124 start and round-trips byte-identically', () => {
    const siblings = [leaf(124, 0, [0, 60])];
    const match = controlTimerCoalescer.match(siblings, 0);
    expect(match?.params.operation).toBe(0);
    expect(match?.params.seconds).toBe(60);
    expect(controlTimerCoalescer.expand(match?.params ?? {})[0]).toBe(siblings[0].command);
  });

  it('controlTimer regenerates a start with seconds and a stop WITHOUT a duration', () => {
    const match = controlTimerCoalescer.match([leaf(124, 2, [0, 30])], 0);
    const started = controlTimerCoalescer.expand({ ...(match?.params ?? {}), operation: 0, seconds: 45, __rmvaDirty: true });
    expect(started).toEqual([{ code: 124, indent: 2, parameters: [0, 45] }]);
    const stopped = controlTimerCoalescer.expand({ ...(match?.params ?? {}), operation: 1, __rmvaDirty: true });
    expect(stopped).toEqual([{ code: 124, indent: 2, parameters: [1] }]);
  });

  it('scrollingText folds 105 + 405xN into one node and joins the lines', () => {
    const siblings = [
      leaf(105, 0, [3, true]),
      leaf(405, 0, ['line one']),
      leaf(405, 0, ['line two'])
    ];
    const match = scrollingTextCoalescer.match(siblings, 0);
    expect(match?.consumed).toBe(3);
    expect(match?.params.speed).toBe(3);
    expect(match?.params.noFast).toBe(true);
    expect(match?.params.text).toBe('line one\nline two');
  });

  it('scrollingText expand(match(run)) === run exactly when not dirty', () => {
    const siblings = [leaf(105, 1, [2, false]), leaf(405, 1, ['hello'])];
    const match = scrollingTextCoalescer.match(siblings, 0);
    const expanded = scrollingTextCoalescer.expand(match?.params ?? {});
    expect(expanded).toEqual([siblings[0].command, siblings[1].command]);
    expect(expanded[0]).toBe(siblings[0].command);
  });

  it('scrollingText regenerates a 105 header plus one 405 per edited line (speed clamped 1..8)', () => {
    const match = scrollingTextCoalescer.match([leaf(105, 2, [2, false])], 0);
    const expanded = scrollingTextCoalescer.expand({ ...(match?.params ?? {}), speed: 99, noFast: true, text: 'a\nb', __rmvaDirty: true });
    expect(expanded).toEqual([
      { code: 105, indent: 2, parameters: [8, true] },
      { code: 405, indent: 2, parameters: ['a'] },
      { code: 405, indent: 2, parameters: ['b'] }
    ]);
  });
});

describe('eventCoalesce — Wave F (actor parameters/equipment/identity)', () => {
  it('changeParameters matches 317 and extracts all six fields', () => {
    const match = changeParametersCoalescer.match([leaf(317, 0, [0, 3, 2, 0, 0, 25])], 0);
    expect(match?.params.actorDesignation).toBe(0);
    expect(match?.params.actorId).toBe(3);
    expect(match?.params.paramId).toBe(2);
    expect(match?.params.operation).toBe(0);
    expect(match?.params.operandType).toBe(0);
    expect(match?.params.constantValue).toBe(25);
  });

  it('changeParameters expand(match(run)) === run exactly when not dirty', () => {
    const siblings = [leaf(317, 1, [0, 1, 0, 1, 0, 10])];
    const match = changeParametersCoalescer.match(siblings, 0);
    const expanded = changeParametersCoalescer.expand(match?.params ?? {});
    expect(expanded).toEqual([siblings[0].command]);
    expect(expanded[0]).toBe(siblings[0].command);
  });

  it('changeParameters regenerates an edited 317 (paramId clamped 0..7)', () => {
    const match = changeParametersCoalescer.match([leaf(317, 2, [0, 1, 0, 0, 0, 5])], 0);
    const expanded = changeParametersCoalescer.expand({ ...(match?.params ?? {}), paramId: 99, operation: 1, constantValue: 40, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 317, indent: 2, parameters: [0, 1, 7, 1, 0, 40] }]);
  });

  it('changeParameters preserves a VARIABLE operand verbatim when edited', () => {
    // operandType 1 = operand is a variable id; editing must not author a constant.
    const match = changeParametersCoalescer.match([leaf(317, 0, [0, 1, 0, 0, 1, 12])], 0);
    expect(match?.params.constantValue).toBe(0);
    const expanded = changeParametersCoalescer.expand({ ...(match?.params ?? {}), operation: 1, __rmvaDirty: true });
    expect(expanded[0].parameters).toEqual([0, 1, 0, 1, 1, 12]);
  });

  it('changeEquipment matches 319 and round-trips byte-identically', () => {
    const siblings = [leaf(319, 1, [2, 0, 5])];
    const match = changeEquipmentCoalescer.match(siblings, 0);
    expect(match?.params.actorId).toBe(2);
    expect(match?.params.slotId).toBe(0);
    expect(match?.params.itemId).toBe(5);
    expect(changeEquipmentCoalescer.expand(match?.params ?? {})[0]).toBe(siblings[0].command);
  });

  it('changeEquipment regenerates an edited 319 (slot clamped 0..4, item 0 unequips)', () => {
    const match = changeEquipmentCoalescer.match([leaf(319, 3, [1, 0, 1])], 0);
    const expanded = changeEquipmentCoalescer.expand({ ...(match?.params ?? {}), slotId: 9, itemId: 0, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 319, indent: 3, parameters: [1, 4, 0] }]);
  });

  it('changeName / changeNickname carry a string value and round-trip byte-identically', () => {
    const nameSiblings = [leaf(320, 0, [1, 'Hero'])];
    const nameMatch = changeNameCoalescer.match(nameSiblings, 0);
    expect(nameMatch?.params.name).toBe('Hero');
    expect(changeNameCoalescer.expand(nameMatch?.params ?? {})[0]).toBe(nameSiblings[0].command);

    const nickSiblings = [leaf(324, 1, [2, 'The Brave'])];
    const nickMatch = changeNicknameCoalescer.match(nickSiblings, 0);
    expect(nickMatch?.params.nickname).toBe('The Brave');
    expect(changeNicknameCoalescer.expand(nickMatch?.params ?? {})[0]).toBe(nickSiblings[0].command);
  });

  it('changeName regenerates an edited 320, preserving indent', () => {
    const match = changeNameCoalescer.match([leaf(320, 2, [1, 'Old'])], 0);
    const expanded = changeNameCoalescer.expand({ ...(match?.params ?? {}), actorId: 4, name: 'New', __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 320, indent: 2, parameters: [4, 'New'] }]);
  });

  it('changeClass carries a numeric class id and regenerates an edited 321', () => {
    const match = changeClassCoalescer.match([leaf(321, 0, [1, 2])], 0);
    expect(match?.params.classId).toBe(2);
    const expanded = changeClassCoalescer.expand({ ...(match?.params ?? {}), classId: 7, __rmvaDirty: true });
    expect(expanded).toEqual([{ code: 321, indent: 0, parameters: [1, 7] }]);
  });

  it('each Wave-F coalescer matches only its own code', () => {
    expect(changeParametersCoalescer.match([leaf(319, 0, [])], 0)).toBeNull();
    expect(changeEquipmentCoalescer.match([leaf(317, 0, [])], 0)).toBeNull();
    expect(changeNameCoalescer.match([leaf(324, 0, [])], 0)).toBeNull();
    expect(changeNicknameCoalescer.match([leaf(320, 0, [])], 0)).toBeNull();
    expect(changeClassCoalescer.match([leaf(320, 0, [])], 0)).toBeNull();
  });
});

describe('eventCoalesce — Wave F2 (shop/script)', () => {
  it('shop matches a 302 head plus 605 goods, then replays every original reference', () => {
    const siblings = [
      leaf(302, 2, [0, 4, 1, 125, true]),
      leaf(605, 2, [1, 7, 0, 0]),
      leaf(605, 2, [2, 3, 1, 450])
    ];
    const match = shopCoalescer.match(siblings, 0);
    const expanded = shopCoalescer.expand(match?.params ?? {});

    expect(match?.consumed).toBe(siblings.length);
    expect(match?.params.goods).toEqual([
      { goodsType: 0, itemId: 4, priceType: 1, price: 125 },
      { goodsType: 1, itemId: 7, priceType: 0, price: 0 },
      { goodsType: 2, itemId: 3, priceType: 1, price: 450 }
    ]);
    expect(match?.params.purchaseOnly).toBe(true);
    expect(expanded).toEqual(siblings.map((sibling) => sibling.command));
    expanded.forEach((command, index) => expect(command).toBe(siblings[index].command));
  });

  it('shop regenerates changed goods and the purchase-only flag without changing row count', () => {
    const siblings = [
      leaf(302, 1, [0, 4, 1, 125, false]),
      leaf(605, 1, [1, 7, 0, 0])
    ];
    const match = shopCoalescer.match(siblings, 0);
    const expanded = shopCoalescer.expand({
      ...(match?.params ?? {}),
      goods: [
        { goodsType: 0, itemId: 4, priceType: 1, price: 250 },
        { goodsType: 1, itemId: 7, priceType: 0, price: 0 }
      ],
      purchaseOnly: true,
      __rmvaDirty: true
    });

    expect(expanded).toEqual([
      { code: 302, indent: 1, parameters: [0, 4, 1, 250, true] },
      { code: 605, indent: 1, parameters: [1, 7, 0, 0] }
    ]);
  });

  it('script extracts grouped text and continuations, then replays the original command reference', () => {
    const continuation: RmvaEventCommand = { code: 655, indent: 3, parameters: ['line3'] };
    const command: RmvaEventCommand = {
      code: 355,
      indent: 3,
      parameters: ['line1\nline2'],
      __rmvaContinuations: [continuation]
    };
    const match = scriptCoalescer.match([{ command, children: [] }], 0);
    const expanded = scriptCoalescer.expand(match?.params ?? {});

    expect(match?.consumed).toBe(1);
    expect(match?.params.text).toBe('line1\nline2');
    expect(match?.params.__rmvaContinuations).toBe(command.__rmvaContinuations);
    expect(expanded).toEqual([command]);
    expect(expanded[0]).toBe(command);
  });

  it('script regenerates one grouped command when its multi-line text changes', () => {
    const continuation: RmvaEventCommand = { code: 655, indent: 0, parameters: ['old continuation'] };
    const command: RmvaEventCommand = {
      code: 355,
      indent: 0,
      parameters: ['old'],
      __rmvaContinuations: [continuation]
    };
    const match = scriptCoalescer.match([{ command, children: [] }], 0);
    const expanded = scriptCoalescer.expand({
      ...(match?.params ?? {}),
      text: 'one\ntwo\nthree',
      __rmvaDirty: true
    });

    expect(expanded).toHaveLength(1);
    expect(expanded[0].code).toBe(355);
    expect(expanded[0].parameters[0]).toBe('one\ntwo\nthree');
    expect(expanded[0].__rmvaContinuations).toBe(command.__rmvaContinuations);
  });
});
