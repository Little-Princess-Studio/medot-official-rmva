/**
 * Registration of RMVA event-flow node factories into the plugin store.
 *
 * Mirrors `plugins/built-in/index.ts` but scoped to the rmva-support plugin so
 * RMVA nodes only exist when the rmva plugin is active (no core coupling, no
 * always-on registration). Called from the rmva plugin entry (`index.ts`).
 */

import type { MedotPluginFactory } from '@core/plugins/types/sdk';
import type { NodeDefinition } from '@core/plugins/types';
import { usePluginStore } from '@core/store/usePluginStore';
import { inspectJSPluginFactory } from '@core/plugins/core/jsPluginManifest';
import { commandRunForNode } from '../database/commandEditing/insertion';
import { withSemanticNodeEditor } from './semanticNodeEditor';
import RmvaCommandNode, { RMVA_COMMAND_NODE_TYPE } from './RmvaCommandNode';
import RmvaTextNode from './RmvaTextNode';
import RmvaCommentNode from './RmvaCommentNode';
import RmvaSwitchNode from './RmvaSwitchNode';
import RmvaSelfSwitchNode from './RmvaSelfSwitchNode';
import RmvaVariableNode from './RmvaVariableNode';
import RmvaWaitNode from './RmvaWaitNode';
import RmvaGoldNode from './RmvaGoldNode';
import RmvaTransferNode from './RmvaTransferNode';
import RmvaItemNode from './RmvaItemNode';
import RmvaWeaponNode from './RmvaWeaponNode';
import RmvaArmorNode from './RmvaArmorNode';
import RmvaLabelNode from './RmvaLabelNode';
import RmvaJumpNode from './RmvaJumpNode';
import RmvaShakeNode from './RmvaShakeNode';
import RmvaChangeHpNode from './RmvaChangeHpNode';
import RmvaChangeMpNode from './RmvaChangeMpNode';
import RmvaRecoverAllNode from './RmvaRecoverAllNode';
import RmvaChangeExpNode from './RmvaChangeExpNode';
import RmvaChangeLevelNode from './RmvaChangeLevelNode';
import RmvaChangeStateNode from './RmvaChangeStateNode';
import RmvaChangeSkillsNode from './RmvaChangeSkillsNode';
import RmvaNameInputNode from './RmvaNameInputNode';
import RmvaShowPictureNode from './RmvaShowPictureNode';
import RmvaRotatePictureNode from './RmvaRotatePictureNode';
import RmvaErasePictureNode from './RmvaErasePictureNode';
import RmvaFadeoutBgmNode from './RmvaFadeoutBgmNode';
import RmvaFadeoutBgsNode from './RmvaFadeoutBgsNode';
import RmvaTintScreenNode from './RmvaTintScreenNode';
import RmvaFlashScreenNode from './RmvaFlashScreenNode';
import RmvaTintPictureNode from './RmvaTintPictureNode';
import RmvaPlayBgmNode from './RmvaPlayBgmNode';
import RmvaPlayBgsNode from './RmvaPlayBgsNode';
import RmvaPlayMeNode from './RmvaPlayMeNode';
import RmvaPlaySeNode from './RmvaPlaySeNode';
import RmvaMoveRouteNode from './RmvaMoveRouteNode';
import RmvaActorGraphicNode from './RmvaActorGraphicNode';
import RmvaVehicleGraphicNode from './RmvaVehicleGraphicNode';
import RmvaLocationInfoNode from './RmvaLocationInfoNode';
import RmvaWeatherNode from './RmvaWeatherNode';
import RmvaParallaxNode from './RmvaParallaxNode';
import RmvaMovePictureNode from './RmvaMovePictureNode';
import RmvaIfNode from './RmvaIfNode';
import RmvaLoopNode from './RmvaLoopNode';
import RmvaChoicesNode from './RmvaChoicesNode';
import RmvaBattleNode from './RmvaBattleNode';
import RmvaExitEventNode from './RmvaExitEventNode';
import RmvaBreakLoopNode from './RmvaBreakLoopNode';
import RmvaGatherFollowersNode from './RmvaGatherFollowersNode';
import RmvaStopSeNode from './RmvaStopSeNode';
import RmvaAbortBattleNode from './RmvaAbortBattleNode';
import RmvaOpenMenuNode from './RmvaOpenMenuNode';
import RmvaOpenSaveNode from './RmvaOpenSaveNode';
import RmvaGameOverNode from './RmvaGameOverNode';
import RmvaReturnToTitleNode from './RmvaReturnToTitleNode';
import RmvaSaveBgmNode from './RmvaSaveBgmNode';
import RmvaResumeBgmNode from './RmvaResumeBgmNode';
import RmvaTransparencyNode from './RmvaTransparencyNode';
import RmvaFadeoutScreenNode from './RmvaFadeoutScreenNode';
import RmvaFadeinScreenNode from './RmvaFadeinScreenNode';
import RmvaScrollMapNode from './RmvaScrollMapNode';
import RmvaPlayMovieNode from './RmvaPlayMovieNode';
import RmvaGetOnOffVehicleNode from './RmvaGetOnOffVehicleNode';
import RmvaEraseEventNode from './RmvaEraseEventNode';
import RmvaSetVehicleLocationNode from './RmvaSetVehicleLocationNode';
import RmvaSetEventLocationNode from './RmvaSetEventLocationNode';
import RmvaShowAnimationNode from './RmvaShowAnimationNode';
import RmvaShowBalloonNode from './RmvaShowBalloonNode';
import RmvaChangePartyMemberNode from './RmvaChangePartyMemberNode';
import RmvaChangeBattleBgmNode from './RmvaChangeBattleBgmNode';
import RmvaChangeVictoryMeNode from './RmvaChangeVictoryMeNode';
import RmvaChangeSaveAccessNode from './RmvaChangeSaveAccessNode';
import RmvaChangeMenuAccessNode from './RmvaChangeMenuAccessNode';
import RmvaChangeEncounterNode from './RmvaChangeEncounterNode';
import RmvaChangeFormationAccessNode from './RmvaChangeFormationAccessNode';
import RmvaChangeWindowColorNode from './RmvaChangeWindowColorNode';
import RmvaChangePlayerFollowersNode from './RmvaChangePlayerFollowersNode';
import RmvaInputNumberNode from './RmvaInputNumberNode';
import RmvaSelectItemNode from './RmvaSelectItemNode';
import RmvaCallCommonEventNode from './RmvaCallCommonEventNode';
import RmvaControlTimerNode from './RmvaControlTimerNode';
import RmvaScrollingTextNode from './RmvaScrollingTextNode';
import RmvaChangeParametersNode from './RmvaChangeParametersNode';
import RmvaChangeEquipmentNode from './RmvaChangeEquipmentNode';
import RmvaChangeNameNode from './RmvaChangeNameNode';
import RmvaChangeNicknameNode from './RmvaChangeNicknameNode';
import RmvaChangeClassNode from './RmvaChangeClassNode';
import RmvaShopNode from './RmvaShopNode';
import RmvaScriptNode from './RmvaScriptNode';
import RmvaChangeEnemyHpNode from './RmvaChangeEnemyHpNode';
import RmvaChangeEnemyMpNode from './RmvaChangeEnemyMpNode';
import RmvaChangeEnemyStateNode from './RmvaChangeEnemyStateNode';
import RmvaEnemyRecoverAllNode from './RmvaEnemyRecoverAllNode';
import RmvaEnemyAppearNode from './RmvaEnemyAppearNode';
import RmvaEnemyTransformNode from './RmvaEnemyTransformNode';
import RmvaShowBattleAnimationNode from './RmvaShowBattleAnimationNode';
import RmvaForceActionNode from './RmvaForceActionNode';
import RmvaChangeMapNameDisplayNode from './RmvaChangeMapNameDisplayNode';
import RmvaChangeTilesetNode from './RmvaChangeTilesetNode';
import RmvaChangeBattleBackNode from './RmvaChangeBattleBackNode';
import {
  RMVA_TEXT_NODE_TYPE,
  RMVA_COMMENT_NODE_TYPE,
  RMVA_SWITCH_NODE_TYPE,
  RMVA_SELF_SWITCH_NODE_TYPE,
  RMVA_VARIABLE_NODE_TYPE,
  RMVA_WAIT_NODE_TYPE,
  RMVA_GOLD_NODE_TYPE,
  RMVA_TRANSFER_NODE_TYPE,
  RMVA_ITEM_NODE_TYPE,
  RMVA_WEAPON_NODE_TYPE,
  RMVA_ARMOR_NODE_TYPE,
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
  RMVA_EXIT_EVENT_NODE_TYPE,
  RMVA_BREAK_LOOP_NODE_TYPE,
  RMVA_GATHER_FOLLOWERS_NODE_TYPE,
  RMVA_STOP_SE_NODE_TYPE,
  RMVA_ABORT_BATTLE_NODE_TYPE,
  RMVA_OPEN_MENU_NODE_TYPE,
  RMVA_OPEN_SAVE_NODE_TYPE,
  RMVA_GAME_OVER_NODE_TYPE,
  RMVA_RETURN_TO_TITLE_NODE_TYPE,
  RMVA_SAVE_BGM_NODE_TYPE,
  RMVA_RESUME_BGM_NODE_TYPE,
  RMVA_TRANSPARENCY_NODE_TYPE,
  RMVA_FADEOUT_SCREEN_NODE_TYPE,
  RMVA_FADEIN_SCREEN_NODE_TYPE,
  RMVA_SCROLL_MAP_NODE_TYPE,
  RMVA_PLAY_MOVIE_NODE_TYPE,
  RMVA_GET_ON_OFF_VEHICLE_NODE_TYPE,
  RMVA_ERASE_EVENT_NODE_TYPE,
  RMVA_SET_VEHICLE_LOCATION_NODE_TYPE,
  RMVA_SET_EVENT_LOCATION_NODE_TYPE,
  RMVA_SHOW_ANIMATION_NODE_TYPE,
  RMVA_SHOW_BALLOON_NODE_TYPE,
  RMVA_CHANGE_PARTY_MEMBER_NODE_TYPE,
  RMVA_CHANGE_BATTLE_BGM_NODE_TYPE,
  RMVA_CHANGE_VICTORY_ME_NODE_TYPE,
  RMVA_CHANGE_SAVE_ACCESS_NODE_TYPE,
  RMVA_CHANGE_MENU_ACCESS_NODE_TYPE,
  RMVA_CHANGE_ENCOUNTER_NODE_TYPE,
  RMVA_CHANGE_FORMATION_ACCESS_NODE_TYPE,
  RMVA_CHANGE_WINDOW_COLOR_NODE_TYPE,
  RMVA_CHANGE_PLAYER_FOLLOWERS_NODE_TYPE,
  RMVA_INPUT_NUMBER_NODE_TYPE,
  RMVA_SELECT_ITEM_NODE_TYPE,
  RMVA_CALL_COMMON_EVENT_NODE_TYPE,
  RMVA_CONTROL_TIMER_NODE_TYPE,
  RMVA_SCROLLING_TEXT_NODE_TYPE,
  RMVA_CHANGE_PARAMETERS_NODE_TYPE,
  RMVA_CHANGE_EQUIPMENT_NODE_TYPE,
  RMVA_CHANGE_NAME_NODE_TYPE,
  RMVA_CHANGE_NICKNAME_NODE_TYPE,
  RMVA_CHANGE_CLASS_NODE_TYPE,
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
} from '../database/eventCoalesce';
import {
  RMVA_IF_NODE_TYPE,
  RMVA_LOOP_NODE_TYPE,
  RMVA_CHOICES_NODE_TYPE,
  RMVA_BATTLE_NODE_TYPE
} from '../database/eventStructural';

