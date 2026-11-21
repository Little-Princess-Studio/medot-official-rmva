import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { exportEventCommands, importEventCommands, type JsonGraph } from '../eventCommands';
import { rmvaNodeDefinitions } from '../nodes/registerRmvaNodes';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { applyRmvaGraphCommands, rmvaGraphCatalog, type RmvaGraphCommand } from './eventGraphCommands';

const row = (code: number, indent: number, items: unknown[] = [], extra = {}) => ({ __class: 'RPG::EventCommand', ivars: {
  '@code': code, '@indent': indent, '@parameters': { __class: 'Array', items }, ...extra
} });
const retained = row(998, 0, ['opaque', { __class: 'Array', items: [7, 8] }], { '@extra': 'untouched' });
const pageEnd = row(0, 0, [], { '@editor_tag': 'root terminator' });
const branchEnd = row(0, 1, [], { '@editor_tag': 'else terminator' });
const original = [row(111, 0, [0,1,0]), row(101, 1, ['',0,0,2], { '@label': 'native header' }),
  row(401, 1, ['original'], { '@extra': 42 }), row(411, 0), row(230, 1, [2]), branchEnd, row(412, 0), retained, pageEnd];
const catalog = rmvaGraphCatalog(rmvaNodeDefinitions());
const references = (_source: string, id: number) => id >= 1 && id <= 3;
const node = (type: string, source = original) => commandListToFlow(importEventCommands(source)).nodes.find(candidate => candidate.type === type)?.id ?? '';
const position = { x: 50, y: 100 };

function exercise() {
  const flow = commandListToFlow(importEventCommands(original));
  const conditional = node('rmva.if');
  const wait = node('rmva.wait');
  const text = node('rmva.text');
  const commands: RmvaGraphCommand[] = [
    { kind: 'updateParams', nodeId: conditional, fields: [{ index: 1, value: 3 }] },
    { kind: 'updateParams', nodeId: text, text: 'before the choice\nsecond line' },
    { kind: 'deleteNode', nodeId: wait },
    { kind: 'createNode', nodeId: 'choices', nodeType: 'rmva.choices', position },
    { kind: 'setChoices', nodeId: 'choices', labels: ['Proceed', 'Wait'], cancel: 5 },
    { kind: 'connect', edgeId: 'else-choices', source: conditional, sourceHandle: 'else', target: 'choices' },
    { kind: 'createNode', nodeId: 'new-wait', nodeType: 'rmva.wait', position },
    { kind: 'updateParams', nodeId: 'new-wait', fields: [{ index: 0, value: 17 }] },
    { kind: 'connect', edgeId: 'when-wait', source: 'choices', sourceHandle: 'when1', target: 'new-wait' },
    { kind: 'createNode', nodeId: 'comment', nodeType: 'rmva.comment', position },
    { kind: 'updateParams', nodeId: 'comment', text: 'cancelled' },
    { kind: 'connect', edgeId: 'cancel-comment', source: 'choices', sourceHandle: 'cancel', target: 'comment' }
  ];
  const edited = applyRmvaGraphCommands(flow, commands, catalog, references);
  // Independent native row oracle, including marker sibling levels and opaque data.
  const expected = [row(111, 0, [0,3,0]), row(101, 1, ['',0,0,2], { '@label': 'native header' }),
    row(401, 1, ['before the choice'], { '@extra': 42 }), row(401, 1, ['second line']), row(411, 0), row(102, 1, [{ __class: 'Array', items: ['Proceed','Wait'] },5]),
    row(402, 1, [0,'Proceed']), row(402, 1, [1,'Wait']), row(230, 2, [17]), row(403, 1), row(108, 2, ['cancelled']), row(404, 1),
    branchEnd, row(412, 0), retained, pageEnd];
  return { flow, edited, actual: exportEventCommands(flowToCommandList(edited)), expected };
}

