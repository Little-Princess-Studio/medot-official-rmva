import { describe, expect, it } from 'vitest';
import {
  commandListToFlow,
  flowToCommandList,
  commandListToEventDefinition,
  eventDefinitionToCommandList,
  mapEventPageId,
  parseMapEventPageId,
  commonEventId
} from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';

let nextRubyId = 1;

function rubyArray(items: unknown[]): JsonGraph {
  const graph = { __class: 'Array', __id: nextRubyId, items };
  nextRubyId += 1;
  return graph;
}

function eventCommand(code: number, indent: number, parameters: unknown[]): JsonGraph {
  const graph = {
    __class: 'RPG::EventCommand',
    __id: nextRubyId,
    ivars: { '@code': code, '@indent': indent, '@parameters': rubyArray(parameters) }
  };
  nextRubyId += 1;
  return graph;
}

function listGraph(items: JsonGraph[]): JsonGraph {
  return { __class: 'Array', items };
}

/** A realistic page: text, an if/else, choices, a script run, and terminators. */
function richPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(101, 0, ['', 0, 0, 2]), // Show Text header
    eventCommand(401, 0, ['Hello there']), // text line
    eventCommand(111, 0, [0, 1, 0]), // Conditional Branch (switch 1 == ON)
    eventCommand(355, 1, ['p "in then"']), // Script (then body)
    eventCommand(655, 1, ['p "more"']), // Script continuation
    eventCommand(411, 0, []), // Else
    eventCommand(102, 1, [['A', 'B'], 1]), // Show Choices (else body)
    eventCommand(402, 1, [0, 'A']), // When [A] — sibling of 102
    eventCommand(121, 2, [1, 1, 0]), // Control Switches (A body)
    eventCommand(402, 1, [1, 'B']), // When [B] — sibling of 102
    eventCommand(404, 1, []), // Choices End — sibling of 102
    eventCommand(412, 0, []), // Branch End
    eventCommand(0, 0, []) // page terminator row
  ];
}

