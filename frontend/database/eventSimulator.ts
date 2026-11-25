import type { RmvaEventCommand } from '../eventCommands';

export type RmvaSelfSwitchKey = 'A' | 'B' | 'C' | 'D';

export interface RmvaSimulationStateInput {
  readonly switches?: Readonly<Record<string, boolean>>;
  readonly variables?: Readonly<Record<string, number>>;
  readonly selfSwitches?: Readonly<Partial<Record<RmvaSelfSwitchKey, boolean>>>;
  readonly items?: Readonly<Record<string, number>>;
  readonly gold?: number;
  readonly choiceSelections?: readonly number[];
  readonly battleOutcomes?: readonly ('win' | 'escape' | 'lose')[];
}

export interface RmvaSimulationState {
  readonly switches: Record<number, boolean>;
  readonly variables: Record<number, number>;
  readonly selfSwitches: Record<RmvaSelfSwitchKey, boolean>;
  readonly items: Record<number, number>;
  readonly gold: number;
}

export interface RmvaSimulationStep {
  readonly index: number;
  readonly code: number;
  readonly indent: number;
  readonly summary: string;
}

export interface RmvaSimulationResult {
  readonly completed: boolean;
  readonly stoppedReason: 'end' | 'exitEventProcessing' | 'maxStepsExceeded';
  readonly stepsExecuted: number;
  readonly messages: readonly string[];
  readonly choicesPresented: readonly { readonly options: readonly string[]; readonly chosenIndex: number }[];
  readonly state: RmvaSimulationState;
  readonly trace: readonly RmvaSimulationStep[];
  readonly unsupportedCodes: readonly number[];
}

const DEFAULT_MAX_STEPS = 512;

function toPositiveIntRecord(record: Readonly<Record<string, number>> | undefined): Record<number, number> {
  const out: Record<number, number> = {};
  if (!record) return out;
  for (const [key, value] of Object.entries(record)) {
    const id = Number(key);
    if (Number.isInteger(id) && id > 0 && typeof value === 'number' && Number.isFinite(value)) {
      out[id] = Math.trunc(value);
    }
  }
  return out;
}

function toSwitchRecord(record: Readonly<Record<string, boolean>> | undefined): Record<number, boolean> {
  const out: Record<number, boolean> = {};
  if (!record) return out;
  for (const [key, value] of Object.entries(record)) {
    const id = Number(key);
    if (Number.isInteger(id) && id > 0 && typeof value === 'boolean') {
      out[id] = value;
    }
  }
  return out;
}

function skipBranch(commands: readonly RmvaEventCommand[], startIndex: number, indent: number): number {
  let cursor = startIndex;
  while (cursor + 1 < commands.length && commands[cursor + 1].indent > indent) {
    cursor += 1;
  }
  return cursor;
}

function evaluateCondition(params: readonly unknown[], state: RmvaSimulationState): boolean {
  const kind = Number(params[0]);
  switch (kind) {
    case 0: {
      const switchId = Number(params[1]);
      const expected = Number(params[2]) === 0;
      return Boolean(state.switches[switchId]) === expected;
    }
    case 1: {
      const varId = Number(params[1]);
      const lhs = state.variables[varId] ?? 0;
      const rhs = Number(params[2]) === 0 ? Number(params[3]) : (state.variables[Number(params[3])] ?? 0);
      const op = Number(params[4]);
      if (op === 0) return lhs === rhs;
      if (op === 1) return lhs >= rhs;
      if (op === 2) return lhs <= rhs;
      if (op === 3) return lhs > rhs;
      if (op === 4) return lhs < rhs;
      if (op === 5) return lhs !== rhs;
      return false;
    }
    case 2: {
      const key = String(params[1]) as RmvaSelfSwitchKey;
      const expected = Number(params[2]) === 0;
      return Boolean(state.selfSwitches[key]) === expected;
    }
    case 7: {
      const threshold = Number(params[1]);
      const op = Number(params[2]);
      if (op === 0) return state.gold >= threshold;
      if (op === 1) return state.gold <= threshold;
      if (op === 2) return state.gold < threshold;
      return false;
    }
    case 8: {
      const itemId = Number(params[1]);
      return (state.items[itemId] ?? 0) > 0;
    }
    default:
      return false;
  }
}

function applyVariableOp(current: number, op: number, operand: number): number {
  switch (op) {
    case 0: return operand;
    case 1: return current + operand;
    case 2: return current - operand;
    case 3: return current * operand;
    case 4: return operand === 0 ? current : Math.trunc(current / operand);
    case 5: return operand === 0 ? current : current % operand;
    default: return current;
  }
}

