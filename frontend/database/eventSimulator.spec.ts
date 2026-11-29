import { describe, expect, it } from 'vitest';
import type { RmvaEventCommand } from '../eventCommands';
import { simulateRmvaCommandList } from './eventSimulator';

const questCommands: RmvaEventCommand[] = [
  { code: 111, indent: 0, parameters: [0, 250, 0] },
  { code: 101, indent: 1, parameters: ['', 0, 0, 2] },
  { code: 401, indent: 1, parameters: ['感谢你完成了草药任务！'] },
  { code: 411, indent: 0, parameters: [] },
  { code: 111, indent: 1, parameters: [8, 1] },
  { code: 101, indent: 2, parameters: ['', 0, 0, 2] },
  { code: 401, indent: 2, parameters: ['太好了，你带回了药水！'] },
  { code: 126, indent: 2, parameters: [1, 1, 0, 1] },
  { code: 125, indent: 2, parameters: [0, 0, 100] },
  { code: 121, indent: 2, parameters: [250, 250, 0] },
  { code: 411, indent: 1, parameters: [] },
  { code: 101, indent: 2, parameters: ['', 0, 0, 2] },
  { code: 401, indent: 2, parameters: ['请帮我找一瓶药水。'] },
  { code: 412, indent: 1, parameters: [] },
  { code: 412, indent: 0, parameters: [] },
  { code: 0, indent: 0, parameters: [] }
];

describe('simulateRmvaCommandList', () => {
  it('evaluates nested switch and item branches deterministically without side effects', () => {
    const withoutItem = simulateRmvaCommandList(questCommands, { items: { '1': 0 }, gold: 50, switches: { '250': false } });
    expect(withoutItem.completed).toBe(true);
    expect(withoutItem.messages).toEqual(['请帮我找一瓶药水。']);
    expect(withoutItem.state.gold).toBe(50);
    expect(withoutItem.state.switches[250]).toBe(false);

    const withItem = simulateRmvaCommandList(questCommands, { items: { '1': 2 }, gold: 50, switches: { '250': false } });
    expect(withItem.completed).toBe(true);
    expect(withItem.messages).toEqual(['太好了，你带回了药水！']);
    expect(withItem.state.items[1]).toBe(1);
    expect(withItem.state.gold).toBe(150);
    expect(withItem.state.switches[250]).toBe(true);

    const alreadyDone = simulateRmvaCommandList(questCommands, { switches: { '250': true } });
    expect(alreadyDone.messages).toEqual(['感谢你完成了草药任务！']);
  });

  it('simulates choices, variables, self-switches, and loop exit cleanly', () => {
    const choiceLoop: RmvaEventCommand[] = [
      { code: 102, indent: 0, parameters: [['接受', '拒绝'], 2] },
      { code: 402, indent: 0, parameters: [0, '接受'] },
      { code: 122, indent: 1, parameters: [5, 5, 0, 0, 0] },
      { code: 112, indent: 1, parameters: [] },
      { code: 122, indent: 2, parameters: [5, 5, 1, 0, 1] },
      { code: 111, indent: 2, parameters: [1, 5, 0, 3, 1] },
      { code: 123, indent: 3, parameters: ['A', 0] },
      { code: 113, indent: 3, parameters: [] },
      { code: 412, indent: 2, parameters: [] },
      { code: 413, indent: 1, parameters: [] },
      { code: 402, indent: 0, parameters: [1, '拒绝'] },
      { code: 101, indent: 1, parameters: ['', 0, 0, 2] },
      { code: 401, indent: 1, parameters: ['下次再来吧。'] },
      { code: 404, indent: 0, parameters: [] },
      { code: 0, indent: 0, parameters: [] }
    ];

    const accept = simulateRmvaCommandList(choiceLoop, { choiceSelections: [0] });
    expect(accept.completed).toBe(true);
    expect(accept.state.variables[5]).toBe(3);
    expect(accept.state.selfSwitches.A).toBe(true);

    const decline = simulateRmvaCommandList(choiceLoop, { choiceSelections: [1] });
    expect(decline.completed).toBe(true);
    expect(decline.messages).toEqual(['下次再来吧。']);
    expect(decline.state.selfSwitches.A).toBe(false);
  });

  it('guards against infinite loops with maxSteps', () => {
    const infinite: RmvaEventCommand[] = [
      { code: 112, indent: 0, parameters: [] },
      { code: 413, indent: 0, parameters: [] },
      { code: 0, indent: 0, parameters: [] }
    ];
    const result = simulateRmvaCommandList(infinite, {}, 20);
    expect(result.completed).toBe(false);
    expect(result.stoppedReason).toBe('maxStepsExceeded');
    expect(result.stepsExecuted).toBe(20);
  });
});