/** All rmva event-flow node factories, keyed for stable ordering. */
const RMVA_NODE_FACTORIES: readonly MedotPluginFactory[] = [
  RmvaCommandNode,
  RmvaTextNode,
  RmvaCommentNode,
  RmvaSwitchNode,
  RmvaSelfSwitchNode,
  RmvaVariableNode,
  RmvaWaitNode,
  RmvaGoldNode,
  RmvaTransferNode,
  RmvaItemNode,
  RmvaWeaponNode,
  RmvaArmorNode,
  RmvaLabelNode,
  RmvaJumpNode,
  RmvaShakeNode,
  RmvaChangeHpNode,
  RmvaChangeMpNode,
  RmvaRecoverAllNode,
  RmvaChangeExpNode,
  RmvaChangeLevelNode,
  RmvaChangeStateNode,
  RmvaChangeSkillsNode,
  RmvaNameInputNode,
  RmvaShowPictureNode,
  RmvaRotatePictureNode,
  RmvaErasePictureNode,
  RmvaFadeoutBgmNode,
  RmvaFadeoutBgsNode,
  RmvaTintScreenNode,
  RmvaFlashScreenNode,
  RmvaTintPictureNode,
  RmvaPlayBgmNode,
  RmvaPlayBgsNode,
  RmvaPlayMeNode,
  RmvaPlaySeNode,
  RmvaMoveRouteNode,
  RmvaWeatherNode,
  RmvaParallaxNode,
  RmvaMovePictureNode,
  RmvaActorGraphicNode,
  RmvaVehicleGraphicNode,
  RmvaLocationInfoNode,
  RmvaIfNode,
  RmvaLoopNode,
  RmvaChoicesNode,
  RmvaBattleNode,
  RmvaExitEventNode,
  RmvaBreakLoopNode,
  RmvaGatherFollowersNode,
  RmvaStopSeNode,
  RmvaAbortBattleNode,
  RmvaOpenMenuNode,
  RmvaOpenSaveNode,
  RmvaGameOverNode,
  RmvaReturnToTitleNode,
  RmvaSaveBgmNode,
  RmvaResumeBgmNode,
  RmvaTransparencyNode,
  RmvaFadeoutScreenNode,
  RmvaFadeinScreenNode,
  RmvaScrollMapNode,
  RmvaPlayMovieNode,
  RmvaGetOnOffVehicleNode,
  RmvaEraseEventNode,
  RmvaSetVehicleLocationNode,
  RmvaSetEventLocationNode,
  RmvaShowAnimationNode,
  RmvaShowBalloonNode,
  RmvaChangePartyMemberNode,
  RmvaChangeBattleBgmNode,
  RmvaChangeVictoryMeNode,
  RmvaChangeSaveAccessNode,
  RmvaChangeMenuAccessNode,
  RmvaChangeEncounterNode,
  RmvaChangeFormationAccessNode,
  RmvaChangeWindowColorNode,
  RmvaChangePlayerFollowersNode,
  RmvaInputNumberNode,
  RmvaSelectItemNode,
  RmvaCallCommonEventNode,
  RmvaControlTimerNode,
  RmvaScrollingTextNode,
  RmvaChangeParametersNode,
  RmvaChangeEquipmentNode,
  RmvaChangeNameNode,
  RmvaChangeNicknameNode,
  RmvaChangeClassNode,
  RmvaShopNode,
  RmvaScriptNode,
  RmvaChangeEnemyHpNode,
  RmvaChangeEnemyMpNode,
  RmvaChangeEnemyStateNode,
  RmvaEnemyRecoverAllNode,
  RmvaEnemyAppearNode,
  RmvaEnemyTransformNode,
  RmvaShowBattleAnimationNode,
  RmvaForceActionNode,
  RmvaChangeMapNameDisplayNode,
  RmvaChangeTilesetNode,
  RmvaChangeBattleBackNode
];

