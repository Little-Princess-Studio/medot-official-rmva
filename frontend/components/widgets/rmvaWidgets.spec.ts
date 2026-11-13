import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, type App, type Component } from 'vue';

import type { FieldSchema } from '@core/schema/types';
import { clearSchemaWidgets, getSchemaWidget } from '@core/schema/widgetRegistry';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import { registerRmvaSupportPlugin } from '../../index';
import { ensureRmvaDatabaseWidgetsRegistered } from '../../database/registerRmvaWidgets';
import RmvaDamageWidget from './RmvaDamageWidget.vue';
import RmvaDropsWidget from './RmvaDropsWidget.vue';
import RmvaEffectsWidget from './RmvaEffectsWidget.vue';
import RmvaEnemyActionsWidget from './RmvaEnemyActionsWidget.vue';
import RmvaFeaturesWidget from './RmvaFeaturesWidget.vue';
import RmvaJsonWidget from './RmvaJsonWidget.vue';
import RmvaLearningsWidget from './RmvaLearningsWidget.vue';
import RmvaNamedListWidget from './RmvaNamedListWidget.vue';
import RmvaParamsWidget from './RmvaParamsWidget.vue';
import RmvaTermsWidget from './RmvaTermsWidget.vue';
import RmvaToneWidget from './RmvaToneWidget.vue';
import RmvaTroopMembersWidget from './RmvaTroopMembersWidget.vue';
import RmvaTroopPagesWidget from './RmvaTroopPagesWidget.vue';
import RmvaVehicleWidget from './RmvaVehicleWidget.vue';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { schemaRegistry } from '@core/schema/SchemaRegistry';
import SchemaForm from '@core/components/schema/SchemaForm.vue';
import { rmvaSchemas } from '../../schemas/schemas';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const makeField = (name: string, widget: string): FieldSchema => ({
  name,
  label: name,
  type: 'json',
  ui: { widget }
});

const mountWidget = (component: Component, field: FieldSchema, modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);

  const emitted: unknown[] = [];
  const app = createApp({
    components: { Widget: component },
    setup() {
      const handleUpdate = (value: unknown) => {
        emitted.push(value);
      };

      return { field, modelValue, handleUpdate };
    },
    template: '<Widget :field="field" :model-value="modelValue" @update:model-value="handleUpdate" />'
  });

  app.mount(root);
  mountedApps.push(app);
  mountedRoots.push(root);

  return { root, emitted };
};

const visibleText = (root: HTMLElement): string => root.textContent ?? '';

const expectRichText = (root: HTMLElement, samples: readonly string[]): void => {
  const text = visibleText(root);
  expect(text).not.toContain('[object Object]');
  for (const sample of samples) {
    expect(text).toContain(sample);
  }
};

const seedResolverRows = (): void => {
  const store = useDatabaseStore();
  store.setRow('system', '1', {
    id: 1,
    name: 'System',
    elements: [null, 'Physical', 'Fire'],
    skillTypes: [null, 'Magic']
  });
  store.setRow('states', '2', { id: 2, name: 'Poison' });
  store.setRow('skills', '3', { id: 3, name: 'Heal' });
  store.setRow('skills', '8', { id: 8, name: 'Fireball' });
  store.setRow('items', '5', { id: 5, name: 'Potion' });
  store.setRow('enemies', '4', { id: 4, name: 'Slime' });
};

beforeEach(() => {
  setActivePinia(createPinia());
  clearSchemaWidgets();
  pluginRegistry.clear();
  schemaRegistry.clear();
  seedResolverRows();
});

afterEach(() => {
  for (const app of mountedApps.splice(0)) {
    app.unmount();
  }

  for (const root of mountedRoots.splice(0)) {
    root.remove();
  }

  clearSchemaWidgets();
  pluginRegistry.clear();
  schemaRegistry.clear();
});

