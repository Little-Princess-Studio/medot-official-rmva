import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { RMVA_BATTLE_NODE_TYPE } from './eventStructural';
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

/** Battle (troop 5) with win/escape/lose branches + a trailing switch. */
function battlePageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(301, 0, [0, 5, false, false]), // Battle Processing, troop 5
    eventCommand(601, 0, []), // If Win
    eventCommand(101, 1, ['', 0, 0, 2]), // win: Show Text header
    eventCommand(401, 1, ['Victory!']), // win: text line
    eventCommand(602, 0, []), // If Escape
    eventCommand(121, 1, [3, 3, 0]), // escape: Control Switch
    eventCommand(603, 0, []), // If Lose
    eventCommand(108, 1, ['game over path']), // lose: comment
    eventCommand(604, 0, []), // Battle End
    eventCommand(121, 0, [9, 9, 0]), // trailing switch
    eventCommand(0, 0, [])
  ];
}

function paramsOf(node: FlowNode): Record<string, unknown> {
  return node.data?.params ?? {};
}

describe('Wave 1b Battle edit-correctness — Battle Processing rich node', () => {
  it('coalesces 301/601/602/603/604 into one rmva.battle node with result branches', () => {
    const flow = commandListToFlow(importEventCommands(battlePageGraph()));
    const battleNodes = flow.nodes.filter((n) => n.type === RMVA_BATTLE_NODE_TYPE);
    expect(battleNodes).toHaveLength(1);
    expect(paramsOf(battleNodes[0]).hasWin).toBe(true);
    expect(paramsOf(battleNodes[0]).hasEscape).toBe(true);
    expect(paramsOf(battleNodes[0]).hasLose).toBe(true);

    const id = battleNodes[0].id;
    expect(flow.edges.find((e) => e.source === id && e.sourceHandle === 'win')).toBeDefined();
    expect(flow.edges.find((e) => e.source === id && e.sourceHandle === 'lose')).toBeDefined();
  });

  it('unedited battle (win/escape/lose) round-trips Marshal-equal', () => {
    const source = battlePageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([301, 601, 101, 401, 602, 121, 603, 108, 604, 121, 0]);
    expect(exported.map((c) => c.ivars?.['@indent'])).toEqual([0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 0]);
  });

  it('editing a Show Text in the win-branch propagates; other branches + sibling identical', () => {
    const flow = commandListToFlow(importEventCommands(battlePageGraph()));
    const textNode = flow.nodes.find((n) => n.type === 'rmva.text');
    if (textNode === undefined) throw new Error('expected an rmva.text node in the win-branch');
    const params = paramsOf(textNode);
    params.text = 'WE WON';
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(codesOf(exported)).toEqual([301, 601, 101, 401, 602, 121, 603, 108, 604, 121, 0]);

    const line = exported
      .filter((c) => c.ivars?.['@code'] === 401)
      .map((c) => {
        const p = c.ivars?.['@parameters'];
        return p && typeof p === 'object' && 'items' in p ? (p as { items: unknown[] }).items[0] : undefined;
      });
    expect(line).toEqual(['WE WON']);

    // Escape switch [3,3,0] + trailing switch [9,9,0] + lose comment intact.
    const switches = exported
      .filter((c) => c.ivars?.['@code'] === 121)
      .map((c) => {
        const p = c.ivars?.['@parameters'];
        return p && typeof p === 'object' && 'items' in p ? (p as { items: unknown[] }).items : [];
      });
    expect(switches).toContainEqual([3, 3, 0]);
    expect(switches).toContainEqual([9, 9, 0]);

    const comment = exported.find((c) => c.ivars?.['@code'] === 108);
    const cp = comment?.ivars?.['@parameters'];
    const commentItems = cp && typeof cp === 'object' && 'items' in cp ? (cp as { items: unknown[] }).items : [];
    expect(commentItems).toEqual(['game over path']);
  });

  it('a battle with only a win branch round-trips byte-identical', () => {
    nextRubyId = 1;
    const source = [
      eventCommand(301, 0, [0, 1, true, true]),
      eventCommand(601, 0, []),
      eventCommand(121, 1, [1, 1, 0]),
      eventCommand(604, 0, []),
      eventCommand(0, 0, [])
    ];
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
  });
});