describe('eventConvert — boundary converters', () => {
  it('hides imported branch and page ends while preserving their original commands', () => {
    const list = importEventCommands([eventCommand(111,0,[0,1,0]),eventCommand(230,1,[60]),eventCommand(0,1,[]),eventCommand(411,0,[]),eventCommand(0,1,[]),eventCommand(412,0,[]),eventCommand(0,0,[])]);
    const flow = commandListToFlow(list);
    expect(flow.nodes.map(node => node.type)).toEqual(['start','rmva.if','rmva.wait']);
    expect(flowToCommandList(flow)).toEqual(list);
  });

  it('supplies an end for a newly extended sequence without duplicating the imported end', () => {
    const flow = commandListToFlow([{code:230,indent:0,parameters:[60]},{code:0,indent:0,parameters:[]}]);
    const first = flow.nodes.find(node => node.type === 'rmva.wait');
    if (!first) throw new Error('Expected wait node');
    flow.nodes.push({id:'new',type:'rmva.wait',position:{x:0,y:300},data:{type:'rmva.wait',params:{frames:120}}});
    flow.edges.push({id:'extended',source:first.id,sourceHandle:'out',target:'new',targetHandle:'in'});
    expect(flowToCommandList(flow).map(command => [command.code,command.indent])).toEqual([[230,0],[230,0],[0,0]]);
  });
  it('builds stable ids', () => {
    expect(mapEventPageId(5, 12, 0)).toBe('map5-ev12-p0');
    expect(commonEventId(7)).toBe('common-7');
  });

  it('parseMapEventPageId round-trips a map-event page id', () => {
    expect(parseMapEventPageId('map5-ev12-p3')).toEqual({ mapId: '5', eventId: '12', pageIndex: 3 });
    expect(parseMapEventPageId(mapEventPageId(1, 1, 0))).toEqual({ mapId: '1', eventId: '1', pageIndex: 0 });
  });

  it('parseMapEventPageId returns null for non-page ids', () => {
    expect(parseMapEventPageId('common-7')).toBeNull();
    expect(parseMapEventPageId('evt_1700000000000')).toBeNull();
    expect(parseMapEventPageId('rmva_event_001')).toBeNull();
    expect(parseMapEventPageId('map5-ev12-pX')).toBeNull();
  });

  it('commandListToFlow → flowToCommandList is identity on the flat list', () => {
    const list = importEventCommands(richPageGraph());
    const back = flowToCommandList(commandListToFlow(list));
    expect(back).toEqual(list);
  });

  it('produces a Start node plus one node per command', () => {
    const list = importEventCommands(richPageGraph());
    const flow = commandListToFlow(list);
    const startCount = flow.nodes.filter((n) => n.type === 'start').length;
    const textCount = flow.nodes.filter((n) => n.type === 'rmva.text').length;
    const commandCount = flow.nodes.filter((n) => n.type === 'rmva.command').length;
    expect(startCount).toBe(1);
    // The 101+401 Show Text run coalesces into a single rmva.text rich node;
    // remaining commands stay as generic rmva.command passthrough nodes.
    expect(textCount).toBe(1);
    // Total command-bearing nodes < grouped list length because of coalescing.
    expect(textCount + commandCount).toBeLessThan(list.length);
  });

  it('EventDefinition wrap/unwrap recovers the command list', () => {
    const list = importEventCommands(richPageGraph());
    const def = commandListToEventDefinition('map1-ev1-p0', 'Test Event', list);
    expect(def.metadata.id).toBe('map1-ev1-p0');
    expect(def.metadata.version).toBe(1);
    expect(eventDefinitionToCommandList(def)).toEqual(list);
  });

  it('bumps version and preserves createdAt when re-wrapping', () => {
    const list = importEventCommands(richPageGraph());
    const first = commandListToEventDefinition('e', 'E', list);
    const second = commandListToEventDefinition('e', 'E', list, first.metadata);
    expect(second.metadata.version).toBe(2);
    expect(second.metadata.createdAt).toBe(first.metadata.createdAt);
  });

  // ---- THE GATE: unedited round-trip is Marshal-equal to the source graph ----

  it('full pipeline import→flow→export is Marshal-equal to the original page graph', () => {
    const source = richPageGraph();

    // import boundary: graph → grouped list → flow
    const imported = importEventCommands(source);
    const flow = commandListToFlow(imported);

    // export boundary: flow → grouped list → graph
    const recompiled = flowToCommandList(flow);
    const exported = exportEventCommands(recompiled);

    // Same codes/indents in the same order...
    expect(exported.map((c) => c.ivars?.['@code'])).toEqual(
      source.map((c) => c.ivars?.['@code'])
    );
    expect(exported.map((c) => c.ivars?.['@indent'])).toEqual(
      source.map((c) => c.ivars?.['@indent'])
    );
    // ...and byte-identical under Marshal equality.
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
  });

  it('round-trips an empty/degenerate page', () => {
    nextRubyId = 1;
    const source = [eventCommand(0, 0, [])];
    const imported = importEventCommands(source);
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(imported)));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
  });

  it('round-trips a bare 301 Battle Processing (no 60x rows, no 604) byte-identically', () => {
    // The common "just fight, then continue" case: a lone 301 with no result
    // handling. It must become a Battle node yet export byte-identically — no
    // phantom 604 appended.
    nextRubyId = 1;
    const source = [eventCommand(301, 0, [0, 5, false, false]), eventCommand(0, 0, [])];
    const imported = importEventCommands(source);
    const flow = commandListToFlow(imported);

    // It is a Battle node, not a generic rmva.command. (The trailing 0 list
    // terminator is not rendered as a battle/command node here.)
    const battle = flow.nodes.find((n) => n.type === 'rmva.battle');
    expect(battle).toBeDefined();
    expect(battle?.data?.params.hasEnd).toBe(false);

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(exported.map((c) => c.ivars?.['@code'])).toEqual([301, 0]);
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
  });
});
