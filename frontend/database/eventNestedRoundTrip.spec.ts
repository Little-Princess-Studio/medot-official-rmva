import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import type { RmvaEventCommand } from '../eventCommands';

function cmd(code: number, indent: number, parameters: unknown[] = []): RmvaEventCommand {
  return { code, indent, parameters };
}

/**
 * Regression guards for deeply/awkwardly nested structural constructs. The
 * converter must round-trip these exactly (byte-identity foundation) even when
 * the same structural type nests inside itself or one structural nests inside
 * another's branch body.
 */
describe('event conversion — nested structural round-trips', () => {
  it('if inside if (same-type nesting)', () => {
    const list: RmvaEventCommand[] = [
      cmd(111, 0, [0, 1, 0]),
      cmd(111, 1, [0, 2, 0]),
      cmd(121, 2, [1, 1, 0]),
      cmd(411, 1, []),
      cmd(121, 2, [2, 1, 0]),
      cmd(412, 1, []),
      cmd(412, 0, []),
      cmd(0, 0, [])
    ];
    expect(flowToCommandList(commandListToFlow(list))).toEqual(list);
  });

  it('choices inside a when branch (same-type nesting)', () => {
    const list: RmvaEventCommand[] = [
      cmd(102, 0, [['A'], 0]),
      cmd(402, 0, [0, 'A']),
      cmd(102, 1, [['X'], 0]),
      cmd(402, 1, [0, 'X']),
      cmd(121, 2, [1, 1, 0]),
      cmd(404, 1, []),
      cmd(404, 0, []),
      cmd(0, 0, [])
    ];
    expect(flowToCommandList(commandListToFlow(list))).toEqual(list);
  });

  it('battle inside an if-branch (cross-type nesting)', () => {
    const list: RmvaEventCommand[] = [
      cmd(111, 0, [0, 1, 0]),
      cmd(301, 1, [0, 5, false, false]),
      cmd(601, 1, []),
      cmd(121, 2, [1, 1, 0]),
      cmd(604, 1, []),
      cmd(412, 0, []),
      cmd(0, 0, [])
    ];
    expect(flowToCommandList(commandListToFlow(list))).toEqual(list);
  });

  it('loop inside a choices when-branch with a break', () => {
    const list: RmvaEventCommand[] = [
      cmd(102, 0, [['Go'], 0]),
      cmd(402, 0, [0, 'Go']),
      cmd(112, 1, []),
      cmd(111, 2, [0, 1, 0]),
      cmd(113, 3, []),
      cmd(412, 2, []),
      cmd(413, 1, []),
      cmd(404, 0, []),
      cmd(0, 0, [])
    ];
    expect(flowToCommandList(commandListToFlow(list))).toEqual(list);
  });

  it('an empty page (single terminator) round-trips', () => {
    const list: RmvaEventCommand[] = [cmd(0, 0, [])];
    expect(flowToCommandList(commandListToFlow(list))).toEqual(list);
  });
});
