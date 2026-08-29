import { afterEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { MedotEditorImpl } from '@core/plugins/core/MedotEditorSDK';
import { inspectJSPluginFactory } from '@core/plugins/core/jsPluginManifest';
import type { MedotPluginFactory, NodeContext } from '@core/plugins/types/sdk';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import RmvaSwitchNode from './RmvaSwitchNode';
import RmvaVariableNode from './RmvaVariableNode';
import RmvaChangePartyMemberNode from './RmvaChangePartyMemberNode';
import RmvaItemNode from './RmvaItemNode';
import RmvaChangeSkillsNode from './RmvaChangeSkillsNode';
import RmvaCallCommonEventNode from './RmvaCallCommonEventNode';
import RmvaChangeEnemyStateNode from './RmvaChangeEnemyStateNode';
import RmvaEnemyTransformNode from './RmvaEnemyTransformNode';
import RmvaShowBattleAnimationNode from './RmvaShowBattleAnimationNode';
import RmvaChangeTilesetNode from './RmvaChangeTilesetNode';
import RmvaChangeStateNode from './RmvaChangeStateNode';
import RmvaNameInputNode from './RmvaNameInputNode';
import RmvaShowAnimationNode from './RmvaShowAnimationNode';
import RmvaWeaponNode from './RmvaWeaponNode';
import RmvaArmorNode from './RmvaArmorNode';
import RmvaShopNode from './RmvaShopNode';
import RmvaShowPictureNode from './RmvaShowPictureNode';
import RmvaParallaxNode from './RmvaParallaxNode';
import RmvaChangeBattleBackNode from './RmvaChangeBattleBackNode';
import {
  RMVA_SWITCH_NODE_TYPE,
  RMVA_VARIABLE_NODE_TYPE,
  RMVA_CHANGE_PARTY_MEMBER_NODE_TYPE,
  RMVA_ITEM_NODE_TYPE,
  RMVA_CHANGE_SKILLS_NODE_TYPE,
  RMVA_CALL_COMMON_EVENT_NODE_TYPE,
  RMVA_CHANGE_ENEMY_STATE_NODE_TYPE,
  RMVA_ENEMY_TRANSFORM_NODE_TYPE,
  RMVA_SHOW_BATTLE_ANIMATION_NODE_TYPE,
  RMVA_CHANGE_TILESET_NODE_TYPE,
  RMVA_CHANGE_STATE_NODE_TYPE,
  RMVA_NAME_INPUT_NODE_TYPE,
  RMVA_SHOW_ANIMATION_NODE_TYPE,
  RMVA_WEAPON_NODE_TYPE,
  RMVA_ARMOR_NODE_TYPE,
  RMVA_SHOP_NODE_TYPE,
  RMVA_SHOW_PICTURE_NODE_TYPE,
  RMVA_PARALLAX_NODE_TYPE,
  RMVA_CHANGE_BATTLE_BACK_NODE_TYPE
} from '../database/eventCoalesce';

type ReferenceCategory = {
  readonly factory: MedotPluginFactory;
  readonly type: string;
  readonly key: string;
  readonly seededValue: number;
  readonly missingValue: number;
  readonly option: string;
  readonly params: Record<string, unknown>;
};

const categories: readonly ReferenceCategory[] = [
  { factory: RmvaSwitchNode, type: RMVA_SWITCH_NODE_TYPE, key: 'startId', seededValue: 2, missingValue: 99, option: '2: 剧情完成', params: { startId: 2, endId: 2, value: 0 } },
  { factory: RmvaVariableNode, type: RMVA_VARIABLE_NODE_TYPE, key: 'startId', seededValue: 2, missingValue: 99, option: '2: 金币数', params: { startId: 2, endId: 2, operationType: 0, operandKind: 0, constantValue: 0 } },
  { factory: RmvaChangePartyMemberNode, type: RMVA_CHANGE_PARTY_MEMBER_NODE_TYPE, key: 'actorId', seededValue: 1, missingValue: 99, option: '1: Ralph', params: { actorId: 1, operation: 0, initialize: false } },
  { factory: RmvaItemNode, type: RMVA_ITEM_NODE_TYPE, key: 'dataId', seededValue: 3, missingValue: 99, option: '3: Potion', params: { dataId: 3, operation: 0, operandType: 0, operand: 1 } },
  { factory: RmvaChangeSkillsNode, type: RMVA_CHANGE_SKILLS_NODE_TYPE, key: 'dataId', seededValue: 5, missingValue: 99, option: '5: Fire', params: { actorDesignation: 0, actorId: 1, operation: 0, dataId: 5 } },
  { factory: RmvaCallCommonEventNode, type: RMVA_CALL_COMMON_EVENT_NODE_TYPE, key: 'commonEventId', seededValue: 7, missingValue: 99, option: '7: Heal', params: { commonEventId: 7 } },
  { factory: RmvaChangeEnemyStateNode, type: RMVA_CHANGE_ENEMY_STATE_NODE_TYPE, key: 'stateId', seededValue: 2, missingValue: 99, option: '2: Poison', params: { enemyIndex: 0, operation: 0, stateId: 2 } },
  { factory: RmvaEnemyTransformNode, type: RMVA_ENEMY_TRANSFORM_NODE_TYPE, key: 'newEnemyId', seededValue: 4, missingValue: 99, option: '4: Slime', params: { enemyIndex: 0, newEnemyId: 4 } },
  { factory: RmvaShowBattleAnimationNode, type: RMVA_SHOW_BATTLE_ANIMATION_NODE_TYPE, key: 'animationId', seededValue: 6, missingValue: 99, option: '6: Fire', params: { enemyIndex: 0, animationId: 6 } },
  { factory: RmvaChangeTilesetNode, type: RMVA_CHANGE_TILESET_NODE_TYPE, key: 'tilesetId', seededValue: 8, missingValue: 99, option: '8: Field', params: { tilesetId: 8 } },
  { factory: RmvaChangeStateNode, type: RMVA_CHANGE_STATE_NODE_TYPE, key: 'dataId', seededValue: 2, missingValue: 99, option: '2: Poison', params: { actorDesignation: 0, actorId: 1, operation: 0, dataId: 2 } },
  { factory: RmvaNameInputNode, type: RMVA_NAME_INPUT_NODE_TYPE, key: 'actorId', seededValue: 1, missingValue: 99, option: '1: Ralph', params: { actorId: 1, maxChars: 8 } },
  { factory: RmvaShowAnimationNode, type: RMVA_SHOW_ANIMATION_NODE_TYPE, key: 'animationId', seededValue: 6, missingValue: 99, option: '6: Fire', params: { target: 0, animationId: 6, wait: false } },
  { factory: RmvaWeaponNode, type: RMVA_WEAPON_NODE_TYPE, key: 'dataId', seededValue: 9, missingValue: 99, option: '9: Bronze Sword', params: { dataId: 9, operation: 0, operandType: 0, operand: 1, includeEquip: false } },
  { factory: RmvaArmorNode, type: RMVA_ARMOR_NODE_TYPE, key: 'dataId', seededValue: 10, missingValue: 99, option: '10: Bronze Shield', params: { dataId: 10, operation: 0, operandType: 0, operand: 1, includeEquip: false } }
];

function seedDatabase(): void {
  setActivePinia(createPinia());
  const store = useDatabaseStore();
  store.setRow('actors', '1', { id: '1', name: 'Ralph' });
  store.setRow('items', '3', { id: '3', name: 'Potion' });
  store.setRow('skills', '5', { id: '5', name: 'Fire' });
  store.setRow('states', '2', { id: '2', name: 'Poison' });
  store.setRow('enemies', '4', { id: '4', name: 'Slime' });
  store.setRow('animations', '6', { id: '6', name: 'Fire' });
  store.setRow('tilesets', '8', { id: '8', name: 'Field' });
  store.setRow('weapons', '9', { id: '9', name: 'Bronze Sword' });
  store.setRow('armors', '10', { id: '10', name: 'Bronze Shield' });
  store.setRow('common_events', '7', { id: '7', name: 'Heal' });
  store.database.system = {
    '1': { gameTitle: '', versionId: 1, switches: ['', '剧情完成'], variables: ['', '金币数'] }
  };
}

function renderNode(category: ReferenceCategory, params: Record<string, unknown>, updates: Array<readonly [string, unknown]>): HTMLElement {
  const context: NodeContext = { id: 'node-1', type: category.type, params };
  const editor = new MedotEditorImpl(context, {
    onRefresh: () => undefined,
    onParamUpdate: (key, value) => updates.push([key, value])
  });
  const inspection = inspectJSPluginFactory(category.factory);
  expect(inspection.metadata.type).toBe(category.type);

  const container = document.createElement('div');
  category.factory(editor).render(container, context);
  return container;
}

function pickerInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector('input[list]');
  if (!(input instanceof HTMLInputElement)) throw new Error('expected a picker input');
  return input;
}

