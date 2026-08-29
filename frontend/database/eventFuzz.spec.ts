import fc from 'fast-check';
import { afterAll, describe, it } from 'vitest';
import type { LogicFlow } from '../../../types/event';
import { exportEventCommands, importEventCommands, type JsonGraph, type RmvaEventCommand } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { eventCommandListArbitrary, supportedCommandCodes } from './eventFuzz.gen';

const exercisedCodes = new Set<number>();

function listGraph(items: JsonGraph[]): JsonGraph {
  return { __class: 'Array', items };
}

function commandGraph(command: RmvaEventCommand): JsonGraph {
  return {
    __class: 'RPG::EventCommand',
    ivars: {
      '@code': command.code,
      '@indent': command.indent,
      '@parameters': { __class: 'Array', items: command.parameters }
    }
  };
}

function graphList(commands: RmvaEventCommand[]): JsonGraph[] {
  return commands.map(commandGraph);
}

function converted(commands: RmvaEventCommand[]): { source: JsonGraph[]; imported: RmvaEventCommand[]; flow: LogicFlow; exported: JsonGraph[] } {
  for (const entry of commands) exercisedCodes.add(entry.code);
  const source = graphList(commands);
  const imported = importEventCommands(source);
  const flow = commandListToFlow(imported);
  return { source, imported, flow, exported: exportEventCommands(flowToCommandList(flow)) };
}

function commandShape(graphs: JsonGraph[]): { codes: unknown[]; indents: unknown[] } {
  return {
    codes: graphs.map((entry) => entry.ivars?.['@code']),
    indents: graphs.map((entry) => entry.ivars?.['@indent'])
  };
}

function printable(commands: RmvaEventCommand[]): string {
  return JSON.stringify(commands, null, 2);
}

function assertProperty(condition: boolean, label: string, commands: RmvaEventCommand[]): void {
  if (!condition) throw new Error(`${label}\n${printable(commands)}`);
}

function genericNodeCount(flow: LogicFlow): number {
  return flow.nodes.filter((node) => node.type === 'rmva.command').length;
}

describe('L1 differential fuzzing - RGSS event-command pipeline', () => {
  it('round-trips every generated command list Marshal-equal', () => {
    fc.assert(fc.property(eventCommandListArbitrary, (commands) => {
      const { source, exported } = converted(commands);
      assertProperty(
        marshalEqual(listGraph(exported), listGraph(source)),
        `P1 Marshal round-trip mismatch\nexported=${JSON.stringify(commandShape(exported))}`,
        commands
      );
    }), { numRuns: 300, verbose: 2 });
  });

  it('re-imports exported commands into the same logical list', () => {
    fc.assert(fc.property(eventCommandListArbitrary, (commands) => {
      const { imported, exported } = converted(commands);
      const reimported = importEventCommands(exported);
      assertProperty(JSON.stringify(reimported) === JSON.stringify(imported), 'P2 logical re-import mismatch', commands);
    }), { numRuns: 300, verbose: 2 });
  });

  it('preserves command code and indent ordering', () => {
    fc.assert(fc.property(eventCommandListArbitrary, (commands) => {
      const { source, exported } = converted(commands);
      const before = commandShape(source);
      const after = commandShape(exported);
      assertProperty(JSON.stringify(after) === JSON.stringify(before), 'P3 code/indent shape mismatch', commands);
    }), { numRuns: 300, verbose: 2 });
  });

  it('never falls back to generic nodes for generated supported commands', () => {
    fc.assert(fc.property(eventCommandListArbitrary, (commands) => {
      const { flow } = converted(commands);
      const unsupported = commands.filter((entry) => entry.code !== 0 && !supportedCommandCodes.has(entry.code));
      assertProperty(unsupported.length === 0, 'Generator emitted an unsupported code', commands);
      assertProperty(genericNodeCount(flow) === 1, 'P4 unexpected generic fallback node', commands);
    }), { numRuns: 300, verbose: 2 });
  });
});

afterAll(() => {
  console.info(`[event fuzz coverage] exercised ${exercisedCodes.size} codes: ${[...exercisedCodes].sort((left, right) => left - right).join(', ')}`);
});
