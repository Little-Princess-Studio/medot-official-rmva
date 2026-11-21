import type { FlowEdge, FlowNode, LogicFlow } from '@core/types/event';
import type { NodeDefinition } from '@core/plugins/types';
import { exportEventCommands, type RmvaEventCommand } from '../eventCommands';
import { commandDefinition } from './commandEditing/definition';
import { commandRunForNode } from './commandEditing/insertion';
import { editCommand, replaceCommandRun } from './commandEditing/sequenceEditing';
import type { CommandField } from './commandEditing/types';
import { commandListToFlow, flowToCommandProjection } from './eventConvert';
import { HANDLE_BODY, HANDLE_IN, HANDLE_OUT, RMVA_COMMAND_NODE_TYPE, START_NODE_ID } from './eventGraph';
import { BATTLE_ESCAPE_HANDLE, BATTLE_LOSE_HANDLE, BATTLE_WIN_HANDLE, CANCEL_HANDLE, IF_ELSE_HANDLE, IF_THEN_HANDLE, LOOP_BODY_HANDLE, MAX_CHOICES, WHEN_HANDLES } from './eventStructural';

export const MAX_RMVA_GRAPH_COMMANDS = 32;
const MAX_NODES = 2048;
const MAX_DEPTH = 24;
const MAX_TEXT = 4096;
const MAX_LINES = 64;
const idPattern = /^[a-zA-Z0-9_.:-]{1,160}$/;
type Point = { x: number; y: number };
type FieldEdit = { index: number; value: string | number | boolean };
export type RmvaGraphCommand =
  | { kind: 'createNode'; nodeId: string; nodeType: string; position: Point }
  | { kind: 'deleteNode'; nodeId: string }
  | { kind: 'setPosition'; nodeId: string; position: Point }
  | { kind: 'updateParams'; nodeId: string; fields?: FieldEdit[]; text?: string }
  | { kind: 'setElse'; nodeId: string; enabled: boolean }
  | { kind: 'setChoices'; nodeId: string; labels: string[]; cancel: number }
  | { kind: 'setBattleResults'; nodeId: string; win: boolean; escape: boolean; lose: boolean }
  | { kind: 'connect'; edgeId: string; source: string; sourceHandle: string; target: string }
  | { kind: 'disconnect'; edgeId: string };

type Params = Record<string, unknown>;
export type RmvaGraphReferences = (source: string, id: number) => boolean;
const record = (value: unknown): value is Params => !!value && typeof value === 'object' && !Array.isArray(value);
const invalid = (reason: string): never => { throw new Error(`Invalid VX Ace event graph: ${reason}`); };
const key = (id: string, handle: string) => `${id}\u0000${handle}`;
const paramsOf = (node: FlowNode): Params => node.data?.params ?? invalid(`Missing params on ${node.id}`);
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const commandValue = (value: unknown): value is RmvaEventCommand => record(value) && Number.isSafeInteger(value.code)
  && Number.isSafeInteger(value.indent) && Array.isArray(value.parameters);
const shiftRow = (row: RmvaEventCommand, delta: number): RmvaEventCommand => ({ ...row, indent: row.indent + delta,
  ...(row.__rmvaContinuations ? { __rmvaContinuations: row.__rmvaContinuations.map(next => shiftRow(next, delta)) } : {}) });

/** These are the handles the converter can actually emit, not every UI handle. */
export function rmvaGraphOutputs(node: FlowNode): string[] {
  const p = paramsOf(node);
  switch (node.type) {
    case 'rmva.if': return [HANDLE_OUT, IF_THEN_HANDLE, ...(p.hasElse === true ? [IF_ELSE_HANDLE] : [])];
    case 'rmva.loop': return [HANDLE_OUT, LOOP_BODY_HANDLE];
    case 'rmva.choices': return [HANDLE_OUT, ...WHEN_HANDLES.slice(0, Array.isArray(p.__rmvaWhens) ? p.__rmvaWhens.length : 0), ...(p.hasCancel === true ? [CANCEL_HANDLE] : [])];
    case 'rmva.battle': return [HANDLE_OUT, ...(p.hasWin === true ? [BATTLE_WIN_HANDLE] : []), ...(p.hasEscape === true ? [BATTLE_ESCAPE_HANDLE] : []), ...(p.hasLose === true ? [BATTLE_LOSE_HANDLE] : [])];
    case RMVA_COMMAND_NODE_TYPE: return [HANDLE_OUT, HANDLE_BODY];
    default: return [HANDLE_OUT];
  }
}