describe('RMVA semantic database widgets', () => {
  it('rmva.features renders formatted feature chips without emitting', async () => {
    const { root, emitted } = mountWidget(
      RmvaFeaturesWidget,
      makeField('features', 'rmva.features'),
      [{ code: 11, dataId: 2, value: 1.5 }]
    );
    await nextTick();

    expectRichText(root, ['Element Rate', 'Fire', '×150%']);
    expect(emitted).toHaveLength(0);
  });

  it('rmva.damage renders a readable damage line and monospace formula pill', async () => {
    const { root, emitted } = mountWidget(
      RmvaDamageWidget,
      makeField('damage', 'rmva.damage'),
      { type: 1, elementId: 2, formula: 'a.atk * 4', variance: 20, critical: true }
    );
    await nextTick();

    expectRichText(root, ['HP Damage', 'Fire', 'a.atk * 4', 'variance 20%', 'can crit']);
    expect(root.querySelector('.rmva-damage-widget__formula')).not.toBeNull();
    expect(emitted).toHaveLength(0);
  });

  it('rmva.effects renders formatted effect rows', async () => {
    const { root, emitted } = mountWidget(
      RmvaEffectsWidget,
      makeField('effects', 'rmva.effects'),
      [{ code: 21, dataId: 2, value1: 0.8, value2: 0 }]
    );
    await nextTick();

    expectRichText(root, ['Add State', 'Poison', '80%']);
    expect(emitted).toHaveLength(0);
  });

  it('rmva.drops renders formatted drop item rows', async () => {
    const { root, emitted } = mountWidget(
      RmvaDropsWidget,
      makeField('drops', 'rmva.drops'),
      [{ kind: 1, dataId: 5, denominator: 10 }]
    );
    await nextTick();

    expectRichText(root, ['Potion', '1/10']);
    expect(emitted).toHaveLength(0);
  });

  it('rmva.enemyActions renders formatted enemy action rows', async () => {
    const { root, emitted } = mountWidget(
      RmvaEnemyActionsWidget,
      makeField('actions', 'rmva.enemyActions'),
      [{ skillId: 8, conditionType: 1, conditionParam1: 2, conditionParam2: 0, rating: 6 }]
    );
    await nextTick();

    expectRichText(root, ['Fireball', 'rating 6', 'Turn']);
    expect(emitted).toHaveLength(0);
  });

  it('rmva.params renders an eight-parameter grid', async () => {
    const { root, emitted } = mountWidget(
      RmvaParamsWidget,
      makeField('params', 'rmva.params'),
      [100, 50, 20, 15, 18, 12, 22, 10]
    );
    await nextTick();

    expectRichText(root, ['Max HP', '100', 'Attack', '20', 'Luck', '10']);
    expect(emitted).toHaveLength(0);
  });

  it('rmva.learnings renders learning rows with muted notes', async () => {
    const { root, emitted } = mountWidget(
      RmvaLearningsWidget,
      makeField('learnings', 'rmva.learnings'),
      [{ level: 5, skillId: 3, note: 'starter spell' }]
    );
    await nextTick();

    expectRichText(root, ['Lv5', 'Heal', 'starter spell']);
    expect(root.querySelector('.rmva-learnings-widget__note')).not.toBeNull();
    expect(emitted).toHaveLength(0);
  });

  it('rmva.troopMembers renders resolved enemy positions and hidden tags', async () => {
    const { root, emitted } = mountWidget(
      RmvaTroopMembersWidget,
      makeField('members', 'rmva.troopMembers'),
      [{ enemyId: 4, x: 320, y: 180, hidden: true }]
    );
    await nextTick();

    expectRichText(root, ['Slime', '@ (320, 180)', 'hidden']);
    expect(emitted).toHaveLength(0);
  });

  it('rmva.troopPages renders page span and command counts only', async () => {
    const { root, emitted } = mountWidget(
      RmvaTroopPagesWidget,
      makeField('pages', 'rmva.troopPages'),
      [{ condition: {}, span: 1, list: [{ code: 101 }, { code: 0 }] }]
    );
    await nextTick();

    expectRichText(root, ['Page 1', 'span: Turn', '2 commands']);
    expect(emitted).toHaveLength(0);
  });

  it('rmva.namedList renders one-based editable name inputs and skips index zero', async () => {
    const { root, emitted } = mountWidget(
      RmvaNamedListWidget,
      makeField('elements', 'rmva.namedList'),
      [null, 'Physical', 'Fire', '']
    );
    await nextTick();

    // Each non-zero entry is an editable input prefixed by its 1-based index chip.
    const inputs = Array.from(root.querySelectorAll<HTMLInputElement>('input[data-entry-index]'));
    expect(inputs.map((input) => input.value)).toEqual(['Physical', 'Fire', '']);
    expect(inputs[0]?.getAttribute('data-entry-index')).toBe('1');
    // Index 0 is the null placeholder and is never rendered as an entry.
    expect(visibleText(root)).not.toContain('0:');
    expect(emitted).toHaveLength(0);
  });

  it('rmva.terms renders four labeled groups of non-empty terms', async () => {
    const { root, emitted } = mountWidget(
      RmvaTermsWidget,
      makeField('terms', 'rmva.terms'),
      { basic: ['Level', 'HP'], params: ['MHP', 'MMP'], etypes: ['Weapon', 'Shield'], commands: ['Fight', 'Escape'] }
    );
    await nextTick();

    expectRichText(root, ['Basic', 'Level', 'Params', 'MHP', 'Equip Types', 'Weapon', 'Commands', 'Fight']);
    expect(emitted).toHaveLength(0);
  });

  it('rmva.vehicle renders vehicle sprite, BGM, and start coordinates', async () => {
    useProjectStore().project.maps['2'] = {width:30,height:30,tileSize:32,name:'Map 2',formatData:{rmvaMapId:2},layers:[],events:{}};
    const { root, emitted } = mountWidget(
      RmvaVehicleWidget,
      makeField('boat', 'rmva.vehicle'),
      { characterName: 'Vehicle', characterIndex: 0, bgm: { name: 'Airship', volume: 90, pitch: 100 }, startMapId: 2, startX: 12, startY: 8 }
    );
    await nextTick();

    expectRichText(root, ['Vehicle', '0', 'Airship', '90%', '100%', 'Map 2', '(12, 8)']);
    expect(emitted).toHaveLength(0);
  });

  it('rmva.tone renders a clamped color swatch and numeric tone values', async () => {
    const { root, emitted } = mountWidget(
      RmvaToneWidget,
      makeField('tone', 'rmva.tone'),
      { red: 300, green: -20, blue: 128, gray: 64 }
    );
    await nextTick();

    expectRichText(root, ['R 300', 'G -20', 'B 128', 'Gray 64']);
    expect(root.querySelector('.rmva-tone-widget__swatch')).not.toBeNull();
    expect(emitted).toHaveLength(0);
  });

  it('rmva.json renders an editable JSON textarea seeded with pretty JSON', async () => {
    const { root, emitted } = mountWidget(
      RmvaJsonWidget,
      makeField('frames', 'rmva.json'),
      { frames: [{ pattern: 1, duration: 4 }] }
    );
    await nextTick();

    const area = root.querySelector<HTMLTextAreaElement>('.rmva-json-widget__textarea');
    expect(area).not.toBeNull();
    expect(area?.value).toContain('frames');
    expect(area?.value).toContain('pattern');
    expect(area?.value).not.toContain('[object Object]');
    // Editable now (not readOnly), but renders without emitting on mount.
    expect(area?.readOnly).toBe(false);
    expect(emitted).toHaveLength(0);
  });
});

