import { describe, expect, it, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import RmvaCommandNode, { RMVA_COMMAND_NODE_TYPE } from './RmvaCommandNode';
import {
  ensureRmvaEventNodesRegistered,
  rmvaNodeDefinitions,
  RMVA_NODE_TYPES
} from './registerRmvaNodes';
import { createPluginMetadataReader } from '@core/plugins/core/jsPluginManifest';
import { usePluginStore } from '@core/store/usePluginStore';
import type { RmvaEventCommand } from '../eventCommands';

const editor = createPluginMetadataReader();

function nodeContext(params: Record<string, unknown>) {
  return { id: 'n1', type: RMVA_COMMAND_NODE_TYPE, params };
}

describe('RmvaCommandNode passthrough node', () => {
  it('declares in/out/body ports matching LAYER B handles', () => {
    const plugin = RmvaCommandNode(editor);
    expect(plugin.metadata.type).toBe(RMVA_COMMAND_NODE_TYPE);
    expect(plugin.metadata.inputs?.map((p) => p.id)).toEqual(['in']);
    expect(plugin.metadata.outputs?.map((p) => p.id)).toEqual(['out', 'body']);
  });

  it('renders a human label, code, and parameter preview (read-only)', () => {
    const command: RmvaEventCommand = { code: 101, indent: 0, parameters: ['Hello'] };
    const container = document.createElement('div');
    RmvaCommandNode(editor).render(container, nodeContext({ __rmva: command }));

    expect(container.textContent).toContain('Show Text');
    expect(container.textContent).toContain('code 101');
    expect(container.textContent).toContain('Hello');
    // No inputs/textareas — passthrough is read-only in Wave 0.
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);
  });

  it('labels unknown codes with a #code fallback', () => {
    const container = document.createElement('div');
    RmvaCommandNode(editor).render(container, nodeContext({ __rmva: { code: 9999, indent: 0, parameters: [] } }));
    expect(container.textContent).toContain('Command #9999');
  });

  it('serialize echoes the origin command unchanged', () => {
    const command: RmvaEventCommand = { code: 122, indent: 1, parameters: [1, 0, 0, 5] };
    const result = RmvaCommandNode(editor).serialize({ __rmva: command });
    expect(result).toEqual({
      opcode: RMVA_COMMAND_NODE_TYPE,
      params: { code: 122, indent: 1, parameters: [1, 0, 0, 5] }
    });
  });

  it('tolerates missing origin bytes without throwing', () => {
    const container = document.createElement('div');
    expect(() => RmvaCommandNode(editor).render(container, nodeContext({ code: 0 }))).not.toThrow();
    expect(RmvaCommandNode(editor).serialize({ code: 7 })).toEqual({
      opcode: RMVA_COMMAND_NODE_TYPE,
      params: { code: 7 }
    });
  });
});

describe('registerRmvaNodes', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('exposes the rmva.command node definition for the manifest', () => {
    const defs = rmvaNodeDefinitions();
    const def = defs.find((d) => d.type === RMVA_COMMAND_NODE_TYPE);
    expect(def).toBeDefined();
    expect(def?.component).toBe('PluginNodeHost');
    expect(RMVA_NODE_TYPES).toContain(RMVA_COMMAND_NODE_TYPE);
  });

  it('registers the factory into the plugin store so PluginNodeHost can resolve it', () => {
    const store = usePluginStore();
    expect(store.getJSPluginFactory(RMVA_COMMAND_NODE_TYPE)).toBeUndefined();
    ensureRmvaEventNodesRegistered();
    expect(store.getJSPluginFactory(RMVA_COMMAND_NODE_TYPE)).toBeTypeOf('function');
  });
});