function origin(node: FlowNode): RmvaEventCommand | undefined {
  const p = paramsOf(node);
  const value = p.__rmvaHeader ?? (Array.isArray(p.__rmvaRun) ? p.__rmvaRun[0] : p.__rmva);
  return commandValue(value) ? value : undefined;
}

function topology(flow: LogicFlow) {
  if (!Array.isArray(flow.nodes) || !Array.isArray(flow.edges) || flow.nodes.length > MAX_NODES || flow.edges.length > MAX_NODES) invalid('Page exceeds the graph size limit');
  const nodes = new Map(flow.nodes.map(node => [node.id, node]));
  if (nodes.size !== flow.nodes.length || nodes.get(START_NODE_ID)?.type !== 'start' || flow.nodes.some(node => node.children || (node.id !== START_NODE_ID && node.type === 'start'))) invalid('Expected a flat RMVA graph with exactly one start');
  const edges = new Map<string, FlowEdge>();
  const incoming = new Set<string>();
  const edgeIds = new Set<string>();
  for (const edge of flow.edges) {
    const source = nodes.get(edge.source);
    const handle = edge.sourceHandle;
    if (!source || !nodes.has(edge.target) || edge.target === START_NODE_ID || edge.targetHandle !== HANDLE_IN || !handle || !rmvaGraphOutputs(source).includes(handle)
      || edges.has(key(edge.source, handle)) || incoming.has(edge.target) || edgeIds.has(edge.id)) invalid(`Invalid or occupied handle on edge ${edge.id}`);
    edges.set(key(edge.source, handle ?? ''), edge);
    incoming.add(edge.target);
    edgeIds.add(edge.id);
  }
  const depthById = new Map<string, number>([[START_NODE_ID, 0]]);
  const chainTails = new Map<string, { node: FlowNode; handle: string; depth: number }>();
  const loopMembers = new Set<string>();
  const visit = (owner: FlowNode, firstHandle: string, depth: number, inLoop: boolean): void => {
    if (depth > MAX_DEPTH) invalid('Branch nesting is too deep');
    let tail = owner;
    let handle = firstHandle;
    let edge: FlowEdge | undefined;
    while ((edge = edges.get(key(tail.id, handle)))) {
      const node = nodes.get(edge.target) ?? invalid('Missing edge target');
      if (depthById.has(node.id)) invalid('Cycle or shared native command');
      depthById.set(node.id, depth);
      if (inLoop) loopMembers.add(node.id);
      for (const branch of rmvaGraphOutputs(node).filter(port => port !== HANDLE_OUT)) {
        if (branch !== HANDLE_BODY || edges.has(key(node.id, branch))) visit(node, branch, depth + 1, inLoop || branch === LOOP_BODY_HANDLE);
      }
      handle = HANDLE_OUT;
      tail = node;
    }
    chainTails.set(key(owner.id, firstHandle), { node: tail, handle, depth });
  };
  visit(nodes.get(START_NODE_ID) ?? invalid('Missing start'), HANDLE_OUT, 0, false);
  if (depthById.size !== nodes.size) invalid('Batch leaves a detached node or a cycle');
  return { nodes, edges, depthById, chainTails, loopMembers };
}

/** Detect converter fallbacks, lost branches, accidental run folding, and reordered rows. */
export function readRmvaGraphProjection(flow: LogicFlow) {
  topology(flow);
  const native = flowToCommandProjection(flow);
  if (native.nodeCommandIndices.size !== flow.nodes.length - 1) invalid('A graph node did not emit a native command');
  const rebuilt = commandListToFlow(native.commands);
  const check = flowToCommandProjection(rebuilt);
  const signature = (graph: LogicFlow, projected: typeof native) => ({
    nodes: graph.nodes.map(node => [projected.nodeCommandIndices.get(node.id) ?? -1, node.type]).sort((a,b) => Number(a[0]) - Number(b[0])),
    edges: graph.edges.map(edge => `${projected.nodeCommandIndices.get(edge.source) ?? -1}:${edge.sourceHandle}:${projected.nodeCommandIndices.get(edge.target) ?? -1}`).sort()
  });
  if (JSON.stringify(signature(flow, native)) !== JSON.stringify(signature(rebuilt, check))
    || JSON.stringify(exportEventCommands(native.commands)) !== JSON.stringify(exportEventCommands(check.commands))) invalid('Re-import would change the native rows or branch layout');
  return native;
}