/** Node `type`s contributed by rmva-support (for manifest + teardown). */
export const RMVA_NODE_TYPES: readonly string[] = [
  RMVA_COMMAND_NODE_TYPE,
  RMVA_TEXT_NODE_TYPE,
  RMVA_COMMENT_NODE_TYPE,
  RMVA_SWITCH_NODE_TYPE,
  RMVA_SELF_SWITCH_NODE_TYPE,
  RMVA_VARIABLE_NODE_TYPE,
  RMVA_WAIT_NODE_TYPE,
  RMVA_GOLD_NODE_TYPE,
  RMVA_TRANSFER_NODE_TYPE,
  RMVA_ITEM_NODE_TYPE,
  RMVA_WEAPON_NODE_TYPE,
  RMVA_ARMOR_NODE_TYPE,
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
  RMVA_IF_NODE_TYPE,
  RMVA_LOOP_NODE_TYPE,
  RMVA_CHOICES_NODE_TYPE,
  RMVA_BATTLE_NODE_TYPE,
  RMVA_EXIT_EVENT_NODE_TYPE,
  RMVA_BREAK_LOOP_NODE_TYPE,
  RMVA_GATHER_FOLLOWERS_NODE_TYPE,
  RMVA_STOP_SE_NODE_TYPE,
  RMVA_ABORT_BATTLE_NODE_TYPE,
  RMVA_OPEN_MENU_NODE_TYPE,
  RMVA_OPEN_SAVE_NODE_TYPE,
  RMVA_GAME_OVER_NODE_TYPE,
  RMVA_RETURN_TO_TITLE_NODE_TYPE,
  RMVA_SAVE_BGM_NODE_TYPE,
  RMVA_RESUME_BGM_NODE_TYPE,
  RMVA_TRANSPARENCY_NODE_TYPE,
  RMVA_FADEOUT_SCREEN_NODE_TYPE,
  RMVA_FADEIN_SCREEN_NODE_TYPE,
  RMVA_SCROLL_MAP_NODE_TYPE,
  RMVA_PLAY_MOVIE_NODE_TYPE,
  RMVA_GET_ON_OFF_VEHICLE_NODE_TYPE,
  RMVA_ERASE_EVENT_NODE_TYPE,
  RMVA_SET_VEHICLE_LOCATION_NODE_TYPE,
  RMVA_SET_EVENT_LOCATION_NODE_TYPE,
  RMVA_SHOW_ANIMATION_NODE_TYPE,
  RMVA_SHOW_BALLOON_NODE_TYPE,
  RMVA_CHANGE_PARTY_MEMBER_NODE_TYPE,
  RMVA_CHANGE_BATTLE_BGM_NODE_TYPE,
  RMVA_CHANGE_VICTORY_ME_NODE_TYPE,
  RMVA_CHANGE_SAVE_ACCESS_NODE_TYPE,
  RMVA_CHANGE_MENU_ACCESS_NODE_TYPE,
  RMVA_CHANGE_ENCOUNTER_NODE_TYPE,
  RMVA_CHANGE_FORMATION_ACCESS_NODE_TYPE,
  RMVA_CHANGE_WINDOW_COLOR_NODE_TYPE,
  RMVA_CHANGE_PLAYER_FOLLOWERS_NODE_TYPE,
  RMVA_INPUT_NUMBER_NODE_TYPE,
  RMVA_SELECT_ITEM_NODE_TYPE,
  RMVA_CALL_COMMON_EVENT_NODE_TYPE,
  RMVA_CONTROL_TIMER_NODE_TYPE,
  RMVA_SCROLLING_TEXT_NODE_TYPE,
  RMVA_CHANGE_PARAMETERS_NODE_TYPE,
  RMVA_CHANGE_EQUIPMENT_NODE_TYPE,
  RMVA_CHANGE_NAME_NODE_TYPE,
  RMVA_CHANGE_NICKNAME_NODE_TYPE,
  RMVA_CHANGE_CLASS_NODE_TYPE,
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
];

