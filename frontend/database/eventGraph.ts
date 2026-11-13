/**
 * LAYER B — CommandTree ⇄ Medot LogicFlow (Vue Flow nodes + edges).
 *
 * Turns the nested {@link CommandTree} produced by LAYER A (eventTree.ts) into a
 * Vue Flow graph the native `EventLogicEditor` can render, and back again. The
 * encoding is **structural and code-agnostic**: every command becomes exactly one
 * node, and a node's nested block (its tree children) hangs off a dedicated
 * `body` output handle while the next sibling hangs off an `out` handle. Because
 * child-attribution is positional (a node's children are a node's children, with
 * no semantic inspection of `code`), the transform inverts exactly:
 *
 *     flattenLogicFlow(buildLogicFlow(tree)) deep-equals tree
 *
 * Combined with LAYER A this yields the Wave-0 byte-identity guarantee:
 *
 *     flattenCommandTree(flattenLogicFlow(buildLogicFlow(
 *       parseCommandTree(list)))) deep-equals list
 *
 * Each node carries its origin command verbatim in `data.params.__rmva`, so the
 * export boundary re-emits untouched commands without drift. Semantic coalescing
 * of If/Else/Choices/Loop into single rich nodes (then/else/when ports) is Wave 1
 * and builds on top of this layer without changing the round-trip foundation.
 */

import type { LogicFlow, FlowNode, FlowEdge } from '@core/types/event';
import type { RmvaEventCommand } from '../eventCommands';
import type { CommandTree, CommandTreeNode } from './eventTree';
import { coalescerMap, type RichCoalescer } from './eventCoalesce';
import { structuralMap, type StructuralCoalescer } from './eventStructural';

/** Plugin node `type` for the generic RGSS-command passthrough node. */
export const RMVA_COMMAND_NODE_TYPE = 'rmva.command';
/** Start-node id/type — mirrors the native EventLogicEditor convention. */
export const START_NODE_ID = 'start_node';
export const START_NODE_TYPE = 'start';

/** Target handle every command node receives flow on. */
export const HANDLE_IN = 'in';
/** Source handle for the next sibling in execution order. */
export const HANDLE_OUT = 'out';
/** Source handle for a node's nested block (its tree children). */
export const HANDLE_BODY = 'body';

const COLUMN_WIDTH = 280;
const ROW_HEIGHT = 90;

