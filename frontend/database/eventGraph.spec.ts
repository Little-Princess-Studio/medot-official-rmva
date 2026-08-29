import { describe, expect, it } from 'vitest';
import {
  buildLogicFlow,
  flattenLogicFlow,
  RMVA_COMMAND_NODE_TYPE,
  START_NODE_ID,
  START_NODE_TYPE,
  HANDLE_OUT,
  HANDLE_BODY,
  HANDLE_IN
} from './eventGraph';
import { parseCommandTree, flattenCommandTree } from './eventTree';
import { RICH_COALESCERS } from './eventCoalesce';
import { STRUCTURAL_COALESCERS } from './eventStructural';
import type { RmvaEventCommand } from '../eventCommands';
import type { FlowNode } from '../../../types/event';

function cmd(code: number, indent: number, parameters: unknown[] = []): RmvaEventCommand {
  return { code, indent, parameters };
}

/** Safe accessor for a node's params (Vue Flow types `data` as optional). */
function params(node: FlowNode | undefined): Record<string, unknown> {
  return node?.data?.params ?? {};
}

function ifElseList(): RmvaEventCommand[] {
  return [
    cmd(111, 0, [0, 1, 0]),
    cmd(101, 1, ['then']),
    cmd(411, 0, []),
    cmd(101, 1, ['else']),
    cmd(412, 0, []),
    cmd(0, 0, [])
  ];
}