describe('RMVA database widget registration', () => {
  it('ensureRmvaDatabaseWidgetsRegistered registers all semantic widget names', () => {
    ensureRmvaDatabaseWidgetsRegistered();

    expect(getSchemaWidget('rmva.features')).toBeDefined();
    expect(getSchemaWidget('rmva.damage')).toBeDefined();
    expect(getSchemaWidget('rmva.effects')).toBeDefined();
    expect(getSchemaWidget('rmva.drops')).toBeDefined();
    expect(getSchemaWidget('rmva.enemyActions')).toBeDefined();
    expect(getSchemaWidget('rmva.params')).toBeDefined();
    expect(getSchemaWidget('rmva.learnings')).toBeDefined();
    expect(getSchemaWidget('rmva.troopMembers')).toBeDefined();
    expect(getSchemaWidget('rmva.troopPages')).toBeDefined();
    expect(getSchemaWidget('rmva.namedList')).toBeDefined();
    expect(getSchemaWidget('rmva.terms')).toBeDefined();
    expect(getSchemaWidget('rmva.vehicle')).toBeDefined();
    expect(getSchemaWidget('rmva.tone')).toBeDefined();
    expect(getSchemaWidget('rmva.json')).toBeDefined();
    expect(getSchemaWidget('rmva.equips')).toBeDefined();
    expect(getSchemaWidget('rmva.icon')).toBeDefined();
    expect(getSchemaWidget('rmva.face')).toBeDefined();
    expect(getSchemaWidget('rmva.character')).toBeDefined();
    expect(getSchemaWidget('rmva.tilesetNames')).toBeDefined();
    expect(getSchemaWidget('rmva.animationName')).toBeDefined();
  });

  it('registerRmvaSupportPlugin registers RMVA widgets before completing plugin activation', async () => {
    await registerRmvaSupportPlugin();

    expect(getSchemaWidget('rmva.features')).toBeDefined();
    expect(getSchemaWidget('rmva.damage')).toBeDefined();
    expect(getSchemaWidget('rmva.json')).toBeDefined();
  });
});

describe('SchemaForm end-to-end dispatch for RMVA rich fields', () => {
  it('renders a skill row through the real SchemaForm + rmva widgets with no [object]', async () => {
    ensureRmvaDatabaseWidgetsRegistered();

    const skillSchema = rmvaSchemas.find((table) => table.id === 'skills');
    if (!skillSchema) throw new Error('skills schema not found in rmvaSchemas');

    const row: Record<string, unknown> = {
      id: 5,
      name: 'Fire',
      damage: { type: 1, elementId: 2, formula: 'a.mat * 4 - b.mdf * 2', variance: 20, critical: false },
      effects: [{ code: 21, dataId: 2, value1: 0.5, value2: 0 }],
      features: [{ code: 11, dataId: 2, value: 1.5 }]
    };

    const root = document.createElement('div');
    document.body.appendChild(root);
    const app = createApp({
      components: { SchemaForm },
      setup() {
        return { schema: skillSchema, row };
      },
      template: '<SchemaForm :schema="schema" :model-value="row" />'
    });
    app.mount(root);
    mountedApps.push(app);
    mountedRoots.push(root);
    await nextTick();

    const text = visibleText(root);
    // The damage/effects/features fields must render as human-readable text via
    // the registered rmva.* widgets, NOT as raw "[object Object]".
    expect(text).not.toContain('[object Object]');
    expect(text).toContain('a.mat * 4 - b.mdf * 2'); // damage formula
    expect(text).toContain('Add State'); // effect label
    expect(text).toContain('Poison'); // resolved state name (seeded)
    expect(text).toContain('Element Rate'); // feature label
    expect(text).toContain('Fire'); // resolved element name (seeded)
  });
});
