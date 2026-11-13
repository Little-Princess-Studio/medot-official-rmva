import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick, ref } from 'vue';
import type { LogicFlow } from '@core/types/event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PluginNodeHost from '@core/components/nodes/PluginNodeHost.vue';
import { ensureRmvaEventNodesRegistered } from '../nodes/registerRmvaNodes';
import { commandListToFlow } from '../database/eventConvert';
import { importEventCommands, type JsonGraph } from '../eventCommands';
import { i18n } from '@core/i18n';

// PluginNodeHost imports Handle/Position from @vue-flow/core, which needs Vue Flow
// provider context to mount. Stub them to plain elements so we can exercise the
// real plugin-host -> factory -> render path in isolation (this is exactly what
// EventLogicEditor does per node, minus the canvas).
const canvas = vi.hoisted(() => ({ flow: { nodes: [], edges: [] } as LogicFlow }));
vi.mock('@vue-flow/core', () => ({
  useVueFlow: () => ({ nodes: ref(canvas.flow.nodes), edges: ref(canvas.flow.edges), setNodes: (nodes: LogicFlow['nodes']) => { canvas.flow.nodes = nodes; }, setEdges: (edges: LogicFlow['edges']) => { canvas.flow.edges = edges; } }),
  Handle: { name: 'Handle', template: '<div class="vf-handle" />' },
  Position: { Top: 'top', Bottom: 'bottom', Left: 'left', Right: 'right' }
}));

let nextRubyId = 1;
function rubyArray(items: unknown[]): JsonGraph {
  const g = { __class: 'Array', __id: nextRubyId, items };
  nextRubyId += 1;
  return g;
}
function eventCommand(code: number, indent: number, parameters: unknown[]): JsonGraph {
  const g = {
    __class: 'RPG::EventCommand',
    __id: nextRubyId,
    ivars: { '@code': code, '@indent': indent, '@parameters': rubyArray(parameters) }
  };
  nextRubyId += 1;
  return g;
}

describe('RGSS event → native flow editor integration', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    ensureRmvaEventNodesRegistered();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders an imported RGSS command as an rmva.command node through PluginNodeHost', async () => {
    // Every known standalone RGSS command is now richened. Use a deliberately
    // unknown synthetic code to verify the permanent generic fallback instead.
    nextRubyId = 1;
    const list = importEventCommands([
      eventCommand(9999, 0, []),
      eventCommand(0, 0, [])
    ]);
    const flow = commandListToFlow(list);
    canvas.flow = flow;

    // The first command node (after the start node) is synthetic code 9999.
    const node = flow.nodes.find((n) => n.type === 'rmva.command');
    if (node === undefined) throw new Error('expected an rmva.command node');

    // Mount the real PluginNodeHost for that node — it resolves the rmva.command
    // factory from the plugin store and runs the node's render(). PluginNodeHost
    // only reads id/type/data; pass the node surface via `attrs` so we don't have
    // to satisfy Vue Flow's very wide NodeProps type (and avoid any casts).
    const wrapper = mount(PluginNodeHost, {
      attrs: {
        id: node.id,
        type: 'rmva.command',
        data: node.data ?? { type: 'rmva.command', params: {} },
        selected: false,
        connectable: true,
        position: node.position,
        dragging: false
      },
      global: { plugins: [i18n] }
    });

    // Allow onMounted -> nextTick -> mountPlugin -> render to run.
    await nextTick();
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();

    // The node host rendered the rmva.command content: the human label for the
    // synthetic command label plus its raw code.
    expect(wrapper.text()).toContain('Command #9999');
    expect(wrapper.find('button').text()).toContain('Edit parameters');
  });
});