/** Build the `NodeDefinition[]` for the rmva plugin manifest. */
function semanticFactories(): MedotPluginFactory[] {
  return RMVA_NODE_FACTORIES.map(factory => {
    const definition = inspectJSPluginFactory(factory).nodeDefinition;
    const code = definition.type === RMVA_COMMAND_NODE_TYPE ? 0 : commandRunForNode(definition)[0]?.code ?? 0;
    return withSemanticNodeEditor(factory, code);
  });
}

export function rmvaNodeDefinitions(): NodeDefinition[] {
  return semanticFactories().map((factory) => {
    const { metadata, nodeDefinition } = inspectJSPluginFactory(factory);
    return { ...nodeDefinition, get category() { return metadata.category ?? 'action'; }, get name() { return metadata.name; }, get description() { return metadata.description ?? ''; } };
  });
}

/**
 * Register every rmva node factory into the plugin store so `PluginNodeHost` can
 * resolve them and the palette can list them. Idempotent: re-registering the same
 * type overwrites the prior factory.
 */
export function ensureRmvaEventNodesRegistered(pluginId?: string): void {
  const store = usePluginStore();
  for (const factory of semanticFactories()) {
    const { metadata } = inspectJSPluginFactory(factory);
    store.registerJSPluginFactory(metadata.type, factory, pluginId);
  }
}