function nodeFromRun(run: readonly RmvaEventCommand[], type: string): FlowNode {
  const { nodes, edges } = commandListToFlow(run);
  const node = nodes.find(candidate => candidate.type === type);
  if (!node || nodes.length !== 2 || edges.length !== 1) return invalid(`${type} cannot be constructed as one lossless native command`);
  return node;
}

function nativeChoiceArray(run: readonly RmvaEventCommand[]): readonly RmvaEventCommand[] {
  const first = run[0];
  const labels = first?.parameters[0];
  // The native bridge expects a tagged nested array; a bare nested JS array
  // is used for the transport structure, not for Ruby parameter values.
  return first?.code === 102 && Array.isArray(labels)
    ? [editCommand(first, [{ __class: 'Array', items: labels }, ...first.parameters.slice(1)]), ...run.slice(1)] : run;
}

export function rmvaGraphCatalog(definitions: readonly NodeDefinition[]) {
  return new Map(definitions.flatMap(definition => {
    if (definition.type === RMVA_COMMAND_NODE_TYPE) return [];
    const run = nativeChoiceArray(commandRunForNode(definition));
    const first = run[0];
    if (!first) return [];
    try {
      const node = nodeFromRun(run, definition.type);
      return [[definition.type, { node, name: definition.name, code: first.code, defaults: first.parameters }] as const];
    } catch { return []; }
  }));
}

function editableFields(command: RmvaEventCommand): readonly CommandField[] {
  return commandDefinition(command, 'en').fields.filter(field => ['number', 'select', 'reference', 'text', 'resource'].includes(field.kind)
    && !(command.code === 102 && field.index === 1) && !(command.code === 301 && field.index >= 2));
}

export function rmvaGraphNodeSummary(node: FlowNode, command: RmvaEventCommand | undefined) {
  const text = paramsOf(node).text;
  return { id: node.id, type: node.type, position: node.position, outputs: rmvaGraphOutputs(node), code: command?.code,
    fields: command && node.type !== RMVA_COMMAND_NODE_TYPE ? editableFields(command).map(field => {
      const value = command.parameters[field.index];
      return { ...field, value: typeof value === 'string' ? value.slice(0, 512) : typeof value === 'boolean' || typeof value === 'number' ? value : null };
    }) : [],
    multiline: command && [101, 105, 108].includes(command.code) ? { preview: typeof text === 'string' ? text.slice(0, 512) : '' } : undefined,
    branches: node.type === 'rmva.choices' && command ? { labels: choiceLabels(command).map(label => String(label).slice(0,255)), cancel: command.parameters[1] } : undefined };
}

function choiceLabels(command: RmvaEventCommand): unknown[] {
  const labels = command.parameters[0];
  return Array.isArray(labels) ? labels : record(labels) && labels.__class === 'Array' && Array.isArray(labels.items) ? labels.items : [];
}

function checkField(field: CommandField, value: unknown, references: RmvaGraphReferences): boolean {
  switch (field.kind) {
    case 'text': return typeof value === 'string' && value.length <= MAX_TEXT;
    case 'resource': return typeof value === 'string' && value.length <= 255 && !/[/\\]/.test(value) && value !== '.' && value !== '..'
      && [...value].every(character => character.charCodeAt(0) >= 32);
    case 'number': return typeof value === 'number' && Number.isSafeInteger(value) && value >= (field.min ?? -2147483648) && value <= (field.max ?? 2147483647);
    case 'select': return field.options.some(option => option.value === value);
    case 'reference': return field.specials?.some(option => option.value === value) === true || (typeof value === 'number' && Number.isSafeInteger(value) && references(field.source, value));
    default: return false;
  }
}

function setParams(node: FlowNode, run: readonly RmvaEventCommand[]): void {
  const next = paramsOf(nodeFromRun(run, node.type ?? ''));
  // Native row editing updates the origin and re-coalesces it. Never set a dirty
  // flag on retained structural params or regenerate unrelated origin bytes.
  if (node.data) node.data.params = { ...next, __rmvaEnds: paramsOf(node).__rmvaEnds };
}

