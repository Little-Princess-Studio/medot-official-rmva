import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { RMVA_VARIABLE_NODE_TYPE } from './eventCoalesce';
import type { FlowNode } from '../../../types/event';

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
function listGraph(items: JsonGraph[]): JsonGraph {
  return { __class: 'Array', items };
}
function codesOf(exported: JsonGraph[]): unknown[] {
  return exported.map((c) => c.ivars?.['@code']);
}
function paramsItems(command: JsonGraph | undefined): unknown[] {
  const p = command?.ivars?.['@parameters'];
  return p && typeof p === 'object' && 'items' in p ? (p as { items: unknown[] }).items : [];
}
function paramsOf(node: FlowNode): Record<string, unknown> {
  return node.data?.params ?? {};
}

/** A page exercising all five Control Variables operand kinds. */
function variablePageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(122, 0, [1, 1, 0, 0, 100]), // constant
    eventCommand(122, 0, [2, 2, 0, 1, 7]), // variable (varId 7)
    eventCommand(122, 0, [3, 3, 0, 2, 1, 6]), // random (min 1, max 6)
    eventCommand(122, 0, [4, 4, 0, 3, 1, 2, 0]), // game data (3-arg tail)
    eventCommand(122, 0, [5, 5, 0, 4, '$game_party.gold']), // script
    eventCommand(0, 0, [])
  ];
}

describe('Wave 2 Variable edit-correctness — Control Variables rich node (multi-operand)', () => {
  it('coalesces every 122 into an rmva.variable node regardless of operand kind', () => {
    const flow = commandListToFlow(importEventCommands(variablePageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_VARIABLE_NODE_TYPE)).toHaveLength(5);
  });

  it('unedited page round-trips Marshal-equal for ALL operand kinds (incl. variable-length tails)', () => {
    const source = variablePageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([122, 122, 122, 122, 122, 0]);
  });

  it('editing the constant-operand variable regenerates a valid 122; others byte-identical', () => {
    const flow = commandListToFlow(importEventCommands(variablePageGraph()));
    // The constant one is startId 1; the random one is startId 3.
    const constNode = flow.nodes.find(
      (n) => n.type === RMVA_VARIABLE_NODE_TYPE && paramsOf(n).startId === 1
    );
    if (constNode === undefined) throw new Error('expected the constant variable node');
    const params = paramsOf(constNode);
    params.operationType = 1; // add
    params.constantValue = 250;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    const vars = exported.filter((c) => c.ivars?.['@code'] === 122).map(paramsItems);
    // Edited constant: [1,1,1,0,250]; the random/gameData/script tails preserved.
    expect(vars).toContainEqual([1, 1, 1, 0, 250]);
    expect(vars).toContainEqual([3, 3, 0, 2, 1, 6]); // random tail intact
    expect(vars).toContainEqual([4, 4, 0, 3, 1, 2, 0]); // game-data tail intact
    expect(vars).toContainEqual([5, 5, 0, 4, '$game_party.gold']); // script tail intact
  });

  it('editing the operation on a RANDOM-operand variable preserves the operand tail', () => {
    const flow = commandListToFlow(importEventCommands(variablePageGraph()));
    const randomNode = flow.nodes.find(
      (n) => n.type === RMVA_VARIABLE_NODE_TYPE && paramsOf(n).operandKind === 2
    );
    if (randomNode === undefined) throw new Error('expected the random variable node');
    const params = paramsOf(randomNode);
    params.operationType = 2; // subtract
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    const vars = exported.filter((c) => c.ivars?.['@code'] === 122).map(paramsItems);
    // op changed to 2, operand tail [1,6] preserved verbatim.
    expect(vars).toContainEqual([3, 3, 2, 2, 1, 6]);
  });
});