describe('RMVA graph commands', () => {
  it('edits a nested native command list without losing unedited rows or IDs', () => {
    const { flow, edited, actual, expected } = exercise();
    expect(actual).toEqual(expected);
    expect(exportEventCommands(flowToCommandList(flow))).toEqual(original);
    expect(edited.nodes.find(entry => entry.id === node('rmva.text'))?.data?.params).toMatchObject({ text: 'before the choice\nsecond line' });
    expect(edited.nodes.find(entry => entry.id === node('rmva.text'))?.data?.params.__rmvaDirty).toBeUndefined();
    expect(edited.nodes.find(entry => entry.id === 'choices')?.position).toEqual(position);
  });

  const native = process.env.RMVA_FIXTURES_BIN;
  it.runIf(!!native)('serializes the native oracle to identical Marshal bytes and parses the result', () => {
    if (!native) throw new Error('RMVA_FIXTURES_BIN is required');
    const { actual, expected } = exercise();
    const directory = mkdtempSync(join(tmpdir(), 'rmva-graph-marshal-'));
    try {
      const serialize = (file: string, items: JsonGraph[]) => {
        const path = join(directory, file);
        writeFileSync(path, JSON.stringify({ __class: 'Array', items }));
        return Uint8Array.from(JSON.parse(execFileSync(native, ['serialize-json', path], { encoding: 'utf8', timeout: 15_000 })));
      };
      const bytes = serialize('edited.json', actual);
      expect(bytes).toEqual(serialize('oracle.json', expected));
      const output = join(directory, 'Edit.rvdata2');
      writeFileSync(output, bytes);
      const reopened: JsonGraph = JSON.parse(execFileSync(native, ['parse-json', output], { encoding: 'utf8', timeout: 15_000 }));
      expect(reopened.items?.map(entry => (entry as JsonGraph).ivars?.['@code'])).toEqual(expected.map(entry => entry.ivars['@code']));
    } finally { rmSync(directory, { recursive: true, force: true }); }
  });

  it('requires explicit marker changes, and rejects dangling chains and parameter injection atomically', () => {
    const flow = commandListToFlow(importEventCommands(original));
    const conditional = node('rmva.if');
    const wait = node('rmva.wait');
    const linear = node('rmva.command');
    for (const commands of [
      [{ kind: 'setElse', nodeId: conditional, enabled: false }],
      [{ kind: 'disconnect', edgeId: flow.edges.find(edge => edge.target === wait)?.id ?? '' }],
      [{ kind: 'updateParams', nodeId: conditional, fields: [{ index: 1, value: 4 }] }],
      [{ kind: 'updateParams', nodeId: wait, fields: [{ index: 0, value: 'untyped' }] }],
      [{ kind: 'deleteNode', nodeId: linear }],
      [{ kind: 'setPosition', nodeId: conditional, position }, { kind: 'createNode', nodeId: 'floating', nodeType: 'rmva.wait', position }]
    ] satisfies RmvaGraphCommand[][]) {
      expect(() => applyRmvaGraphCommands(flow, commands, catalog, references)).toThrow('Invalid VX Ace event graph');
      expect(exportEventCommands(flowToCommandList(flow))).toEqual(original);
    }
  });

  it('splices native sibling edges with explicit disconnect and connect; waits keep branch depth', () => {
    const flow = commandListToFlow(importEventCommands(original));
    const wait = node('rmva.wait');
    const text = node('rmva.text');
    const incoming = flow.edges.find(edge => edge.target === wait);
    if (!incoming) throw new Error('Missing source edge');
    const changed = applyRmvaGraphCommands(flow, [{ kind: 'disconnect', edgeId: incoming.id },
      { kind: 'connect', edgeId: 'move-wait', source: text, sourceHandle: 'out', target: wait }
    ], catalog, references);
    expect(exportEventCommands(flowToCommandList(changed))).toEqual([...original.slice(0,3), original[4], original[3], ...original.slice(5)]);
  });

  it('uses native loop and battle markers and requires break to stay in a loop', () => {
    const flow = commandListToFlow(importEventCommands([pageEnd]));
    const commands: RmvaGraphCommand[] = [
      { kind: 'createNode', nodeId: 'loop', nodeType: 'rmva.loop', position },
      { kind: 'createNode', nodeId: 'battle', nodeType: 'rmva.battle', position },
      { kind: 'setBattleResults', nodeId: 'battle', win: true, escape: true, lose: true },
      { kind: 'createNode', nodeId: 'break', nodeType: 'rmva.breakLoop', position },
      { kind: 'connect', edgeId: 'enter', source: 'start_node', sourceHandle: 'out', target: 'loop' },
      { kind: 'connect', edgeId: 'fight', source: 'loop', sourceHandle: 'loopBody', target: 'battle' },
      { kind: 'connect', edgeId: 'leave', source: 'battle', sourceHandle: 'win', target: 'break' }
    ];
    const edited = applyRmvaGraphCommands(flow, commands, catalog, references);
    expect(exportEventCommands(flowToCommandList(edited))).toEqual([
      row(112, 0), row(301, 1, [0,1,true,true]), row(601, 1), row(113, 2), row(602, 1), row(603, 1), row(604, 1), row(413, 0), pageEnd
    ]);
    expect(() => applyRmvaGraphCommands(edited, [{ kind: 'disconnect', edgeId: 'leave' },
      { kind: 'connect', edgeId: 'leave-outside-loop', source: 'loop', sourceHandle: 'out', target: 'break' }], catalog, references)).toThrow('Break Loop requires');
  });

  it('does not reorder retained Marshal references ahead of their target', () => {
    const source = [row(230, 0, [4], { '@shared_param': { __class: 'Array', __id: 30, items: ['shared'] } }), row(998, 0, [{ __ref: 30 }]), pageEnd];
    const flow = commandListToFlow(importEventCommands(source));
    const wait = node('rmva.wait', source);
    const opaque = node('rmva.command', source);
    const commands: RmvaGraphCommand[] = [...flow.edges.map(edge => ({ kind: 'disconnect' as const, edgeId: edge.id })),
      { kind: 'connect', edgeId: 'first', source: 'start_node', sourceHandle: 'out', target: opaque },
      { kind: 'connect', edgeId: 'second', source: opaque, sourceHandle: 'out', target: wait }];
    expect(() => applyRmvaGraphCommands(flow, commands, catalog, references)).toThrow('native Marshal reference target');
  });
});