function isolatedRun(node: FlowNode): RmvaEventCommand[] {
  const clone = copy(node);
  delete paramsOf(clone).__rmvaEnds;
  return flowToCommandProjection({ nodes: [{ id: START_NODE_ID, type: 'start', position: { x: 0, y: 0 }, data: { type: 'start', params: { __rmvaEnds: { out: [] } } } }, clone],
    edges: [{ id: 'isolated', source: START_NODE_ID, sourceHandle: HANDLE_OUT, target: node.id, targetHandle: HANDLE_IN }] }).commands
    .filter(row => row.code !== 0);
}

function reviseParams(node: FlowNode, changes: Extract<RmvaGraphCommand, { kind: 'updateParams' }>, references: RmvaGraphReferences): void {
  const run = isolatedRun(node);
  const header = run[0];
  if (!header || (changes.fields === undefined && changes.text === undefined)) return invalid('Missing parameter edits');
  let values = [...header.parameters];
  const seen = new Set<number>();
  if (changes.fields !== undefined && (!Array.isArray(changes.fields) || !changes.fields.length || changes.fields.length > 16)) invalid('Invalid native field list');
  for (const change of changes.fields ?? []) {
    if (!record(change) || !Number.isSafeInteger(change.index) || seen.has(change.index)) invalid('Duplicate or invalid native field index');
    const draft = { ...header, parameters: values };
    const field = editableFields(draft).find(candidate => candidate.index === change.index);
    if (!field || !checkField(field, change.value, references)) invalid(`Invalid native parameter ${header.code}[${change.index}]`);
    seen.add(change.index);
    const definition = commandDefinition(draft, 'en');
    if (definition.change && values[change.index] !== change.value) values = definition.change(values, change.index, change.value);
    else values[change.index] = change.value;
  }
  // Discriminator edits may change the shape or defaults of other native fields.
  const final = { ...header, parameters: values };
  const fields = editableFields(final);
  if ([...seen].some(index => !fields.some(field => field.index === index))
    || fields.some(field => final.parameters[field.index] !== header.parameters[field.index] && !checkField(field, final.parameters[field.index], references))) invalid('Parameter edits do not match the resulting native command fields');
  if (header.code === 121 && (seen.has(0) || seen.has(1)) && Number(values[0]) > Number(values[1])) invalid('Switch range is reversed');
  if (header.code === 122 && (seen.has(0) || seen.has(1)) && Number(values[0]) > Number(values[1])) invalid('Variable range is reversed');
  const text = changes.text;
  if (text !== undefined && (typeof text !== 'string' || text.length > MAX_TEXT || text.split('\n').length > MAX_LINES || ![101, 105, 108].includes(header.code) || (header.code === 108 && seen.has(0)))) invalid('Invalid multiline edit');
  const next = seen.size ? replaceCommandRun(run, 0, values) : [...run];
  if (text !== undefined) {
    const continuation = header.code === 101 ? 401 : header.code === 105 ? 405 : 408;
    const lines = text.split('\n');
    if (header.code === 108) next[0] = editCommand(next[0], [lines.shift() ?? '', ...next[0].parameters.slice(1)]);
    next.splice(1, next.length - 1, ...lines.map((line, i) => {
      const retained = run[i + 1];
      const row = retained ?? { code: continuation, indent: header.indent, parameters: [] };
      return row.parameters[0] === line ? row : editCommand(row, [line, ...row.parameters.slice(1)]);
    }));
  }
  setParams(node, next);
}