describe('eventGraph LAYER B — build/flatten', () => {
  it('always emits a Start node feeding the first top-level command', () => {
    const flow = buildLogicFlow(parseCommandTree([cmd(101, 0, ['hi']), cmd(0, 0, [])]));
    const start = flow.nodes.find((n) => n.type === START_NODE_TYPE);
    expect(start?.id).toBe(START_NODE_ID);

    const startEdge = flow.edges.find((e) => e.source === START_NODE_ID && e.sourceHandle === HANDLE_OUT);
    expect(startEdge).toBeDefined();
    const first = flow.nodes.find((n) => n.id === startEdge?.target);
    expect(first?.type).toBe(RMVA_COMMAND_NODE_TYPE);
    expect(params(first).code).toBe(101);
  });

  it('carries each origin command verbatim in data.params.__rmva', () => {
    const source = cmd(355, 2, ['script line']);
    const flow = buildLogicFlow(parseCommandTree([source]));
    const node = flow.nodes.find((n) => n.type === RMVA_COMMAND_NODE_TYPE);
    expect(params(node).__rmva).toBe(source);
  });

  it('nests a block under the parent via a body handle, siblings via out handle', () => {
    const flow = buildLogicFlow(parseCommandTree(ifElseList()));

    // top-level command nodes (excluding start): 111, 411, 412, 0
    const ifNode = flow.nodes.find((n) => params(n).code === 111);
    expect(ifNode).toBeDefined();

    // 111 -> body -> the "then" 101
    const bodyEdge = flow.edges.find((e) => e.source === ifNode?.id && e.sourceHandle === HANDLE_BODY);
    expect(bodyEdge).toBeDefined();
    const thenNode = flow.nodes.find((n) => n.id === bodyEdge?.target);
    expect(params(thenNode).code).toBe(101);
    expect(params(thenNode).__rmva).toMatchObject({ parameters: ['then'] });

    // 111 -> out -> 411 (next sibling)
    const outEdge = flow.edges.find((e) => e.source === ifNode?.id && e.sourceHandle === HANDLE_OUT);
    const elseNode = flow.nodes.find((n) => n.id === outEdge?.target);
    expect(params(elseNode).code).toBe(411);
  });

  it('targets command nodes on the in handle', () => {
    const flow = buildLogicFlow(parseCommandTree([cmd(101, 0, ['x'])]));
    const edge = flow.edges.find((e) => e.source === START_NODE_ID);
    expect(edge?.targetHandle).toBe(HANDLE_IN);
  });

  it('gives every node a unique id and 2D position', () => {
    const flow = buildLogicFlow(parseCommandTree(ifElseList()));
    const ids = flow.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const node of flow.nodes) {
      expect(typeof node.position.x).toBe('number');
      expect(typeof node.position.y).toBe('number');
    }
  });

  // ---- Property: flatten ∘ build === identity on CommandTree ----

  it('round-trips the tree exactly (flatten(build(tree)) === tree)', () => {
    const tree = parseCommandTree(ifElseList());
    expect(flattenLogicFlow(buildLogicFlow(tree))).toEqual(tree);
  });

  it('preserves command references through the graph round-trip', () => {
    const list = ifElseList();
    const tree = parseCommandTree(list);
    const back = flattenLogicFlow(buildLogicFlow(tree));
    // The "then" body command object survives by reference.
    expect(back[0].children[0].command).toBe(list[1]);
  });

  // ---- Full A+B pipeline: byte-identity foundation ----

  it('full pipeline flatten(flatten(build(parse(list)))) === list for fixtures', () => {
    for (const list of [ifElseList(), [cmd(101, 0, ['a']), cmd(401, 0, ['b']), cmd(0, 0, [])]]) {
      const out = flattenCommandTree(flattenLogicFlow(buildLogicFlow(parseCommandTree(list))));
      expect(out).toEqual(list);
    }
  });

  it('full pipeline round-trips random well-formed indent sequences', () => {
    let seed = 0x9e3779b9;
    const rand = (): number => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return ((seed >>> 0) % 1000) / 1000;
    };

    for (let trial = 0; trial < 200; trial += 1) {
      const len = 1 + Math.floor(rand() * 40);
      const list: RmvaEventCommand[] = [];
      let indent = 0;
      for (let i = 0; i < len; i += 1) {
        list.push(cmd(100 + Math.floor(rand() * 50), indent, [rand(), { k: rand() }]));
        const r = rand();
        if (r < 0.3 && indent > 0) indent -= 1 + Math.floor(rand() * indent);
        else if (r < 0.6) indent += 1;
      }
      const out = flattenCommandTree(flattenLogicFlow(buildLogicFlow(parseCommandTree(list))));
      expect(out).toEqual(list);
    }
  });

  it('flattenLogicFlow tolerates an empty/start-only flow', () => {
    expect(flattenLogicFlow({ nodes: [], edges: [] })).toEqual([]);
    expect(
      flattenLogicFlow({
        nodes: [{ id: START_NODE_ID, type: START_NODE_TYPE, position: { x: 0, y: 0 }, data: { type: START_NODE_TYPE, params: {} } }],
        edges: []
      })
    ).toEqual([]);
  });

  // ---- Reachability invariant (mirrors EventLogicEditor.validateFlow) ----
  // Every non-start node must be reachable from the Start node by following ANY
  // outgoing edge. A converted rmva flow must satisfy this so the native editor
  // does not reject it with an "isolated nodes" error on save.
  it('every node in a converted rmva flow is reachable from Start (no isolated nodes)', () => {
    // A page mixing linear + nested structural nodes (if/else, loop, choices).
    const list: RmvaEventCommand[] = [
      cmd(101, 0, ['', 0, 0, 2]),
      cmd(401, 0, ['hi']),
      cmd(111, 0, [0, 1, 0]), // if
      cmd(121, 1, [1, 1, 0]), // then body
      cmd(411, 0, []), // else
      cmd(112, 1, []), // loop in else body
      cmd(101, 2, ['', 0, 0, 2]),
      cmd(401, 2, ['loop text']),
      cmd(113, 2, []), // break
      cmd(413, 1, []), // repeat
      cmd(412, 0, []), // end if
      cmd(102, 0, [['A', 'B'], 1]), // choices
      cmd(402, 0, [0, 'A']),
      cmd(121, 1, [2, 2, 0]),
      cmd(402, 0, [1, 'B']),
      cmd(404, 0, []),
      cmd(0, 0, [])
    ];

    const flow = buildLogicFlow(parseCommandTree(list), RICH_COALESCERS, STRUCTURAL_COALESCERS);

    const reachable = new Set<string>([START_NODE_ID]);
    const queue = [START_NODE_ID];
    while (queue.length > 0) {
      const current = queue.shift();
      if (current === undefined) continue;
      for (const edge of flow.edges) {
        if (edge.source === current && !reachable.has(edge.target)) {
          reachable.add(edge.target);
          queue.push(edge.target);
        }
      }
    }

    const isolated = flow.nodes.filter((node) => !reachable.has(node.id));
    expect(isolated).toEqual([]);
  });
});