interface BuildContext {
  nodes: FlowNode[];
  edges: FlowEdge[];
  seq: number;
  coalescers: readonly RichCoalescer[];
  structurals: readonly StructuralCoalescer[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRmvaCommand(value: unknown): value is RmvaEventCommand {
  return (
    isRecord(value) &&
    typeof value.code === 'number' &&
    typeof value.indent === 'number' &&
    Array.isArray(value.parameters)
  );
}

function makeEdge(source: string, sourceHandle: string, target: string, targetHandle: string): FlowEdge {
  return {
    id: `e_${source}:${sourceHandle}->${target}:${targetHandle}`,
    source,
    target,
    sourceHandle,
    targetHandle
  };
}

function createStartNode(): FlowNode {
  return {
    id: START_NODE_ID,
    type: START_NODE_TYPE,
    position: { x: 250, y: 0 },
    label: 'Event Start',
    data: { type: START_NODE_TYPE, params: {} }
  };
}

/** Build a generic passthrough node for one command (Wave-0 behavior). */
function makeCommandNode(command: RmvaEventCommand, id: string, position: { x: number; y: number }): FlowNode {
  return {
    id,
    type: RMVA_COMMAND_NODE_TYPE,
    position,
    label: `#${command.code}`,
    data: {
      type: RMVA_COMMAND_NODE_TYPE,
      params: { __rmva: command, code: command.code, indent: command.indent }
    }
  };
}

function buildSiblings(
  siblings: readonly CommandTreeNode[],
  parentId: string,
  parentHandle: string,
  depth: number,
  ctx: BuildContext
): void {
  let prevId = parentId;
  let prevHandle = parentHandle;
  let index = 0;

  while (index < siblings.length) {
    const id = `rmva_${ctx.seq}`;
    const position = { x: depth * COLUMN_WIDTH + 40, y: ctx.seq * ROW_HEIGHT + ROW_HEIGHT };
    ctx.seq += 1;

    // Try each rich (leaf) coalescer first; the first match folds a sibling run
    // into one editable node and advances past the consumed commands.
    let coalesced = false;
    for (const coalescer of ctx.coalescers) {
      const match = coalescer.match(siblings, index);
      if (match === null) continue;

      const node: FlowNode = {
        id,
        type: coalescer.nodeType,
        position,
        label: coalescer.nodeType,
        data: { type: coalescer.nodeType, params: { ...match.params } }
      };
      ctx.nodes.push(node);
      ctx.edges.push(makeEdge(prevId, prevHandle, id, HANDLE_IN));
      // Rich nodes only match leaf runs (no children), so no body recursion.
      index += match.consumed;
      prevId = id;
      prevHandle = HANDLE_OUT;
      coalesced = true;
      break;
    }
    if (coalesced) continue;

    // Try each structural coalescer: folds a branching construct (e.g. 111/411/
    // 412) into one node whose branch bodies recurse off named handles.
    let structured = false;
    for (const structural of ctx.structurals) {
      const match = structural.matchStructural(siblings, index);
      if (match === null) continue;

      const node: FlowNode = {
        id,
        type: match.nodeType,
        position,
        label: match.nodeType,
        data: { type: match.nodeType, params: { ...match.params } }
      };
      ctx.nodes.push(node);
      ctx.edges.push(makeEdge(prevId, prevHandle, id, HANDLE_IN));

      // Emit each branch body off its own source handle.
      for (const branch of match.branches) {
        buildSiblings(branch.children, id, branch.handle, depth + 1, ctx);
      }

      index += match.consumed;
      prevId = id;
      prevHandle = HANDLE_OUT;
      structured = true;
      break;
    }
    if (structured) continue;

    // Fallback: a generic passthrough node for this single command.
    const sibling = siblings[index];
    const node = makeCommandNode(sibling.command, id, position);
    ctx.nodes.push(node);
    ctx.edges.push(makeEdge(prevId, prevHandle, id, HANDLE_IN));

    if (sibling.children.length > 0) {
      buildSiblings(sibling.children, id, HANDLE_BODY, depth + 1, ctx);
    }

    prevId = id;
    prevHandle = HANDLE_OUT;
    index += 1;
  }
}

/**
 * Build a Vue Flow {@link LogicFlow} from a {@link CommandTree}. The graph always
 * begins with a Start node whose `out` handle feeds the first top-level command.
 *
 * `coalescers` (default `[]` = Wave-0 raw passthrough) fold sibling command runs
 * (e.g. 101+401 Show Text) into single rich nodes; see {@link RichCoalescer}.
 * `structurals` (default `[]`) fold branching constructs (e.g. 111/411/412) into
 * nodes whose branch bodies hang off named handles; see {@link StructuralCoalescer}.
 */
export function buildLogicFlow(
  tree: CommandTree,
  coalescers: readonly RichCoalescer[] = [],
  structurals: readonly StructuralCoalescer[] = []
): LogicFlow {
  const ctx: BuildContext = { nodes: [createStartNode()], edges: [], seq: 0, coalescers, structurals };
  buildSiblings(tree, START_NODE_ID, HANDLE_OUT, 0, ctx);
  return { nodes: ctx.nodes, edges: ctx.edges };
}

function readCommand(node: FlowNode): RmvaEventCommand {
  const params: unknown = node.data?.params;
  if (isRecord(params) && isRmvaCommand(params.__rmva)) {
    return params.__rmva;
  }

  // Fallback for nodes without origin bytes (hand-added/edited in later waves):
  // reconstruct a minimal command from whatever params are present.
  const code = isRecord(params) && typeof params.code === 'number' ? params.code : 0;
  const indent = isRecord(params) && typeof params.indent === 'number' ? params.indent : 0;
  const parameters = isRecord(params) && Array.isArray(params.parameters) ? params.parameters : [];
  return { code, indent, parameters };
}

/**
 * Reconstruct a {@link CommandTree} from a {@link LogicFlow} — the exact inverse
 * of {@link buildLogicFlow}. Walks the `out` sibling chain from the Start node and
 * recurses into each node's `body` handle for nested blocks. `coalescers` /
 * `structurals` (default `[]`) must match those used to build, so rich nodes
 * expand back to their runs and structural nodes back to their branch sequences.
 */
export function flattenLogicFlow(
  flow: LogicFlow,
  coalescers: readonly RichCoalescer[] = [],
  structurals: readonly StructuralCoalescer[] = [],
  onNode?: (nodeId: string, command: RmvaEventCommand) => void,
  implicitEnds = false
): CommandTree {
  const byType = coalescerMap(coalescers);
  const structByType = structuralMap(structurals);
  const nodeById = new Map<string, FlowNode>();
  for (const node of flow.nodes) nodeById.set(node.id, node);

  const edgeBySource = new Map<string, FlowEdge>();
  for (const edge of flow.edges) {
    edgeBySource.set(`${edge.source}\u0000${edge.sourceHandle ?? ''}`, edge);
  }
  const edgeFrom = (id: string, handle: string): FlowEdge | undefined =>
    edgeBySource.get(`${id}\u0000${handle}`);

  /** Expand a single flow node into the command-tree siblings it represents. */
  function expandNode(node: FlowNode, bodyChildren: CommandTreeNode[]): CommandTreeNode[] {
    const nodeType = node.type;
    const params = isRecord(node.data?.params) ? node.data.params : {};

    // Structural (branching) node: read each branch handle's chain and rebuild.
    if (nodeType !== undefined) {
      const structural = structByType.get(nodeType);
      if (structural !== undefined) {
        const branchesByHandle = new Map<string, CommandTreeNode[]>();
        for (const handle of structural.branchHandles) {
          const branchEdge = edgeFrom(node.id, handle);
          branchesByHandle.set(handle, readChain(branchEdge?.target, node.id, handle));
        }
        return structural.expandStructural(params, branchesByHandle);
      }

      // Rich (leaf) node: expand its retained/edited run.
      const coalescer = byType.get(nodeType);
      if (coalescer !== undefined) {
        return coalescer.expand(params).map((command) => ({ command, children: [] }));
      }
    }

    // Generic passthrough node (Wave-0): single command + recursed body children.
    return [{ command: readCommand(node), children: bodyChildren }];
  }

  function readChain(firstNodeId: string | undefined, ownerId?: string, handle = HANDLE_OUT): CommandTreeNode[] {
    const result: CommandTreeNode[] = [];
    const guard = new Set<string>();
    let cursor = firstNodeId;
    let lastId = ownerId;

    while (cursor !== undefined) {
      if (guard.has(cursor)) break; // defensive: never loop on a malformed cycle
      guard.add(cursor);

      const node = nodeById.get(cursor);
      if (node === undefined) break;

      const bodyEdge = edgeFrom(cursor, HANDLE_BODY);
      const children = bodyEdge ? readChain(bodyEdge.target, cursor, HANDLE_BODY) : [];
      const expanded = expandNode(node, children);
      if (expanded[0]) onNode?.(node.id, expanded[0].command);
      result.push(...expanded);
      lastId = cursor;
      handle = HANDLE_OUT;

      cursor = edgeFrom(cursor, HANDLE_OUT)?.target;
    }

    if (implicitEnds && lastId !== undefined) {
      const params = nodeById.get(lastId)?.data?.params;
      const ends = params?.__rmvaEnds;
      const retained = isRecord(ends) ? ends[handle] : undefined;
      if (Array.isArray(retained)) {
        for (const command of retained) if (isRmvaCommand(command)) result.push({ command, children: [] });
      } else if (result[result.length - 1]?.command.code !== 0) {
        const last = result[result.length - 1]?.command;
        const origin = params?.__rmvaHeader;
        const indent = last?.indent ?? (isRmvaCommand(origin) ? origin.indent + 1 : 0);
        result.push({ command: { code: 0, indent, parameters: [] }, children: [] });
      }
    }
    return result;
  }

  const start = flow.nodes.find((node) => node.type === START_NODE_TYPE);
  const entry = start ? edgeFrom(start.id, HANDLE_OUT) : undefined;
  return readChain(entry?.target, start?.id);
}