function reviseBranches(node: FlowNode, command: Extract<RmvaGraphCommand, { kind: 'setElse' | 'setChoices' | 'setBattleResults' }>): void {
  const run = isolatedRun(node);
  const header = run[0];
  if (!header) return invalid('Missing native branch header');
  const marker = (code: number, parameters: unknown[] = []): RmvaEventCommand => ({ code, indent: header.indent, parameters });
  const retained = (code: number) => run.find(row => row.code === code) ?? marker(code);
  if (command.kind === 'setElse' && header.code === 111 && typeof command.enabled === 'boolean') {
    setParams(node, [header, ...(command.enabled ? [retained(411)] : []), retained(412)]);
  } else if (command.kind === 'setChoices' && header.code === 102 && Array.isArray(command.labels) && command.labels.length >= 1 && command.labels.length <= MAX_CHOICES
    && command.labels.every(label => typeof label === 'string' && label.trim().length > 0 && label.length <= 255)
    && Number.isSafeInteger(command.cancel) && command.cancel >= 0 && (command.cancel <= command.labels.length || command.cancel === 5)) {
    const whens = run.filter(row => row.code === 402);
    const collection = header.parameters[0];
    if (record(collection) && '__ref' in collection) invalid('Cannot replace shared choice labels by reference');
    const labels = { ...(record(collection) ? collection : {}), __class: 'Array', items: [...command.labels] };
    setParams(node, [editCommand(header, [labels, command.cancel, ...header.parameters.slice(2)]), ...command.labels.map((label, i) => {
      const row = whens[i];
      return row ? row.parameters[0] === i && row.parameters[1] === label ? row : editCommand(row, [i, label, ...row.parameters.slice(2)]) : marker(402, [i, label]);
    }), ...(command.cancel === 5 ? [retained(403)] : []), retained(404)]);
  } else if (command.kind === 'setBattleResults' && header.code === 301 && [command.win, command.escape, command.lose].every(value => typeof value === 'boolean')) {
    const parameters = [...header.parameters];
    parameters[2] = command.escape;
    parameters[3] = command.lose;
    setParams(node, [editCommand(header, parameters), ...(command.win ? [retained(601)] : []), ...(command.escape ? [retained(602)] : []),
      ...(command.lose ? [retained(603)] : []), ...(command.win || command.escape || command.lose ? [retained(604)] : [])]);
  } else invalid('Invalid branch configuration');
}

function updateIndent(node: FlowNode, depth: number): void {
  const source = origin(node);
  if (!source) return invalid(`Missing retained native command for ${node.id}`);
  if (source.indent === depth) return;
  if (node.type === RMVA_COMMAND_NODE_TYPE) invalid(`Cannot move opaque command ${node.id} across native indentation levels`);
  const p = paramsOf(node);
  // All origin rows owned by one rich node are siblings. The converter walks
  // the separate branch edges and emits their body rows independently.
  for (const [field, value] of Object.entries(p)) {
    if (!field.startsWith('__rmva') || field === '__rmvaEnds') continue;
    if (commandValue(value)) p[field] = shiftRow(value, depth - source.indent);
    else if (Array.isArray(value) && value.every(commandValue)) p[field] = value.map(row => shiftRow(row, depth - source.indent));
  }
}