function optionValues(container: HTMLElement): string[] {
  return [...container.querySelectorAll('datalist option')]
    .filter((option): option is HTMLOptionElement => option instanceof HTMLOptionElement)
    .map((option) => option.value);
}

afterEach(() => {
  document.body.innerHTML = '';
  setActivePinia(undefined);
});

describe('RMVA node database reference integration', () => {
  for (const category of categories) {
    it(`renders an editable typed picker for ${category.type}`, () => {
      seedDatabase();

      const normalParams = { ...category.params };
      const normal = renderNode(category, normalParams, []);
      expect(optionValues(normal)).toContain(category.option);
      expect(pickerInput(normal).value).toBe(category.option);

      const missingParams = { ...category.params, [category.key]: category.missingValue };
      const missing = renderNode(category, missingParams, []);
      expect(pickerInput(missing).value).toBe(String(category.missingValue));

      setActivePinia(createPinia());
      const empty = renderNode(category, { ...category.params }, []);
      expect(empty.querySelectorAll('datalist option')).toHaveLength(0);
      expect(pickerInput(empty).disabled).toBe(false);

      seedDatabase();
      const editedParams = { ...category.params };
      const updates: Array<readonly [string, unknown]> = [];
      const edited = renderNode(category, editedParams, updates);
      const input = pickerInput(edited);
      input.value = String(category.missingValue);
      input.dispatchEvent(new Event('input'));

      expect(editedParams[category.key]).toBe(category.missingValue);
      expect(typeof editedParams[category.key]).toBe('number');
      expect(editedParams.__rmvaDirty).toBe(true);
      expect(updates).toContainEqual([category.key, category.missingValue]);
      expect(updates).toContainEqual(['__rmvaDirty', true]);
    });
  }

  it('uses a typed database picker for each shop good and refreshes after type changes', () => {
    const tableCases = [
      { goodsType: 0, itemId: 3, option: '3: Potion' },
      { goodsType: 1, itemId: 9, option: '9: Bronze Sword' },
      { goodsType: 2, itemId: 10, option: '10: Bronze Shield' }
    ];

    for (const tableCase of tableCases) {
      seedDatabase();
      const params: Record<string, unknown> = {
        goods: [{ goodsType: tableCase.goodsType, itemId: tableCase.itemId, priceType: 0, price: 0 }],
        purchaseOnly: false
      };
      const updates: Array<readonly [string, unknown]> = [];
      let refreshes = 0;
      const context: NodeContext = { id: 'node-1', type: RMVA_SHOP_NODE_TYPE, params };
      const editor = new MedotEditorImpl(context, {
        onRefresh: () => { refreshes += 1; },
        onParamUpdate: (key, value) => updates.push([key, value])
      });
      const container = document.createElement('div');
      RmvaShopNode(editor).render(container, context);

      expect(optionValues(container)).toContain(tableCase.option);
      expect(pickerInput(container).value).toBe(tableCase.option);

      const missingParams: Record<string, unknown> = {
        goods: [{ goodsType: tableCase.goodsType, itemId: 99, priceType: 0, price: 0 }],
        purchaseOnly: false
      };
      const missingContext: NodeContext = { id: 'node-2', type: RMVA_SHOP_NODE_TYPE, params: missingParams };
      const missingContainer = document.createElement('div');
      RmvaShopNode(new MedotEditorImpl(missingContext, { onRefresh: () => undefined, onParamUpdate: () => undefined })).render(missingContainer, missingContext);
      expect(pickerInput(missingContainer).value).toBe('99');

      setActivePinia(createPinia());
      const emptyContainer = document.createElement('div');
      RmvaShopNode(new MedotEditorImpl(context, { onRefresh: () => undefined, onParamUpdate: () => undefined })).render(emptyContainer, context);
      expect(emptyContainer.querySelectorAll('datalist option')).toHaveLength(0);
      expect(pickerInput(emptyContainer).disabled).toBe(false);

      seedDatabase();
      const input = pickerInput(container);
      input.value = '99';
      input.dispatchEvent(new Event('input'));
      expect(params.goods).toEqual([{ goodsType: tableCase.goodsType, itemId: 99, priceType: 0, price: 0 }]);
      expect(params.__rmvaDirty).toBe(true);
      expect(updates).toContainEqual(['goods', [{ goodsType: tableCase.goodsType, itemId: 99, priceType: 0, price: 0 }]]);
      expect(updates).toContainEqual(['__rmvaDirty', true]);

      const selects = container.querySelectorAll('select');
      const typeSelect = selects[1];
      if (!(typeSelect instanceof HTMLSelectElement)) throw new Error('expected a goods type select');
      typeSelect.value = String(tableCase.goodsType);
      typeSelect.dispatchEvent(new Event('change'));
      expect(refreshes).toBe(1);
    }
  });

  it('uses asset pickers for picture, parallax, and battle backgrounds', () => {
    seedDatabase();
    const categories: readonly { readonly factory: MedotPluginFactory; readonly type: string; readonly params: Record<string, unknown> }[] = [
      { factory: RmvaShowPictureNode, type: RMVA_SHOW_PICTURE_NODE_TYPE, params: { pictureId: 1, name: 'Picture', origin: 0, designation: 0, x: 0, y: 0, zoomX: 100, zoomY: 100, opacity: 255, blend: 0 } },
      { factory: RmvaParallaxNode, type: RMVA_PARALLAX_NODE_TYPE, params: { name: 'Parallax', loopX: false, loopY: false, scrollX: 0, scrollY: 0 } },
      { factory: RmvaChangeBattleBackNode, type: RMVA_CHANGE_BATTLE_BACK_NODE_TYPE, params: { battleback1Name: 'Floor', battleback2Name: 'Wall' } }
    ];

    for (const category of categories) {
      const context: NodeContext = { id: 'node-asset', type: category.type, params: category.params };
      const editor = new MedotEditorImpl(context, { onRefresh: () => undefined, onParamUpdate: () => undefined });
      expect(inspectJSPluginFactory(category.factory).metadata.type).toBe(category.type);

      const container = document.createElement('div');
      category.factory(editor).render(container, context);

      const expectedPickers = category.type === RMVA_CHANGE_BATTLE_BACK_NODE_TYPE ? 2 : 1;
      expect(container.querySelectorAll('input[list]')).toHaveLength(expectedPickers);
    }
  });
});