export function simulateRmvaCommandList(
  commands: readonly RmvaEventCommand[],
  initial: RmvaSimulationStateInput = {},
  maxSteps = DEFAULT_MAX_STEPS
): RmvaSimulationResult {
  const state: {
    switches: Record<number, boolean>;
    variables: Record<number, number>;
    selfSwitches: Record<RmvaSelfSwitchKey, boolean>;
    items: Record<number, number>;
    gold: number;
  } = {
    switches: toSwitchRecord(initial.switches),
    variables: toPositiveIntRecord(initial.variables),
    selfSwitches: {
      A: Boolean(initial.selfSwitches?.A),
      B: Boolean(initial.selfSwitches?.B),
      C: Boolean(initial.selfSwitches?.C),
      D: Boolean(initial.selfSwitches?.D)
    },
    items: toPositiveIntRecord(initial.items),
    gold: typeof initial.gold === 'number' && Number.isFinite(initial.gold) ? Math.trunc(initial.gold) : 0
  };
  const messages: string[] = [];
  const choicesPresented: { options: string[]; chosenIndex: number }[] = [];
  const trace: RmvaSimulationStep[] = [];
  const unsupported = new Set<number>();
  const branchResult = new Map<number, unknown>();
  const labelIndex = new Map<string, number>();
  commands.forEach((cmd, idx) => {
    if (cmd.code === 118 && typeof cmd.parameters[0] === 'string') {
      labelIndex.set(cmd.parameters[0], idx);
    }
  });

  let choiceCursor = 0;
  let battleCursor = 0;
  let index = 0;
  let stepsExecuted = 0;
  let stoppedReason: RmvaSimulationResult['stoppedReason'] = 'end';

  while (index < commands.length) {
    if (stepsExecuted >= maxSteps) {
      stoppedReason = 'maxStepsExceeded';
      break;
    }
    const cmd = commands[index];
    const params = cmd.parameters ?? [];
    stepsExecuted += 1;

    switch (cmd.code) {
      case 0:
        break;
      case 101: {
        const lines: string[] = [];
        while (index + 1 < commands.length && commands[index + 1].code === 401) {
          index += 1;
          lines.push(String(commands[index].parameters?.[0] ?? ''));
        }
        const text = lines.join('\n');
        messages.push(text);
        trace.push({ index, code: 101, indent: cmd.indent, summary: `ShowText: ${text.slice(0, 80)}` });
        break;
      }
      case 401:
        messages.push(String(params[0] ?? ''));
        trace.push({ index, code: 401, indent: cmd.indent, summary: `TextLine: ${String(params[0] ?? '').slice(0, 80)}` });
        break;
      case 102: {
        const rawOptions = Array.isArray(params[0]) ? params[0].map((v) => String(v)) : [];
        const cancelType = Number(params[1] ?? 0);
        const requested = initial.choiceSelections?.[choiceCursor];
        choiceCursor += 1;
        let chosen = typeof requested === 'number' && Number.isInteger(requested) ? requested : 0;
        if (chosen < 0) chosen = cancelType === 5 ? 4 : Math.max(0, cancelType - 1);
        branchResult.set(cmd.indent, chosen);
        choicesPresented.push({ options: rawOptions, chosenIndex: chosen });
        trace.push({ index, code: 102, indent: cmd.indent, summary: `ShowChoices(${rawOptions.length}) -> ${chosen}` });
        break;
      }
      case 402: {
        const expected = Number(params[0]);
        if (branchResult.get(cmd.indent) !== expected) {
          index = skipBranch(commands, index, cmd.indent);
        }
        break;
      }
      case 403: {
        if (branchResult.get(cmd.indent) !== 4) {
          index = skipBranch(commands, index, cmd.indent);
        }
        break;
      }
      case 404:
        break;
      case 111: {
        const result = evaluateCondition(params, state);
        branchResult.set(cmd.indent, result);
        trace.push({ index, code: 111, indent: cmd.indent, summary: `ConditionalBranch(kind=${String(params[0])}) -> ${String(result)}` });
        if (!result) {
          index = skipBranch(commands, index, cmd.indent);
        }
        break;
      }
      case 411: {
        if (branchResult.get(cmd.indent) === true) {
          index = skipBranch(commands, index, cmd.indent);
        }
        break;
      }
      case 412:
        break;
      case 112:
        trace.push({ index, code: 112, indent: cmd.indent, summary: 'LoopStart' });
        break;
      case 113: {
        const targetIndent = cmd.indent - 1;
        while (index + 1 < commands.length) {
          index += 1;
          if (commands[index].code === 413 && commands[index].indent <= targetIndent) break;
        }
        trace.push({ index, code: 113, indent: cmd.indent, summary: 'BreakLoop' });
        break;
      }
      case 413: {
        let cursor = index - 1;
        while (cursor >= 0 && !(commands[cursor].code === 112 && commands[cursor].indent === cmd.indent)) {
          cursor -= 1;
        }
        if (cursor >= 0) index = cursor;
        break;
      }
      case 115:
        stoppedReason = 'exitEventProcessing';
        trace.push({ index, code: 115, indent: cmd.indent, summary: 'ExitEventProcessing' });
        index = commands.length;
        continue;
      case 118:
        break;
      case 119: {
        const target = labelIndex.get(String(params[0] ?? ''));
        if (target !== undefined) {
          trace.push({ index, code: 119, indent: cmd.indent, summary: `JumpToLabel(${String(params[0])})` });
          index = target;
        }
        break;
      }
      case 121: {
        const startId = Number(params[0]);
        const endId = Number(params[1]);
        const value = Number(params[2]) === 0;
        for (let s = startId; s <= endId; s += 1) state.switches[s] = value;
        trace.push({ index, code: 121, indent: cmd.indent, summary: `ControlSwitches(${startId}..${endId} = ${String(value)})` });
        break;
      }
      case 122: {
        const startId = Number(params[0]);
        const endId = Number(params[1]);
        const op = Number(params[2]);
        const operandType = Number(params[3]);
        let operand = 0;
        if (operandType === 0) operand = Number(params[4] ?? 0);
        else if (operandType === 1) operand = state.variables[Number(params[4])] ?? 0;
        else if (operandType === 2) operand = Number(params[4] ?? 0);
        for (let v = startId; v <= endId; v += 1) {
          state.variables[v] = applyVariableOp(state.variables[v] ?? 0, op, operand);
        }
        trace.push({ index, code: 122, indent: cmd.indent, summary: `ControlVariables(${startId}..${endId}, op=${op}, val=${operand})` });
        break;
      }
      case 123: {
        const key = String(params[0]) as RmvaSelfSwitchKey;
        const value = Number(params[1]) === 0;
        if (key === 'A' || key === 'B' || key === 'C' || key === 'D') {
          state.selfSwitches[key] = value;
          trace.push({ index, code: 123, indent: cmd.indent, summary: `ControlSelfSwitch(${key} = ${String(value)})` });
        }
        break;
      }
      case 125: {
        const operation = Number(params[0]);
        const operandType = Number(params[1]);
        const rawAmount = operandType === 0 ? Number(params[2] ?? 0) : (state.variables[Number(params[2])] ?? 0);
        const delta = operation === 0 ? rawAmount : -rawAmount;
        state.gold = Math.max(0, state.gold + delta);
        trace.push({ index, code: 125, indent: cmd.indent, summary: `ChangeGold(${delta >= 0 ? '+' : ''}${delta} -> ${state.gold})` });
        break;
      }
      case 126: {
        const itemId = Number(params[0]);
        const operation = Number(params[1]);
        const operandType = Number(params[2]);
        const rawAmount = operandType === 0 ? Number(params[3] ?? 0) : (state.variables[Number(params[3])] ?? 0);
        const delta = operation === 0 ? rawAmount : -rawAmount;
        const nextCount = Math.max(0, (state.items[itemId] ?? 0) + delta);
        state.items[itemId] = nextCount;
        trace.push({ index, code: 126, indent: cmd.indent, summary: `ChangeItems(item=${itemId}, ${delta >= 0 ? '+' : ''}${delta} -> ${nextCount})` });
        break;
      }
      case 301: {
        const outcome = initial.battleOutcomes?.[battleCursor] ?? 'win';
        battleCursor += 1;
        branchResult.set(cmd.indent, outcome);
        trace.push({ index, code: 301, indent: cmd.indent, summary: `BattleProcessing -> ${outcome}` });
        break;
      }
      case 601:
        if (branchResult.get(cmd.indent) !== 'win') index = skipBranch(commands, index, cmd.indent);
        break;
      case 602:
        if (branchResult.get(cmd.indent) !== 'escape') index = skipBranch(commands, index, cmd.indent);
        break;
      case 603:
        if (branchResult.get(cmd.indent) !== 'lose') index = skipBranch(commands, index, cmd.indent);
        break;
      case 604:
        break;
      case 108:
      case 408:
        break;
      default:
        unsupported.add(cmd.code);
        trace.push({ index, code: cmd.code, indent: cmd.indent, summary: `UnsupportedCode(${cmd.code})` });
        break;
    }

    index += 1;
  }

  return {
    completed: stoppedReason !== 'maxStepsExceeded',
    stoppedReason,
    stepsExecuted,
    messages,
    choicesPresented,
    state,
    trace,
    unsupportedCodes: Array.from(unsupported).sort((a, b) => a - b)
  };
}