export function applyRmvaGraphCommands(input: LogicFlow, commands: readonly RmvaGraphCommand[], catalog: ReturnType<typeof rmvaGraphCatalog>, references: RmvaGraphReferences): LogicFlow {
  if (!Array.isArray(commands) || commands.length < 1 || commands.length > MAX_RMVA_GRAPH_COMMANDS) invalid('Expected 1–32 graph commands');
  const flow = copy(input);
  const before = topology(flow);
  const nativeBefore = readRmvaGraphProjection(flow);
  for (const node of flow.nodes) {
    if (node.type === 'start') continue;
    const original = nativeBefore.commands[nativeBefore.nodeCommandIndices.get(node.id) ?? -1];
    if (original?.indent !== before.depthById.get(node.id)) invalid(`Native command indentation does not match ${node.id}`);
    if (!origin(node)) {
      if (node.type === RMVA_COMMAND_NODE_TYPE) invalid('Opaque command has no retained native row');
      // The manual palette can save genuine rich nodes without retained rows.
      // Seed their origin from the same expansion that produced the saved list.
      setParams(node, isolatedRun(node));
    }
  }
  const originalEnds = new Map([...before.chainTails].map(([chain, { node, handle }]): [string, RmvaEventCommand[]] => {
    const ends = paramsOf(node).__rmvaEnds;
    const rows = record(ends) ? ends[handle] : undefined;
    if (Array.isArray(rows) && rows.every(commandValue)) return [chain, rows];
    // Match the converter's implicit end rule for graphs saved by the manual
    // palette before a retained per-chain end was captured.
    const header = paramsOf(node).__rmvaHeader;
    const indent = handle === HANDLE_OUT && node.id !== START_NODE_ID ? origin(node)?.indent ?? 0 : commandValue(header) ? header.indent + 1 : 0;
    return [chain, [{ code: 0, indent, parameters: [] }]];
  }));
  const nodes = new Map(before.nodes);
  for (const command of commands) {
    if (!record(command)) invalid('Invalid graph command');
    const nodeId = 'nodeId' in command ? command.nodeId : null;
    if (nodeId !== null && (typeof nodeId !== 'string' || !idPattern.test(nodeId))) invalid('Invalid node ID');
    const node = nodeId === null ? undefined : nodes.get(nodeId);
    const editable = () => node && node.type !== 'start' && node.type !== RMVA_COMMAND_NODE_TYPE ? node : invalid(`Expected an editable native node: ${nodeId}`);
    const position = (value: Point): Point => record(value) && typeof value.x === 'number' && Number.isFinite(value.x) && typeof value.y === 'number' && Number.isFinite(value.y)
      ? { x: value.x, y: value.y } : invalid('Invalid node position');
    switch (command.kind) {
      case 'createNode': {
        if (node || before.nodes.has(command.nodeId) || command.nodeId === START_NODE_ID) invalid('Node ID is already reserved');
        const definition = catalog.get(command.nodeType) ?? invalid(`Unknown or read-only RMVA node type ${command.nodeType}`);
        const created = { ...copy(definition.node), id: command.nodeId, position: position(command.position), label: definition.node.type };
        nodes.set(created.id, created);
        break;
      }
      case 'deleteNode': {
        const removed = editable();
        nodes.delete(removed.id);
        flow.edges = flow.edges.filter(edge => edge.source !== removed.id && edge.target !== removed.id);
        break;
      }
      case 'setPosition': (node ?? invalid('Missing node')).position = position(command.position); break;
      case 'updateParams': reviseParams(editable(), command, references); break;
      case 'setElse': case 'setChoices': case 'setBattleResults': reviseBranches(editable(), command); break;
      case 'connect': {
        if (typeof command.edgeId !== 'string' || !idPattern.test(command.edgeId) || flow.edges.some(edge => edge.id === command.edgeId)
          || !nodes.has(command.source) || !nodes.has(command.target) || typeof command.sourceHandle !== 'string' || command.target === START_NODE_ID) invalid('Invalid native edge');
        flow.edges.push({ id: command.edgeId, source: command.source, target: command.target, sourceHandle: command.sourceHandle, targetHandle: HANDLE_IN });
        break;
      }
      case 'disconnect': {
        const index = flow.edges.findIndex(edge => edge.id === command.edgeId);
        if (index < 0) invalid('Edge does not exist');
        flow.edges.splice(index, 1);
        break;
      }
      default: invalid('Unknown graph command');
    }
  }
  flow.nodes = [...nodes.values()];
  const after = topology(flow);
  for (const node of flow.nodes) {
    if (node.type !== 'start') {
      updateIndent(node, after.depthById.get(node.id) ?? invalid('Missing native depth'));
      if (origin(node)?.code === 113 && !after.loopMembers.has(node.id) && (!before.nodes.has(node.id) || before.loopMembers.has(node.id))) invalid('Break Loop requires an enclosing loop');
      if (node.type === RMVA_COMMAND_NODE_TYPE && before.edges.get(key(node.id, HANDLE_BODY))?.target !== after.edges.get(key(node.id, HANDLE_BODY))?.target) invalid('Opaque command body is read-only');
    }
    delete paramsOf(node).__rmvaEnds;
  }
  for (const [chain, { node, handle, depth }] of after.chainTails) {
    const previous = before.chainTails.get(chain);
    const retained = originalEnds.get(chain) ?? [];
    const rows = previous && previous.depth !== depth ? retained.map(row => ({ ...row, indent: row.indent + depth - previous.depth })) : retained;
    const p = paramsOf(node);
    p.__rmvaEnds = { ...(record(p.__rmvaEnds) ? p.__rmvaEnds : {}), [handle]: rows };
  }
  const nativeAfter = readRmvaGraphProjection(flow);
  const identities = (list: RmvaEventCommand[]) => {
    const ids = new Set<number>();
    const unresolved = new Set<number>();
    const visit = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(visit);
      else if (record(value)) {
        if (typeof value.__id === 'number') ids.add(value.__id);
        if (typeof value.__ref === 'number' && !ids.has(value.__ref)) unresolved.add(value.__ref);
        for (const child of Object.values(value)) visit(child);
      }
    };
    visit(exportEventCommands(list));
    return unresolved;
  };
  const unresolvedBefore = identities(nativeBefore.commands);
  if ([...identities(nativeAfter.commands)].some(ref => !unresolvedBefore.has(ref))) invalid('Batch removes or reorders a native Marshal reference target');
  return flow;
}
