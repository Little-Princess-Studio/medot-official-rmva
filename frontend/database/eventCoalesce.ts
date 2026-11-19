/**
 * Wave-1 rich-node coalescing for the RGSS ⇄ flowchart converter.
 *
 * RGSS encodes some logical "commands" as a RUN of sibling event commands at the
 * same indent: a Show Text is `101` (header) + N×`401` (text lines); a Comment is
 * `108` + N×`408`. Wave 0 rendered each as its own `rmva.command` node. Wave 1
 * collapses each run into ONE rich, editable node (e.g. `rmva.text`) and expands
 * it back on export.
 *
 * A {@link RichCoalescer} is a reversible rule:
 *   match():  a run of sibling {@link CommandTreeNode}s → one node's params
 *   expand(): those params → the original RmvaEventCommand[] (the run)
 *
 * The byte-identity contract (Wave 0 D3) is preserved because `match` retains the
 * origin commands verbatim under `params.__rmvaRun`, and `expand` returns them
 * UNCHANGED unless the node was edited (`params.__rmvaDirty === true`), in which
 * case it regenerates a valid RGSS command list from the edited fields. Thus:
 *
 *     expand(match(run).params) deep-equals run        // when not dirty
 *
 * which keeps `flatten(build(tree)) === tree` for trees containing these runs.
 *
 * Wave-1 coalescers only match LEAF runs (no nested children), so they never hide
 * a block body. Branching commands (111/102/112/301) stay as structural nodes.
 */

import type { RmvaEventCommand } from '../eventCommands';
import type { CommandTreeNode } from './eventTree';

/** Result of a successful coalesce match. */
export interface CoalesceMatch {
  /** Number of consecutive sibling nodes consumed by the rich node. */
  consumed: number;
  /** The rich node's `data.params` (editable fields + retained origin run). */
  params: Record<string, unknown>;
}

/** A reversible rule that folds a run of sibling commands into one rich node. */
export interface RichCoalescer {
  /** Plugin node `type` produced (e.g. `rmva.text`). */
  nodeType: string;
  /** Try to match a sibling run at `index`; return the match or null. */
  match(siblings: readonly CommandTreeNode[], index: number): CoalesceMatch | null;
  /** Expand rich-node params back to the flat command list (inverse of match). */
  expand(params: Record<string, unknown>): RmvaEventCommand[];
}

// --- Command codes --------------------------------------------------------
const SHOW_TEXT = 101;
const TEXT_DATA = 401;
const COMMENT = 108;
const COMMENT_DATA = 408;
const CONTROL_SWITCHES = 121;
const CONTROL_VARIABLES = 122;
const CONTROL_SELF_SWITCH = 123;
const CHANGE_GOLD = 125;
const CHANGE_ITEMS = 126;
const CHANGE_WEAPONS = 127;
const CHANGE_ARMORS = 128;
const LABEL = 118;
const JUMP_TO_LABEL = 119;
const TRANSFER_PLAYER = 201;
const SET_MOVE_ROUTE = 205;
const MOVE_ROUTE_DATA = 505;
const TINT_SCREEN = 223;
const FLASH_SCREEN = 224;
const SHAKE_SCREEN = 225;
const WAIT = 230;
const SHOW_PICTURE = 231;
const MOVE_PICTURE = 232;
const ROTATE_PICTURE = 233;
const TINT_PICTURE = 234;
const ERASE_PICTURE = 235;
const SET_WEATHER = 236;
const CHANGE_PARALLAX = 284;
const GET_LOCATION_INFO = 285;
const FADEOUT_BGM = 242;
const FADEOUT_BGS = 246;
const PLAY_BGM = 241;
const PLAY_BGS = 245;
const PLAY_ME = 249;
const PLAY_SE = 250;
const NAME_INPUT = 303;
const CHANGE_HP = 311;
const CHANGE_MP = 312;
const CHANGE_STATE = 313;
const RECOVER_ALL = 314;
const CHANGE_EXP = 315;
const CHANGE_LEVEL = 316;
const CHANGE_SKILLS = 318;
const CHANGE_ACTOR_GRAPHIC = 322;
const CHANGE_VEHICLE_GRAPHIC = 323;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCommand(value: unknown): value is RmvaEventCommand {
  return (
    isRecord(value) &&
    typeof value.code === 'number' &&
    typeof value.indent === 'number' &&
    Array.isArray(value.parameters)
  );
}

/** A retained origin run is an array of commands. */
function retainedRun(params: Record<string, unknown>): RmvaEventCommand[] | null {
  const run = params.__rmvaRun;
  if (Array.isArray(run) && run.every(isCommand)) return run as RmvaEventCommand[];
  return null;
}

function runIndent(params: Record<string, unknown>, fallback = 0): number {
  const run = retainedRun(params);
  if (run !== null && run.length > 0) return run[0].indent;
  return typeof params.__rmvaIndent === 'number' ? params.__rmvaIndent : fallback;
}

function firstString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Collect a leaf run: a `headCode` command followed by zero or more `dataCode`
 * continuation commands, all childless. Returns the commands, or null if the head
 * doesn't match.
 */
function collectLeafRun(
  siblings: readonly CommandTreeNode[],
  index: number,
  headCode: number,
  dataCode: number
): RmvaEventCommand[] | null {
  const head = siblings[index];
  if (head === undefined || head.command.code !== headCode || head.children.length > 0) {
    return null;
  }

  const run: RmvaEventCommand[] = [head.command];
  let cursor = index + 1;
  while (cursor < siblings.length) {
    const next = siblings[cursor];
    if (next.command.code !== dataCode || next.children.length > 0) break;
    run.push(next.command);
    cursor += 1;
  }
  return run;
}

// --- Show Text (101 + 401×N) ----------------------------------------------

/** `rmva.text` node type. */
export const RMVA_TEXT_NODE_TYPE = 'rmva.text';

export const textCoalescer: RichCoalescer = {
  nodeType: RMVA_TEXT_NODE_TYPE,

  match(siblings, index) {
    const run = collectLeafRun(siblings, index, SHOW_TEXT, TEXT_DATA);
    if (run === null) return null;

    const header = run[0];
    const lines = run.slice(1).map((command) => firstString(command.parameters[0]));

    return {
      consumed: run.length,
      params: {
        __rmvaRun: run,
        faceName: header.parameters[0] ?? '',
        faceIndex: typeof header.parameters[1] === 'number' ? header.parameters[1] : 0,
        background: typeof header.parameters[2] === 'number' ? header.parameters[2] : 0,
        position: typeof header.parameters[3] === 'number' ? header.parameters[3] : 2,
        text: lines.join('\n')
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const header: RmvaEventCommand = {
      code: SHOW_TEXT,
      indent,
      parameters: [
        params.faceName ?? '',
        typeof params.faceIndex === 'number' ? params.faceIndex : 0,
        typeof params.background === 'number' ? params.background : 0,
        typeof params.position === 'number' ? params.position : 2
      ]
    };

    const text = firstString(params.text);
    const lines = text.length === 0 ? [] : text.split('\n');
    const out: RmvaEventCommand[] = [header];
    for (const line of lines) {
      out.push({ code: TEXT_DATA, indent, parameters: [line] });
    }
    return out;
  }
};

// --- Comment (108 + 408×N) ------------------------------------------------

/** `rmva.comment` node type. */
export const RMVA_COMMENT_NODE_TYPE = 'rmva.comment';

export const commentCoalescer: RichCoalescer = {
  nodeType: RMVA_COMMENT_NODE_TYPE,

  match(siblings, index) {
    const run = collectLeafRun(siblings, index, COMMENT, COMMENT_DATA);
    if (run === null) return null;

    const lines = run.map((command) => firstString(command.parameters[0]));
    return {
      consumed: run.length,
      params: {
        __rmvaRun: run,
        text: lines.join('\n')
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const text = firstString(params.text);
    const lines = text.length === 0 ? [''] : text.split('\n');

    return lines.map((line, lineIndex) => ({
      code: lineIndex === 0 ? COMMENT : COMMENT_DATA,
      indent,
      parameters: [line]
    }));
  }
};

// --- Single-command leaf coalescers (Wave 2) ------------------------------
//
// A single command (no continuation rows) can also become a rich editable node.
// These match one leaf command of a given code, retain it under `__rmvaRun` for
// byte-identical replay, and regenerate from edited fields when `__rmvaDirty`.

/** Match a single leaf command of `code` at `index` (no children). */
function matchSingleLeaf(
  siblings: readonly CommandTreeNode[],
  index: number,
  code: number
): RmvaEventCommand | null {
  const node = siblings[index];
  if (node === undefined || node.command.code !== code || node.children.length > 0) return null;
  return node.command;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Clamp a number into an inclusive integer range. */
function clampRange(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** `rmva.switch` node type — Control Switches (121). */
export const RMVA_SWITCH_NODE_TYPE = 'rmva.switch';

export const switchCoalescer: RichCoalescer = {
  nodeType: RMVA_SWITCH_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CONTROL_SWITCHES);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        startId: asNumber(command.parameters[0], 1),
        endId: asNumber(command.parameters[1], 1),
        value: asNumber(command.parameters[2], 0) // 0 = ON, 1 = OFF
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const startId = asNumber(params.startId, 1);
    const endId = asNumber(params.endId, startId);
    const value = asNumber(params.value, 0) === 0 ? 0 : 1;
    return [{ code: CONTROL_SWITCHES, indent, parameters: [startId, endId, value] }];
  }
};

/** `rmva.selfSwitch` node type — Control Self Switch (123). */
export const RMVA_SELF_SWITCH_NODE_TYPE = 'rmva.selfSwitch';

const SELF_SWITCH_CHARS = ['A', 'B', 'C', 'D'];

export const selfSwitchCoalescer: RichCoalescer = {
  nodeType: RMVA_SELF_SWITCH_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CONTROL_SELF_SWITCH);
    if (command === null) return null;
    const ch = command.parameters[0];
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        ch: typeof ch === 'string' && SELF_SWITCH_CHARS.includes(ch) ? ch : 'A',
        value: asNumber(command.parameters[1], 0) // 0 = ON, 1 = OFF
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const ch = typeof params.ch === 'string' && SELF_SWITCH_CHARS.includes(params.ch) ? params.ch : 'A';
    const value = asNumber(params.value, 0) === 0 ? 0 : 1;
    return [{ code: CONTROL_SELF_SWITCH, indent, parameters: [ch, value] }];
  }
};

/** `rmva.wait` node type — Wait (230). */
export const RMVA_WAIT_NODE_TYPE = 'rmva.wait';

export const waitCoalescer: RichCoalescer = {
  nodeType: RMVA_WAIT_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, WAIT);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        frames: asNumber(command.parameters[0], 60)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const frames = Math.max(0, Math.round(asNumber(params.frames, 60)));
    return [{ code: WAIT, indent, parameters: [frames] }];
  }
};

/** `rmva.gold` node type — Change Gold (125). */
export const RMVA_GOLD_NODE_TYPE = 'rmva.gold';

export const goldCoalescer: RichCoalescer = {
  nodeType: RMVA_GOLD_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CHANGE_GOLD);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        operation: asNumber(command.parameters[0], 0), // 0 = increase, 1 = decrease
        operandType: asNumber(command.parameters[1], 0), // 0 = constant, 1 = variable
        operand: asNumber(command.parameters[2], 0)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const operation = asNumber(params.operation, 0) === 0 ? 0 : 1;
    const operandType = asNumber(params.operandType, 0) === 0 ? 0 : 1;
    const operand = asNumber(params.operand, 0);
    return [{ code: CHANGE_GOLD, indent, parameters: [operation, operandType, operand] }];
  }
};

/** `rmva.transfer` node type — Transfer Player (201). */
export const RMVA_TRANSFER_NODE_TYPE = 'rmva.transfer';

export const transferCoalescer: RichCoalescer = {
  nodeType: RMVA_TRANSFER_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, TRANSFER_PLAYER);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        designation: asNumber(command.parameters[0], 0), // 0 = direct, 1 = by variable
        mapId: asNumber(command.parameters[1], 1),
        x: asNumber(command.parameters[2], 0),
        y: asNumber(command.parameters[3], 0),
        direction: asNumber(command.parameters[4], 0), // 0 = retain, 2/4/6/8
        fade: asNumber(command.parameters[5], 0) // 0 = black, 1 = white, 2 = none
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: TRANSFER_PLAYER,
        indent,
        parameters: [
          asNumber(params.designation, 0) === 0 ? 0 : 1,
          asNumber(params.mapId, 1),
          asNumber(params.x, 0),
          asNumber(params.y, 0),
          asNumber(params.direction, 0),
          asNumber(params.fade, 0)
        ]
      }
    ];
  }
};

// --- Gain-item family (126 items / 127 weapons / 128 armors) --------------
//
// All three share `[id, operation, operandType, operand (, includeEquip)]` and
// the operate_value(operation, operandType, operand) amount semantics. Weapons
// and armors carry a 5th `includeEquip` flag; items do not.

/** `rmva.item` / `rmva.weapon` / `rmva.armor` node types. */
export const RMVA_ITEM_NODE_TYPE = 'rmva.item';
export const RMVA_WEAPON_NODE_TYPE = 'rmva.weapon';
export const RMVA_ARMOR_NODE_TYPE = 'rmva.armor';

function gainItemCoalescer(nodeType: string, code: number, withEquip: boolean): RichCoalescer {
  return {
    nodeType,

    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      const params: Record<string, unknown> = {
        __rmvaRun: [command],
        dataId: asNumber(command.parameters[0], 1),
        operation: asNumber(command.parameters[1], 0), // 0 = increase, 1 = decrease
        operandType: asNumber(command.parameters[2], 0), // 0 = constant, 1 = variable
        operand: asNumber(command.parameters[3], 1)
      };
      if (withEquip) {
        params.includeEquip = command.parameters[4] === true;
      }
      return { consumed: 1, params };
    },

    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;

      const indent = runIndent(params);
      const parameters: unknown[] = [
        asNumber(params.dataId, 1),
        asNumber(params.operation, 0) === 0 ? 0 : 1,
        asNumber(params.operandType, 0) === 0 ? 0 : 1,
        asNumber(params.operand, 1)
      ];
      if (withEquip) {
        parameters.push(params.includeEquip === true);
      }
      return [{ code, indent, parameters }];
    }
  };
}

export const itemCoalescer: RichCoalescer = gainItemCoalescer(RMVA_ITEM_NODE_TYPE, CHANGE_ITEMS, false);
export const weaponCoalescer: RichCoalescer = gainItemCoalescer(RMVA_WEAPON_NODE_TYPE, CHANGE_WEAPONS, true);
export const armorCoalescer: RichCoalescer = gainItemCoalescer(RMVA_ARMOR_NODE_TYPE, CHANGE_ARMORS, true);

// --- Control Variables (122) ----------------------------------------------
//
// `[startId, endId, operationType, operandKind, ...operandArgs]`. The operand is
// VARIABLE-ARITY by `operandKind` (param[3]):
//   0 constant  -> [4] value
//   1 variable  -> [4] varId
//   2 random    -> [4] min, [5] max
//   3 gameData  -> [4], [5], [6]
//   4 script    -> [4] script string
//
// The rich node only authors the SAFE common fields (range, operation) plus the
// constant value when operandKind === 0. For kinds 1-4 it PRESERVES the original
// operand tail verbatim (retain-and-replay), so editing range/operation never
// corrupts a random/gameData/script operand and byte-identity holds for all kinds.

/** `rmva.variable` node type — Control Variables (122). */
export const RMVA_VARIABLE_NODE_TYPE = 'rmva.variable';

/** Operand kind where editing a single constant value is safe. */
const VARIABLE_OPERAND_CONSTANT = 0;

export const variableCoalescer: RichCoalescer = {
  nodeType: RMVA_VARIABLE_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CONTROL_VARIABLES);
    if (command === null) return null;
    const operandKind = asNumber(command.parameters[3], 0);
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        // The full origin operand tail (params[4..]) is preserved for replay.
        __rmvaOperandArgs: command.parameters.slice(4),
        startId: asNumber(command.parameters[0], 1),
        endId: asNumber(command.parameters[1], 1),
        operationType: asNumber(command.parameters[2], 0), // 0=set,1=+,2=-,3=*,4=/,5=%
        operandKind,
        // Constant value is editable only when operandKind === 0.
        constantValue: operandKind === VARIABLE_OPERAND_CONSTANT ? asNumber(command.parameters[4], 0) : 0
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const startId = asNumber(params.startId, 1);
    const endId = asNumber(params.endId, startId);
    const operationType = clampRange(asNumber(params.operationType, 0), 0, 5);
    const operandKind = asNumber(params.operandKind, 0);

    // Constant operand: author a fresh single value. Any other kind: replay the
    // preserved operand tail verbatim so variable/random/gameData/script operands
    // are never corrupted by editing the range/operation here.
    const operandArgs = operandKind === VARIABLE_OPERAND_CONSTANT
      ? [asNumber(params.constantValue, 0)]
      : (Array.isArray(params.__rmvaOperandArgs) ? params.__rmvaOperandArgs : []);

    return [{ code: CONTROL_VARIABLES, indent, parameters: [startId, endId, operationType, operandKind, ...operandArgs] }];
  }
};

// --- Label (118) / Jump to Label (119) ------------------------------------
//
// Both carry a single `[labelName]` string. A shared factory builds the two
// near-identical coalescers.

/** `rmva.label` / `rmva.jump` node types. */
export const RMVA_LABEL_NODE_TYPE = 'rmva.label';
export const RMVA_JUMP_NODE_TYPE = 'rmva.jump';

function labelNameCoalescer(nodeType: string, code: number): RichCoalescer {
  return {
    nodeType,

    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      return {
        consumed: 1,
        params: {
          __rmvaRun: [command],
          name: firstString(command.parameters[0])
        }
      };
    },

    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;

      const indent = runIndent(params);
      return [{ code, indent, parameters: [firstString(params.name)] }];
    }
  };
}

export const labelCoalescer: RichCoalescer = labelNameCoalescer(RMVA_LABEL_NODE_TYPE, LABEL);
export const jumpCoalescer: RichCoalescer = labelNameCoalescer(RMVA_JUMP_NODE_TYPE, JUMP_TO_LABEL);

// --- Shake Screen (225) ---------------------------------------------------
//
// `[power, speed, duration]` — all plain numbers (duration also acts as the
// implicit wait flag in the interpreter).

/** `rmva.shake` node type — Shake Screen (225). */
export const RMVA_SHAKE_NODE_TYPE = 'rmva.shake';

export const shakeCoalescer: RichCoalescer = {
  nodeType: RMVA_SHAKE_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, SHAKE_SCREEN);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        power: asNumber(command.parameters[0], 5),
        speed: asNumber(command.parameters[1], 5),
        duration: asNumber(command.parameters[2], 60)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: SHAKE_SCREEN,
        indent,
        parameters: [
          clampRange(asNumber(params.power, 5), 0, 9),
          clampRange(asNumber(params.speed, 5), 0, 9),
          Math.max(0, Math.round(asNumber(params.duration, 60)))
        ]
      }
    ];
  }
};

// --- Actor stat family (311 Change HP / 312 Change MP / 314 Recover All) ---
//
// 311 `[actorDesig, actorId, operation, operandType, operand, allowKnockout]`
// 312 `[actorDesig, actorId, operation, operandType, operand]` (no knockout)
// 314 `[actorDesig, actorId]`
// actorDesig: 0 = fixed actorId (0 means whole party), 1 = actorId is a variable.
// HP/MP share the operate_value(operation, operandType, operand) amount trio.
// The rich node edits the amount only in constant mode; variable-operand and the
// variable actor designation are preserved verbatim (retain-and-replay).

/** `rmva.changeHp` / `rmva.changeMp` / `rmva.recoverAll` node types. */
export const RMVA_CHANGE_HP_NODE_TYPE = 'rmva.changeHp';
export const RMVA_CHANGE_MP_NODE_TYPE = 'rmva.changeMp';
export const RMVA_RECOVER_ALL_NODE_TYPE = 'rmva.recoverAll';
export const RMVA_CHANGE_EXP_NODE_TYPE = 'rmva.changeExp';
export const RMVA_CHANGE_LEVEL_NODE_TYPE = 'rmva.changeLevel';

/**
 * Actor value-change coalescer for `[actorDesig, actorId, operation, operandType,
 * operand (, flag)]`. `flagKey` names the optional boolean 6th param — HP uses
 * `allowKnockout`, EXP/Level use `showLevelUp`; MP passes `undefined` (no flag).
 */
function changeStatCoalescer(nodeType: string, code: number, flagKey?: string): RichCoalescer {
  return {
    nodeType,

    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      const operandType = asNumber(command.parameters[3], 0);
      const params: Record<string, unknown> = {
        __rmvaRun: [command],
        actorDesignation: asNumber(command.parameters[0], 0),
        actorId: asNumber(command.parameters[1], 0),
        operation: asNumber(command.parameters[2], 0), // 0 = increase, 1 = decrease
        operandType,
        constantValue: operandType === 0 ? asNumber(command.parameters[4], 0) : 0
      };
      if (flagKey !== undefined) {
        params[flagKey] = command.parameters[5] === true;
      }
      return { consumed: 1, params };
    },

    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;

      const indent = runIndent(params);
      const operandType = asNumber(params.operandType, 0);
      // Constant operand: author a fresh value. Variable operand: replay the
      // preserved original operand from __rmvaRun (never corrupt a var operand).
      const operand = operandType === 0
        ? asNumber(params.constantValue, 0)
        : (run !== null ? asNumber(run[0].parameters[4], 0) : 0);
      const parameters: unknown[] = [
        asNumber(params.actorDesignation, 0),
        asNumber(params.actorId, 0),
        asNumber(params.operation, 0) === 0 ? 0 : 1,
        operandType,
        operand
      ];
      if (flagKey !== undefined) {
        parameters.push(params[flagKey] === true);
      }
      return [{ code, indent, parameters }];
    }
  };
}

export const changeHpCoalescer: RichCoalescer = changeStatCoalescer(RMVA_CHANGE_HP_NODE_TYPE, CHANGE_HP, 'allowKnockout');
export const changeMpCoalescer: RichCoalescer = changeStatCoalescer(RMVA_CHANGE_MP_NODE_TYPE, CHANGE_MP);
export const changeExpCoalescer: RichCoalescer = changeStatCoalescer(RMVA_CHANGE_EXP_NODE_TYPE, CHANGE_EXP, 'showLevelUp');
export const changeLevelCoalescer: RichCoalescer = changeStatCoalescer(RMVA_CHANGE_LEVEL_NODE_TYPE, CHANGE_LEVEL, 'showLevelUp');

/** `rmva.recoverAll` (314) — just an actor designation + id. */
export const recoverAllCoalescer: RichCoalescer = {
  nodeType: RMVA_RECOVER_ALL_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, RECOVER_ALL);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        actorDesignation: asNumber(command.parameters[0], 0),
        actorId: asNumber(command.parameters[1], 0)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: RECOVER_ALL,
        indent,
        parameters: [asNumber(params.actorDesignation, 0), asNumber(params.actorId, 0)]
      }
    ];
  }
};

// --- Actor add/remove family (313 Change State / 318 Change Skills) --------
//
// Both share `[actorDesig, actorId, operation, dataId]` where operation is
// 0 = add/learn, 1 = remove/forget. 313's dataId is a stateId; 318's a skillId.
// A shared factory builds the two near-identical coalescers.

/** `rmva.changeState` / `rmva.changeSkills` node types. */
export const RMVA_CHANGE_STATE_NODE_TYPE = 'rmva.changeState';
export const RMVA_CHANGE_SKILLS_NODE_TYPE = 'rmva.changeSkills';

function actorAddRemoveCoalescer(nodeType: string, code: number): RichCoalescer {
  return {
    nodeType,

    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      return {
        consumed: 1,
        params: {
          __rmvaRun: [command],
          actorDesignation: asNumber(command.parameters[0], 0),
          actorId: asNumber(command.parameters[1], 0),
          operation: asNumber(command.parameters[2], 0), // 0 = add/learn, 1 = remove/forget
          dataId: asNumber(command.parameters[3], 1)
        }
      };
    },

    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;

      const indent = runIndent(params);
      return [
        {
          code,
          indent,
          parameters: [
            asNumber(params.actorDesignation, 0),
            asNumber(params.actorId, 0),
            asNumber(params.operation, 0) === 0 ? 0 : 1,
            asNumber(params.dataId, 1)
          ]
        }
      ];
    }
  };
}

export const changeStateCoalescer: RichCoalescer = actorAddRemoveCoalescer(RMVA_CHANGE_STATE_NODE_TYPE, CHANGE_STATE);
export const changeSkillsCoalescer: RichCoalescer = actorAddRemoveCoalescer(RMVA_CHANGE_SKILLS_NODE_TYPE, CHANGE_SKILLS);

// --- Name Input Processing (303) ------------------------------------------
//
// `[actorId, maxChars]` — opens the name-entry scene for a fixed actor with a
// character-count cap. Both are plain numbers.

/** `rmva.nameInput` node type — Name Input Processing (303). */
export const RMVA_NAME_INPUT_NODE_TYPE = 'rmva.nameInput';

export const nameInputCoalescer: RichCoalescer = {
  nodeType: RMVA_NAME_INPUT_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, NAME_INPUT);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        actorId: asNumber(command.parameters[0], 1),
        maxChars: asNumber(command.parameters[1], 8)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: NAME_INPUT,
        indent,
        parameters: [asNumber(params.actorId, 1), clampRange(asNumber(params.maxChars, 8), 1, 16)]
      }
    ];
  }
};

// --- Picture family (231 Show / 233 Rotate / 235 Erase) -------------------
//
// 231 `[id, name, origin, desig, x, y, zoomX, zoomY, opacity, blend]`
//   desig: 0 = direct (x,y are literal), 1 = variable (x,y are variable ids).
// 233 `[id, speed]`  (rotation speed; +/- for direction)
// 235 `[id]`
// All params are plain numbers/strings, so the node authors every field. When the
// picture uses a VARIABLE position (desig === 1) the x/y fields hold variable ids;
// editing them stays consistent because `desig` is itself an editable field.

/** `rmva.showPicture` / `rmva.rotatePicture` / `rmva.erasePicture` node types. */
export const RMVA_SHOW_PICTURE_NODE_TYPE = 'rmva.showPicture';
export const RMVA_ROTATE_PICTURE_NODE_TYPE = 'rmva.rotatePicture';
export const RMVA_ERASE_PICTURE_NODE_TYPE = 'rmva.erasePicture';

export const showPictureCoalescer: RichCoalescer = {
  nodeType: RMVA_SHOW_PICTURE_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, SHOW_PICTURE);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        pictureId: asNumber(command.parameters[0], 1),
        name: firstString(command.parameters[1]),
        origin: asNumber(command.parameters[2], 0), // 0 = upper-left, 1 = center
        designation: asNumber(command.parameters[3], 0), // 0 = direct, 1 = variable
        x: asNumber(command.parameters[4], 0),
        y: asNumber(command.parameters[5], 0),
        zoomX: asNumber(command.parameters[6], 100),
        zoomY: asNumber(command.parameters[7], 100),
        opacity: asNumber(command.parameters[8], 255),
        blend: asNumber(command.parameters[9], 0) // 0 = normal, 1 = add, 2 = sub
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: SHOW_PICTURE,
        indent,
        parameters: [
          asNumber(params.pictureId, 1),
          firstString(params.name),
          clampRange(asNumber(params.origin, 0), 0, 1),
          asNumber(params.designation, 0) === 0 ? 0 : 1,
          asNumber(params.x, 0),
          asNumber(params.y, 0),
          asNumber(params.zoomX, 100),
          asNumber(params.zoomY, 100),
          clampRange(asNumber(params.opacity, 255), 0, 255),
          clampRange(asNumber(params.blend, 0), 0, 2)
        ]
      }
    ];
  }
};

export const rotatePictureCoalescer: RichCoalescer = {
  nodeType: RMVA_ROTATE_PICTURE_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, ROTATE_PICTURE);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        pictureId: asNumber(command.parameters[0], 1),
        speed: asNumber(command.parameters[1], 0)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: ROTATE_PICTURE,
        indent,
        parameters: [asNumber(params.pictureId, 1), Math.round(asNumber(params.speed, 0))]
      }
    ];
  }
};

export const erasePictureCoalescer: RichCoalescer = {
  nodeType: RMVA_ERASE_PICTURE_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, ERASE_PICTURE);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        pictureId: asNumber(command.parameters[0], 1)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [{ code: ERASE_PICTURE, indent, parameters: [asNumber(params.pictureId, 1)] }];
  }
};

// --- Audio fade family (242 Fadeout BGM / 246 Fadeout BGS) -----------------
//
// Both carry `[seconds]` (fade duration). A shared factory builds the two.

/** `rmva.fadeoutBgm` / `rmva.fadeoutBgs` node types. */
export const RMVA_FADEOUT_BGM_NODE_TYPE = 'rmva.fadeoutBgm';
export const RMVA_FADEOUT_BGS_NODE_TYPE = 'rmva.fadeoutBgs';

function audioFadeCoalescer(nodeType: string, code: number): RichCoalescer {
  return {
    nodeType,

    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      return {
        consumed: 1,
        params: {
          __rmvaRun: [command],
          seconds: asNumber(command.parameters[0], 0)
        }
      };
    },

    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;

      const indent = runIndent(params);
      return [{ code, indent, parameters: [Math.max(0, Math.round(asNumber(params.seconds, 0)))] }];
    }
  };
}

export const fadeoutBgmCoalescer: RichCoalescer = audioFadeCoalescer(RMVA_FADEOUT_BGM_NODE_TYPE, FADEOUT_BGM);
export const fadeoutBgsCoalescer: RichCoalescer = audioFadeCoalescer(RMVA_FADEOUT_BGS_NODE_TYPE, FADEOUT_BGS);

// --- Screen/picture color family (223 Tint / 224 Flash / 234 Picture Tint) --
//
// 223 `[Tone,  duration, wait]`         — screen tone change
// 224 `[Color, duration, wait]`         — screen flash
// 234 `[pictureId, Tone, duration, wait]` — picture tone change
//
// params[0] (223/224) or params[1] (234) is a Ruby OBJECT (Tone/Color). The rich
// node edits ONLY the plain `duration` (frames) and `wait` (bool) fields; the
// color object is PRESERVED VERBATIM under `__rmvaColorObject` and replayed on
// export, so byte-identity holds without reconstructing the Ruby object. Picture
// tint also authors the plain `pictureId`.

/** `rmva.tintScreen` / `rmva.flashScreen` / `rmva.tintPicture` node types. */
export const RMVA_TINT_SCREEN_NODE_TYPE = 'rmva.tintScreen';
export const RMVA_FLASH_SCREEN_NODE_TYPE = 'rmva.flashScreen';
export const RMVA_TINT_PICTURE_NODE_TYPE = 'rmva.tintPicture';

/**
 * Screen tint/flash coalescer for `[color, duration, wait]`. The color object at
 * params[0] is preserved verbatim; only duration/wait are editable.
 */
function screenColorCoalescer(nodeType: string, code: number): RichCoalescer {
  return {
    nodeType,

    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      return {
        consumed: 1,
        params: {
          __rmvaRun: [command],
          // Preserve the Ruby Tone/Color object verbatim for replay.
          __rmvaColorObject: command.parameters[0],
          duration: asNumber(command.parameters[1], 60),
          wait: command.parameters[2] === true
        }
      };
    },

    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;

      const indent = runIndent(params);
      const colorObject = '__rmvaColorObject' in params
        ? params.__rmvaColorObject
        : (run !== null ? run[0].parameters[0] : null);
      return [
        {
          code,
          indent,
          parameters: [colorObject, Math.max(0, Math.round(asNumber(params.duration, 60))), params.wait === true]
        }
      ];
    }
  };
}

export const tintScreenCoalescer: RichCoalescer = screenColorCoalescer(RMVA_TINT_SCREEN_NODE_TYPE, TINT_SCREEN);
export const flashScreenCoalescer: RichCoalescer = screenColorCoalescer(RMVA_FLASH_SCREEN_NODE_TYPE, FLASH_SCREEN);

/**
 * Picture tint (234) — `[pictureId, Tone, duration, wait]`. The Tone object at
 * params[1] is preserved verbatim; pictureId/duration/wait are editable.
 */
export const tintPictureCoalescer: RichCoalescer = {
  nodeType: RMVA_TINT_PICTURE_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, TINT_PICTURE);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        pictureId: asNumber(command.parameters[0], 1),
        // Preserve the Ruby Tone object verbatim for replay.
        __rmvaColorObject: command.parameters[1],
        duration: asNumber(command.parameters[2], 60),
        wait: command.parameters[3] === true
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const colorObject = '__rmvaColorObject' in params
      ? params.__rmvaColorObject
      : (run !== null ? run[0].parameters[1] : null);
    return [
      {
        code: TINT_PICTURE,
        indent,
        parameters: [
          asNumber(params.pictureId, 1),
          colorObject,
          Math.max(0, Math.round(asNumber(params.duration, 60))),
          params.wait === true
        ]
      }
    ];
  }
};

// --- Audio play family (241 BGM / 245 BGS / 249 ME / 250 SE) ---------------
//
// Each carries a single `RPG::AudioFile` object at params[0] with `@name`
// (string), `@volume` (int), `@pitch` (int) ivars. The rich node edits those
// three ivars while PRESERVING the object's `__class`/`__id` and any other ivars
// verbatim: on export we clone the original object graph and overwrite only the
// three edited ivars, so byte-identity holds when unedited and edits stay valid
// RPG::AudioFile objects without reconstructing the class from scratch.

/** `rmva.playBgm` / `rmva.playBgs` / `rmva.playMe` / `rmva.playSe` node types. */
export const RMVA_PLAY_BGM_NODE_TYPE = 'rmva.playBgm';
export const RMVA_PLAY_BGS_NODE_TYPE = 'rmva.playBgs';
export const RMVA_PLAY_ME_NODE_TYPE = 'rmva.playMe';
export const RMVA_PLAY_SE_NODE_TYPE = 'rmva.playSe';

function audioIvars(audioObject: unknown): Record<string, unknown> {
  if (typeof audioObject !== 'object' || audioObject === null) return {};
  const ivars = (audioObject as { ivars?: unknown }).ivars;
  return isRecord(ivars) ? ivars : {};
}

function audioPlayCoalescer(nodeType: string, code: number): RichCoalescer {
  return {
    nodeType,

    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      const ivars = audioIvars(command.parameters[0]);
      return {
        consumed: 1,
        params: {
          __rmvaRun: [command],
          // Preserve the whole RPG::AudioFile object for class/id/extra-ivar replay.
          __rmvaAudioObject: command.parameters[0],
          name: firstString(ivars['@name']),
          volume: asNumber(ivars['@volume'], 100),
          pitch: asNumber(ivars['@pitch'], 100)
        }
      };
    },

    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;

      const indent = runIndent(params);
      const original = '__rmvaAudioObject' in params
        ? params.__rmvaAudioObject
        : (run !== null ? run[0].parameters[0] : null);
      // Clone the original object graph and overwrite only the three edited ivars,
      // keeping __class/__id and any other ivars intact.
      const base = isRecord(original) ? original : { __class: 'RPG::AudioFile' };
      const baseIvars = isRecord(base.ivars) ? base.ivars : {};
      const audioObject = {
        ...base,
        ivars: {
          ...baseIvars,
          '@name': firstString(params.name),
          '@volume': asNumber(params.volume, 100),
          '@pitch': asNumber(params.pitch, 100)
        }
      };
      return [{ code, indent, parameters: [audioObject] }];
    }
  };
}

export const playBgmCoalescer: RichCoalescer = audioPlayCoalescer(RMVA_PLAY_BGM_NODE_TYPE, PLAY_BGM);
export const playBgsCoalescer: RichCoalescer = audioPlayCoalescer(RMVA_PLAY_BGS_NODE_TYPE, PLAY_BGS);
export const playMeCoalescer: RichCoalescer = audioPlayCoalescer(RMVA_PLAY_ME_NODE_TYPE, PLAY_ME);
export const playSeCoalescer: RichCoalescer = audioPlayCoalescer(RMVA_PLAY_SE_NODE_TYPE, PLAY_SE);

// --- Set Move Route (205 + 505×N) -----------------------------------------
//
// 205 `[charId, RPG::MoveRoute]` — the head carries the target character id and
// the whole MoveRoute object. RPG editors ALSO emit one `505` sibling per move
// command for display; those rows mirror `MoveRoute.@list` and must be preserved.
//
// This is the nested move-command sub-language, so the rich node NEVER authors the
// move-command list. It preserves the MoveRoute object AND every 505 row verbatim
// (retain-and-replay), editing ONLY the plain `charId` and the three top-level
// MoveRoute flags (`@repeat`, `@skippable`, `@wait`). On export we clone the
// original MoveRoute graph and overwrite just those flag ivars, keeping `@list`
// and the object's class/id intact — so byte-identity holds when unedited and
// edits stay valid without touching the sub-language.

/** `rmva.moveRoute` node type — Set Move Route (205 + 505×N). */
export const RMVA_MOVE_ROUTE_NODE_TYPE = 'rmva.moveRoute';

function moveRouteIvars(routeObject: unknown): Record<string, unknown> {
  if (typeof routeObject !== 'object' || routeObject === null) return {};
  const ivars = (routeObject as { ivars?: unknown }).ivars;
  return isRecord(ivars) ? ivars : {};
}

export const moveRouteCoalescer: RichCoalescer = {
  nodeType: RMVA_MOVE_ROUTE_NODE_TYPE,

  match(siblings, index) {
    const run = collectLeafRun(siblings, index, SET_MOVE_ROUTE, MOVE_ROUTE_DATA);
    if (run === null) return null;

    const head = run[0];
    const routeObject = head.parameters[1];
    const ivars = moveRouteIvars(routeObject);
    return {
      consumed: run.length,
      params: {
        __rmvaRun: run,
        // Preserve the whole MoveRoute object for @list/class/id replay.
        __rmvaRouteObject: routeObject,
        charId: asNumber(head.parameters[0], 0),
        repeat: ivars['@repeat'] === true,
        skippable: ivars['@skippable'] === true,
        wait: ivars['@wait'] === true
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;
    if (run === null) return [];

    const indent = run[0].indent;
    const original = '__rmvaRouteObject' in params
      ? params.__rmvaRouteObject
      : run[0].parameters[1];
    // Clone the MoveRoute graph, overwriting ONLY the three top-level flags and
    // keeping @list (the move-command sub-language) plus class/id verbatim.
    const base = isRecord(original) ? original : { __class: 'RPG::MoveRoute' };
    const baseIvars = isRecord(base.ivars) ? base.ivars : {};
    const routeObject = {
      ...base,
      ivars: {
        ...baseIvars,
        '@repeat': params.repeat === true,
        '@skippable': params.skippable === true,
        '@wait': params.wait === true
      }
    };

    const charId = asNumber(params.charId, 0);
    // Head 205 with edited charId + rebuilt MoveRoute; then replay the original
    // 505 rows verbatim (they mirror the untouched @list).
    const head: RmvaEventCommand = { code: SET_MOVE_ROUTE, indent, parameters: [charId, routeObject] };
    const continuations = run.slice(1);
    return [head, ...continuations];
  }
};

// --- Set Weather (236) ----------------------------------------------------
//
// `[type, power, duration, wait]` where `type` is a Ruby Symbol (`:none`,
// `:rain`, `:storm`, `:snow`). The rich node edits `power`/`duration`/`wait` and
// selects the type; the ORIGINAL symbol object is preserved verbatim and replayed
// unless the type is edited to a known symbol, so byte-identity holds untouched.

/** `rmva.weather` node type — Set Weather (236). */
export const RMVA_WEATHER_NODE_TYPE = 'rmva.weather';

const WEATHER_SYMBOLS = ['none', 'rain', 'storm', 'snow'];

function symbolName(value: unknown): string | null {
  if (isRecord(value) && typeof value.__symbol === 'string') return value.__symbol;
  return null;
}

export const weatherCoalescer: RichCoalescer = {
  nodeType: RMVA_WEATHER_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, SET_WEATHER);
    if (command === null) return null;
    const type = command.parameters[0];
    const name = symbolName(type);
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        // Preserve the original Symbol object for verbatim replay.
        __rmvaWeatherSymbol: type,
        weatherType: name !== null && WEATHER_SYMBOLS.includes(name) ? name : 'rain',
        power: asNumber(command.parameters[1], 5),
        duration: asNumber(command.parameters[2], 60),
        wait: command.parameters[3] === true
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    // If the edited type still matches the preserved symbol, replay the original
    // symbol object; otherwise author a fresh Symbol graph for the new type.
    const original = params.__rmvaWeatherSymbol;
    const originalName = symbolName(original);
    const editedName = typeof params.weatherType === 'string' && WEATHER_SYMBOLS.includes(params.weatherType)
      ? params.weatherType
      : 'rain';
    const typeValue = originalName === editedName ? original : { __symbol: editedName };
    return [
      {
        code: SET_WEATHER,
        indent,
        parameters: [
          typeValue,
          Math.max(0, Math.round(asNumber(params.power, 5))),
          Math.max(0, Math.round(asNumber(params.duration, 60))),
          params.wait === true
        ]
      }
    ];
  }
};

// --- Change Parallax (284) ------------------------------------------------
//
// `[name, loopX, loopY, sx, sy]` — a background name string and four scroll
// numbers. All plain values, so the node authors every field.

/** `rmva.parallax` node type — Change Parallax (284). */
export const RMVA_PARALLAX_NODE_TYPE = 'rmva.parallax';

export const parallaxCoalescer: RichCoalescer = {
  nodeType: RMVA_PARALLAX_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CHANGE_PARALLAX);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        name: firstString(command.parameters[0]),
        loopX: command.parameters[1] === true,
        loopY: command.parameters[2] === true,
        scrollX: asNumber(command.parameters[3], 0),
        scrollY: asNumber(command.parameters[4], 0)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: CHANGE_PARALLAX,
        indent,
        parameters: [
          firstString(params.name),
          params.loopX === true,
          params.loopY === true,
          Math.round(asNumber(params.scrollX, 0)),
          Math.round(asNumber(params.scrollY, 0))
        ]
      }
    ];
  }
};

// --- Move Picture (232) ---------------------------------------------------
//
// `[id, reserved, origin, designation, x, y, zoomX, zoomY, opacity, blend,
// duration, wait]`. Mirrors Show Picture (231) plus duration/wait; params[1] is
// unused by the interpreter but preserved verbatim. `designation` 0 = direct,
// 1 = variable (x/y are variable ids).

/** `rmva.movePicture` node type — Move Picture (232). */
export const RMVA_MOVE_PICTURE_NODE_TYPE = 'rmva.movePicture';

export const movePictureCoalescer: RichCoalescer = {
  nodeType: RMVA_MOVE_PICTURE_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, MOVE_PICTURE);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        // params[1] is unused by the interpreter; preserve it verbatim.
        __rmvaReserved: command.parameters[1],
        pictureId: asNumber(command.parameters[0], 1),
        origin: asNumber(command.parameters[2], 0),
        designation: asNumber(command.parameters[3], 0),
        x: asNumber(command.parameters[4], 0),
        y: asNumber(command.parameters[5], 0),
        zoomX: asNumber(command.parameters[6], 100),
        zoomY: asNumber(command.parameters[7], 100),
        opacity: asNumber(command.parameters[8], 255),
        blend: asNumber(command.parameters[9], 0),
        duration: asNumber(command.parameters[10], 60),
        wait: command.parameters[11] === true
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const reserved = '__rmvaReserved' in params
      ? params.__rmvaReserved
      : (run !== null ? run[0].parameters[1] : 0);
    return [
      {
        code: MOVE_PICTURE,
        indent,
        parameters: [
          asNumber(params.pictureId, 1),
          reserved,
          clampRange(asNumber(params.origin, 0), 0, 1),
          asNumber(params.designation, 0) === 0 ? 0 : 1,
          asNumber(params.x, 0),
          asNumber(params.y, 0),
          asNumber(params.zoomX, 100),
          asNumber(params.zoomY, 100),
          clampRange(asNumber(params.opacity, 255), 0, 255),
          clampRange(asNumber(params.blend, 0), 0, 2),
          Math.max(0, Math.round(asNumber(params.duration, 60))),
          params.wait === true
        ]
      }
    ];
  }
};

// --- Change Actor Graphic (322) / Change Vehicle Graphic (323) ------------
//
// 322 `[actorId, characterName, characterIndex, faceName, faceIndex]` — set an
//     actor's walking sprite AND face graphic. All plain string/number values.
// 323 `[vehicleType, characterName, characterIndex]` — vehicleType 0 = boat,
//     1 = ship, 2 = airship. Plain values.
// Asset names are edited as plain strings (no asset browser); untouched rows
// round-trip verbatim via the retained run.

/** `rmva.actorGraphic` / `rmva.vehicleGraphic` node types. */
export const RMVA_ACTOR_GRAPHIC_NODE_TYPE = 'rmva.actorGraphic';
export const RMVA_VEHICLE_GRAPHIC_NODE_TYPE = 'rmva.vehicleGraphic';

export const actorGraphicCoalescer: RichCoalescer = {
  nodeType: RMVA_ACTOR_GRAPHIC_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CHANGE_ACTOR_GRAPHIC);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        actorId: asNumber(command.parameters[0], 1),
        characterName: firstString(command.parameters[1]),
        characterIndex: asNumber(command.parameters[2], 0),
        faceName: firstString(command.parameters[3]),
        faceIndex: asNumber(command.parameters[4], 0)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: CHANGE_ACTOR_GRAPHIC,
        indent,
        parameters: [
          asNumber(params.actorId, 1),
          firstString(params.characterName),
          asNumber(params.characterIndex, 0),
          firstString(params.faceName),
          asNumber(params.faceIndex, 0)
        ]
      }
    ];
  }
};

export const vehicleGraphicCoalescer: RichCoalescer = {
  nodeType: RMVA_VEHICLE_GRAPHIC_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CHANGE_VEHICLE_GRAPHIC);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        vehicleType: asNumber(command.parameters[0], 0), // 0 boat, 1 ship, 2 airship
        characterName: firstString(command.parameters[1]),
        characterIndex: asNumber(command.parameters[2], 0)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: CHANGE_VEHICLE_GRAPHIC,
        indent,
        parameters: [
          clampRange(asNumber(params.vehicleType, 0), 0, 2),
          firstString(params.characterName),
          asNumber(params.characterIndex, 0)
        ]
      }
    ];
  }
};

// --- Get Location Info (285) ----------------------------------------------
//
// `[variableId, infoType, designation, x, y]`. Stores map info into a variable:
//   infoType 0 = terrain tag, 1 = event id, 2-4 = tile id (layer infoType-2),
//   else = region id. designation 0 = direct (x/y literal), 1 = variable (x/y are
//   variable ids). All plain numbers.

/** `rmva.locationInfo` node type — Get Location Info (285). */
export const RMVA_LOCATION_INFO_NODE_TYPE = 'rmva.locationInfo';

export const locationInfoCoalescer: RichCoalescer = {
  nodeType: RMVA_LOCATION_INFO_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, GET_LOCATION_INFO);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        variableId: asNumber(command.parameters[0], 1),
        infoType: asNumber(command.parameters[1], 0),
        designation: asNumber(command.parameters[2], 0),
        x: asNumber(command.parameters[3], 0),
        y: asNumber(command.parameters[4], 0)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: GET_LOCATION_INFO,
        indent,
        parameters: [
          asNumber(params.variableId, 1),
          clampRange(asNumber(params.infoType, 0), 0, 5),
          asNumber(params.designation, 0) === 0 ? 0 : 1,
          asNumber(params.x, 0),
          asNumber(params.y, 0)
        ]
      }
    ];
  }
};

// --- Wave A: no-param + single-flag commands ------------------------------
//
// Many RMVA commands carry NO editable payload (Exit Event Processing, Game
// Over, …) or a single on/off flag (Change Transparency). A shared factory pair
// turns each into a rich node so they stop rendering as generic `rmva.command`
// passthroughs. Byte-identity holds via the same retained-run + `__rmvaDirty`
// contract as every other coalescer.

const EXIT_EVENT = 115;
const BREAK_LOOP = 113;
const GATHER_FOLLOWERS = 217;
const STOP_SE = 251;
const ABORT_BATTLE = 340;
const OPEN_MENU = 351;
const OPEN_SAVE = 352;
const GAME_OVER = 353;
const RETURN_TO_TITLE = 354;
const SAVE_BGM = 243;
const RESUME_BGM = 244;
const CHANGE_TRANSPARENCY = 211;

/**
 * Build a coalescer for a command that has NO editable parameters. It retains the
 * origin command verbatim and, since nothing is editable, always replays it (the
 * node has no fields to mark `__rmvaDirty`), so export is byte-identical.
 */
function noParamCoalescer(nodeType: string, code: number): RichCoalescer {
  return {
    nodeType,
    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      return { consumed: 1, params: { __rmvaRun: [command] } };
    },
    expand(params) {
      const run = retainedRun(params);
      if (run !== null) return run;
      // Synthesized (node authored from scratch): a bare command, no params.
      return [{ code, indent: runIndent(params), parameters: [] }];
    }
  };
}

/**
 * Build a coalescer for a command whose only payload is a single 0/1 flag stored
 * at `parameters[0]` (e.g. Change Transparency: 0 = transparent, 1 = normal).
 */
function singleFlagCoalescer(nodeType: string, code: number, flagKey: string): RichCoalescer {
  return {
    nodeType,
    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      return {
        consumed: 1,
        params: { __rmvaRun: [command], [flagKey]: asNumber(command.parameters[0], 0) === 0 ? 0 : 1 }
      };
    },
    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;
      const value = asNumber(params[flagKey], 0) === 0 ? 0 : 1;
      return [{ code, indent: runIndent(params), parameters: [value] }];
    }
  };
}

/** Node types for the Wave-A no-param + single-flag commands. */
export const RMVA_EXIT_EVENT_NODE_TYPE = 'rmva.exitEvent';
export const RMVA_BREAK_LOOP_NODE_TYPE = 'rmva.breakLoop';
export const RMVA_GATHER_FOLLOWERS_NODE_TYPE = 'rmva.gatherFollowers';
export const RMVA_STOP_SE_NODE_TYPE = 'rmva.stopSe';
export const RMVA_ABORT_BATTLE_NODE_TYPE = 'rmva.abortBattle';
export const RMVA_OPEN_MENU_NODE_TYPE = 'rmva.openMenu';
export const RMVA_OPEN_SAVE_NODE_TYPE = 'rmva.openSave';
export const RMVA_GAME_OVER_NODE_TYPE = 'rmva.gameOver';
export const RMVA_RETURN_TO_TITLE_NODE_TYPE = 'rmva.returnToTitle';
export const RMVA_SAVE_BGM_NODE_TYPE = 'rmva.saveBgm';
export const RMVA_RESUME_BGM_NODE_TYPE = 'rmva.resumeBgm';
export const RMVA_TRANSPARENCY_NODE_TYPE = 'rmva.transparency';

export const exitEventCoalescer: RichCoalescer = noParamCoalescer(RMVA_EXIT_EVENT_NODE_TYPE, EXIT_EVENT);
export const breakLoopCoalescer: RichCoalescer = noParamCoalescer(RMVA_BREAK_LOOP_NODE_TYPE, BREAK_LOOP);
export const gatherFollowersCoalescer: RichCoalescer = noParamCoalescer(RMVA_GATHER_FOLLOWERS_NODE_TYPE, GATHER_FOLLOWERS);
export const stopSeCoalescer: RichCoalescer = noParamCoalescer(RMVA_STOP_SE_NODE_TYPE, STOP_SE);
export const abortBattleCoalescer: RichCoalescer = noParamCoalescer(RMVA_ABORT_BATTLE_NODE_TYPE, ABORT_BATTLE);
export const openMenuCoalescer: RichCoalescer = noParamCoalescer(RMVA_OPEN_MENU_NODE_TYPE, OPEN_MENU);
export const openSaveCoalescer: RichCoalescer = noParamCoalescer(RMVA_OPEN_SAVE_NODE_TYPE, OPEN_SAVE);
export const gameOverCoalescer: RichCoalescer = noParamCoalescer(RMVA_GAME_OVER_NODE_TYPE, GAME_OVER);
export const returnToTitleCoalescer: RichCoalescer = noParamCoalescer(RMVA_RETURN_TO_TITLE_NODE_TYPE, RETURN_TO_TITLE);
export const saveBgmCoalescer: RichCoalescer = noParamCoalescer(RMVA_SAVE_BGM_NODE_TYPE, SAVE_BGM);
export const resumeBgmCoalescer: RichCoalescer = noParamCoalescer(RMVA_RESUME_BGM_NODE_TYPE, RESUME_BGM);
export const transparencyCoalescer: RichCoalescer = singleFlagCoalescer(RMVA_TRANSPARENCY_NODE_TYPE, CHANGE_TRANSPARENCY, 'transparency');

// --- Wave B: screen fade / scroll map / play movie ------------------------
//
// 221 Fadeout Screen and 222 Fadein Screen are no-param commands. 204 Scroll
// Map carries `[direction, distance, speed]` (RGSS3 `start_scroll`), and 261
// Play Movie carries `[filename]`. All keep byte-identity via the retained run.

const FADEOUT_SCREEN = 221;
const FADEIN_SCREEN = 222;
const SCROLL_MAP = 204;
const PLAY_MOVIE = 261;

/** Node types for the Wave-B commands. */
export const RMVA_FADEOUT_SCREEN_NODE_TYPE = 'rmva.fadeoutScreen';
export const RMVA_FADEIN_SCREEN_NODE_TYPE = 'rmva.fadeinScreen';
export const RMVA_SCROLL_MAP_NODE_TYPE = 'rmva.scrollMap';
export const RMVA_PLAY_MOVIE_NODE_TYPE = 'rmva.playMovie';

export const fadeoutScreenCoalescer: RichCoalescer = noParamCoalescer(RMVA_FADEOUT_SCREEN_NODE_TYPE, FADEOUT_SCREEN);
export const fadeinScreenCoalescer: RichCoalescer = noParamCoalescer(RMVA_FADEIN_SCREEN_NODE_TYPE, FADEIN_SCREEN);

/**
 * `rmva.scrollMap` — Scroll Map (204). Params `[direction, distance, speed]`:
 * direction is 2=down/4=left/6=right/8=up, distance is tiles, speed is 1..6.
 */
export const scrollMapCoalescer: RichCoalescer = {
  nodeType: RMVA_SCROLL_MAP_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, SCROLL_MAP);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        direction: asNumber(command.parameters[0], 2),
        distance: asNumber(command.parameters[1], 1),
        speed: asNumber(command.parameters[2], 4)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: SCROLL_MAP,
        indent,
        parameters: [
          asNumber(params.direction, 2),
          Math.max(0, Math.round(asNumber(params.distance, 1))),
          clampRange(asNumber(params.speed, 4), 1, 6)
        ]
      }
    ];
  }
};

/** `rmva.playMovie` — Play Movie (261). Params `[filename]`. */
export const playMovieCoalescer: RichCoalescer = {
  nodeType: RMVA_PLAY_MOVIE_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, PLAY_MOVIE);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        filename: firstString(command.parameters[0])
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [{ code: PLAY_MOVIE, indent, parameters: [firstString(params.filename)] }];
  }
};

// --- Wave C: locations, animations, vehicle, erase event ------------------
//
// 202 Set Vehicle Location `[vehicle, designation, x, y]`; 203 Set Event
// Location `[eventId, designation, x, y, direction]`; 212 Show Animation and
// 213 Show Balloon Icon both `[target, id, wait]`; 206 Get on/off Vehicle and
// 214 Erase Event are no-param. All keep byte-identity via the retained run.

const SET_VEHICLE_LOCATION = 202;
const SET_EVENT_LOCATION = 203;
const GET_ON_OFF_VEHICLE = 206;
const SHOW_ANIMATION = 212;
const SHOW_BALLOON = 213;
const ERASE_EVENT = 214;

/** Node types for the Wave-C commands. */
export const RMVA_SET_VEHICLE_LOCATION_NODE_TYPE = 'rmva.setVehicleLocation';
export const RMVA_SET_EVENT_LOCATION_NODE_TYPE = 'rmva.setEventLocation';
export const RMVA_GET_ON_OFF_VEHICLE_NODE_TYPE = 'rmva.getOnOffVehicle';
export const RMVA_SHOW_ANIMATION_NODE_TYPE = 'rmva.showAnimation';
export const RMVA_SHOW_BALLOON_NODE_TYPE = 'rmva.showBalloon';
export const RMVA_ERASE_EVENT_NODE_TYPE = 'rmva.eraseEvent';

export const getOnOffVehicleCoalescer: RichCoalescer = noParamCoalescer(RMVA_GET_ON_OFF_VEHICLE_NODE_TYPE, GET_ON_OFF_VEHICLE);
export const eraseEventCoalescer: RichCoalescer = noParamCoalescer(RMVA_ERASE_EVENT_NODE_TYPE, ERASE_EVENT);

/**
 * `rmva.setVehicleLocation` — Set Vehicle Location (202). Params
 * `[vehicle, designation, x, y]`: vehicle 0=boat/1=ship/2=airship, designation
 * 0=direct/1=by variable, x/y are tiles (or variable ids when designation=1).
 */
export const setVehicleLocationCoalescer: RichCoalescer = {
  nodeType: RMVA_SET_VEHICLE_LOCATION_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, SET_VEHICLE_LOCATION);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        vehicle: asNumber(command.parameters[0], 0),
        designation: asNumber(command.parameters[1], 0),
        x: asNumber(command.parameters[2], 0),
        y: asNumber(command.parameters[3], 0)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: SET_VEHICLE_LOCATION,
        indent,
        parameters: [
          clampRange(asNumber(params.vehicle, 0), 0, 2),
          asNumber(params.designation, 0) === 0 ? 0 : 1,
          asNumber(params.x, 0),
          asNumber(params.y, 0)
        ]
      }
    ];
  }
};

/**
 * `rmva.setEventLocation` — Set Event Location (203). Params
 * `[eventId, designation, x, y, direction]`: eventId 0=this event, designation
 * 0=direct/1=by variable/2=swap-with-event, direction 0=retain or 2/4/6/8.
 */
export const setEventLocationCoalescer: RichCoalescer = {
  nodeType: RMVA_SET_EVENT_LOCATION_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, SET_EVENT_LOCATION);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        eventId: asNumber(command.parameters[0], 0),
        designation: asNumber(command.parameters[1], 0),
        x: asNumber(command.parameters[2], 0),
        y: asNumber(command.parameters[3], 0),
        direction: asNumber(command.parameters[4], 0)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: SET_EVENT_LOCATION,
        indent,
        parameters: [
          asNumber(params.eventId, 0),
          clampRange(asNumber(params.designation, 0), 0, 2),
          asNumber(params.x, 0),
          asNumber(params.y, 0),
          asNumber(params.direction, 0)
        ]
      }
    ];
  }
};

/**
 * Build a coalescer for a `[target, id, wait]` character-effect command (212
 * Show Animation / 213 Show Balloon Icon). Target: -1=player, 0=this event,
 * N=event id. `wait` is a boolean (wait for completion).
 */
function targetIdWaitCoalescer(nodeType: string, code: number, idKey: string): RichCoalescer {
  return {
    nodeType,

    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      return {
        consumed: 1,
        params: {
          __rmvaRun: [command],
          target: asNumber(command.parameters[0], 0),
          [idKey]: asNumber(command.parameters[1], 1),
          wait: command.parameters[2] === true
        }
      };
    },

    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;

      const indent = runIndent(params);
      return [
        {
          code,
          indent,
          parameters: [asNumber(params.target, 0), asNumber(params[idKey], 1), params.wait === true]
        }
      ];
    }
  };
}

export const showAnimationCoalescer: RichCoalescer = targetIdWaitCoalescer(RMVA_SHOW_ANIMATION_NODE_TYPE, SHOW_ANIMATION, 'animationId');
export const showBalloonCoalescer: RichCoalescer = targetIdWaitCoalescer(RMVA_SHOW_BALLOON_NODE_TYPE, SHOW_BALLOON, 'balloonId');

// --- Wave D: party / system toggles / audio / window color ----------------
//
// 129 Change Party Member `[actorId, operation, initialize]`; 132 Change Battle
// BGM and 133 Change Victory ME each carry a single RPG::AudioFile (same shape as
// Play BGM, so they reuse audioPlayCoalescer); 134/135/136/137/216 are single
// on/off flags; 138 Change Window Color carries a single Tone object preserved
// verbatim. All keep byte-identity via the retained run.

const CHANGE_PARTY_MEMBER = 129;
const CHANGE_BATTLE_BGM = 132;
const CHANGE_VICTORY_ME = 133;
const CHANGE_SAVE_ACCESS = 134;
const CHANGE_MENU_ACCESS = 135;
const CHANGE_ENCOUNTER = 136;
const CHANGE_FORMATION_ACCESS = 137;
const CHANGE_WINDOW_COLOR = 138;
const CHANGE_PLAYER_FOLLOWERS = 216;

/** Node types for the Wave-D commands. */
export const RMVA_CHANGE_PARTY_MEMBER_NODE_TYPE = 'rmva.changePartyMember';
export const RMVA_CHANGE_BATTLE_BGM_NODE_TYPE = 'rmva.changeBattleBgm';
export const RMVA_CHANGE_VICTORY_ME_NODE_TYPE = 'rmva.changeVictoryMe';
export const RMVA_CHANGE_SAVE_ACCESS_NODE_TYPE = 'rmva.changeSaveAccess';
export const RMVA_CHANGE_MENU_ACCESS_NODE_TYPE = 'rmva.changeMenuAccess';
export const RMVA_CHANGE_ENCOUNTER_NODE_TYPE = 'rmva.changeEncounter';
export const RMVA_CHANGE_FORMATION_ACCESS_NODE_TYPE = 'rmva.changeFormationAccess';
export const RMVA_CHANGE_WINDOW_COLOR_NODE_TYPE = 'rmva.changeWindowColor';
export const RMVA_CHANGE_PLAYER_FOLLOWERS_NODE_TYPE = 'rmva.changePlayerFollowers';

export const changeBattleBgmCoalescer: RichCoalescer = audioPlayCoalescer(RMVA_CHANGE_BATTLE_BGM_NODE_TYPE, CHANGE_BATTLE_BGM);
export const changeVictoryMeCoalescer: RichCoalescer = audioPlayCoalescer(RMVA_CHANGE_VICTORY_ME_NODE_TYPE, CHANGE_VICTORY_ME);
export const changeSaveAccessCoalescer: RichCoalescer = singleFlagCoalescer(RMVA_CHANGE_SAVE_ACCESS_NODE_TYPE, CHANGE_SAVE_ACCESS, 'enabled');
export const changeMenuAccessCoalescer: RichCoalescer = singleFlagCoalescer(RMVA_CHANGE_MENU_ACCESS_NODE_TYPE, CHANGE_MENU_ACCESS, 'enabled');
export const changeEncounterCoalescer: RichCoalescer = singleFlagCoalescer(RMVA_CHANGE_ENCOUNTER_NODE_TYPE, CHANGE_ENCOUNTER, 'enabled');
export const changeFormationAccessCoalescer: RichCoalescer = singleFlagCoalescer(RMVA_CHANGE_FORMATION_ACCESS_NODE_TYPE, CHANGE_FORMATION_ACCESS, 'enabled');
export const changePlayerFollowersCoalescer: RichCoalescer = singleFlagCoalescer(RMVA_CHANGE_PLAYER_FOLLOWERS_NODE_TYPE, CHANGE_PLAYER_FOLLOWERS, 'visible');

/**
 * `rmva.changePartyMember` — Change Party Member (129). Params
 * `[actorId, operation, initialize]`: operation 0=add/1=remove, initialize is a
 * boolean (reset the actor on add).
 */
export const changePartyMemberCoalescer: RichCoalescer = {
  nodeType: RMVA_CHANGE_PARTY_MEMBER_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CHANGE_PARTY_MEMBER);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        actorId: asNumber(command.parameters[0], 1),
        operation: asNumber(command.parameters[1], 0),
        initialize: command.parameters[2] === true
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: CHANGE_PARTY_MEMBER,
        indent,
        parameters: [
          asNumber(params.actorId, 1),
          asNumber(params.operation, 0) === 0 ? 0 : 1,
          params.initialize === true
        ]
      }
    ];
  }
};

/**
 * `rmva.changeWindowColor` — Change Window Color (138). Params `[Tone]`. The Tone
 * object is preserved verbatim (like screen tint) and is not authored here; only
 * a future editor could edit its channels, so the node round-trips it as-is.
 */
export const changeWindowColorCoalescer: RichCoalescer = {
  nodeType: RMVA_CHANGE_WINDOW_COLOR_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CHANGE_WINDOW_COLOR);
    if (command === null) return null;
    const ivars = audioIvars(command.parameters[0]);
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        __rmvaColorObject: command.parameters[0],
        red: asNumber(ivars['@red'], 0),
        green: asNumber(ivars['@green'], 0),
        blue: asNumber(ivars['@blue'], 0)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const original = '__rmvaColorObject' in params
      ? params.__rmvaColorObject
      : (run !== null ? run[0].parameters[0] : null);
    const base = isRecord(original) ? original : { __class: 'Tone' };
    const baseIvars = isRecord(base.ivars) ? base.ivars : {};
    const toneObject = {
      ...base,
      ivars: {
        ...baseIvars,
        '@red': asNumber(params.red, 0),
        '@green': asNumber(params.green, 0),
        '@blue': asNumber(params.blue, 0)
      }
    };
    return [{ code: CHANGE_WINDOW_COLOR, indent, parameters: [toneObject] }];
  }
};

// --- Wave E: input / timer / common event / scrolling text ----------------
//
// 103 Input Number `[variableId, digits]`; 104 Select Item
// `[variableId, itemType]`; 117 Call Common Event `[commonEventId]`; 124 Control
// Timer `[operation, seconds]`; 105 Show Scrolling Text `[speed, noFast]` plus
// N×405 text rows (same head+data run shape as Show Text). All keep byte-identity
// via the retained run.

const INPUT_NUMBER = 103;
const SELECT_ITEM = 104;
const SHOW_SCROLLING_TEXT = 105;
const SCROLL_TEXT_DATA = 405;
const CALL_COMMON_EVENT = 117;
const CONTROL_TIMER = 124;

/** Node types for the Wave-E commands. */
export const RMVA_INPUT_NUMBER_NODE_TYPE = 'rmva.inputNumber';
export const RMVA_SELECT_ITEM_NODE_TYPE = 'rmva.selectItem';
export const RMVA_SCROLLING_TEXT_NODE_TYPE = 'rmva.scrollingText';
export const RMVA_CALL_COMMON_EVENT_NODE_TYPE = 'rmva.callCommonEvent';
export const RMVA_CONTROL_TIMER_NODE_TYPE = 'rmva.controlTimer';

/**
 * Build a coalescer for a `[variableId, second]` two-number command (103 Input
 * Number's digit count, 104 Select Item's item type).
 */
function variableAndNumberCoalescer(
  nodeType: string,
  code: number,
  secondKey: string,
  secondFallback: number
): RichCoalescer {
  return {
    nodeType,

    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      return {
        consumed: 1,
        params: {
          __rmvaRun: [command],
          variableId: asNumber(command.parameters[0], 1),
          [secondKey]: asNumber(command.parameters[1], secondFallback)
        }
      };
    },

    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;

      const indent = runIndent(params);
      return [
        {
          code,
          indent,
          parameters: [asNumber(params.variableId, 1), asNumber(params[secondKey], secondFallback)]
        }
      ];
    }
  };
}

export const inputNumberCoalescer: RichCoalescer = variableAndNumberCoalescer(RMVA_INPUT_NUMBER_NODE_TYPE, INPUT_NUMBER, 'digits', 2);
export const selectItemCoalescer: RichCoalescer = variableAndNumberCoalescer(RMVA_SELECT_ITEM_NODE_TYPE, SELECT_ITEM, 'itemType', 0);

/** `rmva.callCommonEvent` — Call Common Event (117). Params `[commonEventId]`. */
export const callCommonEventCoalescer: RichCoalescer = {
  nodeType: RMVA_CALL_COMMON_EVENT_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CALL_COMMON_EVENT);
    if (command === null) return null;
    return {
      consumed: 1,
      params: { __rmvaRun: [command], commonEventId: asNumber(command.parameters[0], 1) }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [{ code: CALL_COMMON_EVENT, indent, parameters: [asNumber(params.commonEventId, 1)] }];
  }
};

/**
 * `rmva.controlTimer` — Control Timer (124). Params `[operation, seconds]`:
 * operation 0=start (seconds is the countdown), 1=stop (seconds unused but
 * retained so an unedited stop round-trips its original parameter list).
 */
export const controlTimerCoalescer: RichCoalescer = {
  nodeType: RMVA_CONTROL_TIMER_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CONTROL_TIMER);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        operation: asNumber(command.parameters[0], 0),
        seconds: asNumber(command.parameters[1], 0)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const operation = asNumber(params.operation, 0) === 0 ? 0 : 1;
    // A stop (operation 1) carries no duration in the RMVA editor.
    const parameters = operation === 0
      ? [0, Math.max(0, Math.round(asNumber(params.seconds, 0)))]
      : [1];
    return [{ code: CONTROL_TIMER, indent, parameters }];
  }
};

/**
 * `rmva.scrollingText` — Show Scrolling Text (105 + 405×N). The header carries
 * `[speed, noFast]` and each 405 row one text line, exactly like Show Text's
 * 101 + 401 run.
 */
export const scrollingTextCoalescer: RichCoalescer = {
  nodeType: RMVA_SCROLLING_TEXT_NODE_TYPE,

  match(siblings, index) {
    const run = collectLeafRun(siblings, index, SHOW_SCROLLING_TEXT, SCROLL_TEXT_DATA);
    if (run === null) return null;

    const header = run[0];
    const lines = run.slice(1).map((command) => firstString(command.parameters[0]));
    return {
      consumed: run.length,
      params: {
        __rmvaRun: run,
        speed: asNumber(header.parameters[0], 2),
        noFast: header.parameters[1] === true,
        text: lines.join('\n')
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const header: RmvaEventCommand = {
      code: SHOW_SCROLLING_TEXT,
      indent,
      parameters: [clampRange(asNumber(params.speed, 2), 1, 8), params.noFast === true]
    };

    const text = firstString(params.text);
    const lines = text.length === 0 ? [] : text.split('\n');
    const out: RmvaEventCommand[] = [header];
    for (const line of lines) {
      out.push({ code: SCROLL_TEXT_DATA, indent, parameters: [line] });
    }
    return out;
  }
};

// --- Wave F: actor parameter / equipment / identity changes ---------------
//
// 317 Change Parameters `[actorDesig, actorId, paramId, operation, operandType,
// operand]`; 319 Change Equipment `[actorId, slotId, itemId]`; 320 Change Name,
// 321 Change Class, and 324 Change Nickname all take `[actorId, value]`. All keep
// byte-identity via the retained run.

const CHANGE_PARAMETERS = 317;
const CHANGE_EQUIPMENT = 319;
const CHANGE_NAME = 320;
const CHANGE_CLASS = 321;
const CHANGE_NICKNAME = 324;

/** Node types for the Wave-F actor commands. */
export const RMVA_CHANGE_PARAMETERS_NODE_TYPE = 'rmva.changeParameters';
export const RMVA_CHANGE_EQUIPMENT_NODE_TYPE = 'rmva.changeEquipment';
export const RMVA_CHANGE_NAME_NODE_TYPE = 'rmva.changeName';
export const RMVA_CHANGE_CLASS_NODE_TYPE = 'rmva.changeClass';
export const RMVA_CHANGE_NICKNAME_NODE_TYPE = 'rmva.changeNickname';

/**
 * `rmva.changeParameters` — Change Parameters (317). Params
 * `[actorDesig, actorId, paramId, operation, operandType, operand]`. Like the
 * other stat changers, a VARIABLE operand (operandType 1) is replayed verbatim so
 * editing never corrupts it; only a constant operand is authored here.
 */
export const changeParametersCoalescer: RichCoalescer = {
  nodeType: RMVA_CHANGE_PARAMETERS_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CHANGE_PARAMETERS);
    if (command === null) return null;
    const operandType = asNumber(command.parameters[4], 0);
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        actorDesignation: asNumber(command.parameters[0], 0),
        actorId: asNumber(command.parameters[1], 0),
        paramId: asNumber(command.parameters[2], 0),
        operation: asNumber(command.parameters[3], 0),
        operandType,
        constantValue: operandType === 0 ? asNumber(command.parameters[5], 0) : 0
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const operandType = asNumber(params.operandType, 0);
    const operand = operandType === 0
      ? asNumber(params.constantValue, 0)
      : (run !== null ? asNumber(run[0].parameters[5], 0) : 0);
    return [
      {
        code: CHANGE_PARAMETERS,
        indent,
        parameters: [
          asNumber(params.actorDesignation, 0),
          asNumber(params.actorId, 0),
          clampRange(asNumber(params.paramId, 0), 0, 7),
          asNumber(params.operation, 0) === 0 ? 0 : 1,
          operandType,
          operand
        ]
      }
    ];
  }
};

/**
 * `rmva.changeEquipment` — Change Equipment (319). Params
 * `[actorId, slotId, itemId]`; itemId 0 unequips the slot.
 */
export const changeEquipmentCoalescer: RichCoalescer = {
  nodeType: RMVA_CHANGE_EQUIPMENT_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CHANGE_EQUIPMENT);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        actorId: asNumber(command.parameters[0], 1),
        slotId: asNumber(command.parameters[1], 0),
        itemId: asNumber(command.parameters[2], 0)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    return [
      {
        code: CHANGE_EQUIPMENT,
        indent,
        parameters: [
          asNumber(params.actorId, 1),
          clampRange(asNumber(params.slotId, 0), 0, 4),
          asNumber(params.itemId, 0)
        ]
      }
    ];
  }
};

/**
 * Build a coalescer for an `[actorId, value]` command where the value is either a
 * string (320 Change Name, 324 Change Nickname) or a numeric id (321 Change Class).
 */
function actorValueCoalescer(
  nodeType: string,
  code: number,
  valueKey: string,
  valueKind: 'string' | 'number'
): RichCoalescer {
  return {
    nodeType,

    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      return {
        consumed: 1,
        params: {
          __rmvaRun: [command],
          actorId: asNumber(command.parameters[0], 1),
          [valueKey]: valueKind === 'string'
            ? firstString(command.parameters[1])
            : asNumber(command.parameters[1], 1)
        }
      };
    },

    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;

      const indent = runIndent(params);
      const value = valueKind === 'string'
        ? firstString(params[valueKey])
        : asNumber(params[valueKey], 1);
      return [{ code, indent, parameters: [asNumber(params.actorId, 1), value] }];
    }
  };
}

export const changeNameCoalescer: RichCoalescer = actorValueCoalescer(RMVA_CHANGE_NAME_NODE_TYPE, CHANGE_NAME, 'name', 'string');
export const changeNicknameCoalescer: RichCoalescer = actorValueCoalescer(RMVA_CHANGE_NICKNAME_NODE_TYPE, CHANGE_NICKNAME, 'nickname', 'string');
export const changeClassCoalescer: RichCoalescer = actorValueCoalescer(RMVA_CHANGE_CLASS_NODE_TYPE, CHANGE_CLASS, 'classId', 'number');

// --- Wave F2: shop processing (302 + 605×N) and script (355, pre-grouped) -
//
// 302 Shop Processing is a SIBLING run: the head command carries the first
// good's `[goodsType, itemId, priceType, price, purchaseOnly]`, and each
// following 605 sibling carries one more good `[goodsType, itemId, priceType,
// price]` (no purchaseOnly — that flag is shop-wide, authored only on the
// head). All rows are retained and replayed verbatim; only the header's
// purchaseOnly flag and each good's four fields are editable.
//
// 355 Script is different: `eventCommands.ts` ALREADY groups a 355 + its
// trailing 655 continuations into ONE `RmvaEventCommand` upstream (multi-line
// text joined by `\n`, with `__rmvaContinuations` carrying the origin 655
// graphs for byte-identity re-split on export via `exportEventCommands`). So
// this coalescer only needs to match a SINGLE (already-grouped) 355 command —
// it never sees 655 siblings directly.

const SHOP_PROCESSING = 302;
const SHOP_GOOD_DATA = 605;
const SCRIPT = 355;

/** Node types for the Wave-F2 commands. */
export const RMVA_SHOP_NODE_TYPE = 'rmva.shop';
export const RMVA_SCRIPT_NODE_TYPE = 'rmva.script';

/** One shop good row: `[goodsType, itemId, priceType, price]` (+ purchaseOnly on the head only). */
interface ShopGood {
  goodsType: number;
  itemId: number;
  priceType: number;
  price: number;
}

function shopGoodFrom(parameters: readonly unknown[]): ShopGood {
  return {
    goodsType: asNumber(parameters[0], 0),
    itemId: asNumber(parameters[1], 1),
    priceType: asNumber(parameters[2], 0),
    price: asNumber(parameters[3], 0)
  };
}

function shopGoodParams(good: ShopGood): unknown[] {
  return [
    clampRange(good.goodsType, 0, 2),
    asNumber(good.itemId, 1),
    asNumber(good.priceType, 0) === 0 ? 0 : 1,
    Math.max(0, Math.round(asNumber(good.price, 0)))
  ];
}

/**
 * `rmva.shop` — Shop Processing (302 + 605×N). ALL-OR-NOTHING structural shape:
 * the goods array length maps 1:1 to the sibling run (head + N×605), so adding
 * or removing a good needs a fresh 605 sibling row — not authored by this
 * coalescer (a length change is a MATCH-time concern, never an expand-time one,
 * since expand always receives the SAME goods array the match produced, edited
 * or not). The header's purchaseOnly flag is the only shop-wide editable field.
 */
export const shopCoalescer: RichCoalescer = {
  nodeType: RMVA_SHOP_NODE_TYPE,

  match(siblings, index) {
    const head = siblings[index];
    if (head === undefined || head.command.code !== SHOP_PROCESSING || head.children.length > 0) return null;

    const run: RmvaEventCommand[] = [head.command];
    let cursor = index + 1;
    while (cursor < siblings.length) {
      const next = siblings[cursor];
      if (next.command.code !== SHOP_GOOD_DATA || next.children.length > 0) break;
      run.push(next.command);
      cursor += 1;
    }

    const goods = run.map((command) => shopGoodFrom(command.parameters));
    return {
      consumed: run.length,
      params: {
        __rmvaRun: run,
        goods,
        purchaseOnly: head.command.parameters[4] === true
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const goods = Array.isArray(params.goods)
      ? params.goods.filter((good): good is ShopGood => isRecord(good)).map((good) => ({
        goodsType: asNumber(good.goodsType, 0),
        itemId: asNumber(good.itemId, 1),
        priceType: asNumber(good.priceType, 0),
        price: asNumber(good.price, 0)
      }))
      : [];
    if (goods.length === 0) goods.push({ goodsType: 0, itemId: 1, priceType: 0, price: 0 });

    const out: RmvaEventCommand[] = [
      { code: SHOP_PROCESSING, indent, parameters: [...shopGoodParams(goods[0]), params.purchaseOnly === true] }
    ];
    for (const good of goods.slice(1)) {
      out.push({ code: SHOP_GOOD_DATA, indent, parameters: shopGoodParams(good) });
    }
    return out;
  }
};

/**
 * `rmva.script` — Script (355, already pre-grouped with its 655 continuations by
 * `importEventCommands`). Edits the multi-line script text; `exportEventCommands`
 * re-splits it into a 355 head plus one 655 per extra line, replaying each
 * origin continuation graph when unedited (see `splitScriptCommand`).
 */
export const scriptCoalescer: RichCoalescer = {
  nodeType: RMVA_SCRIPT_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, SCRIPT);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        __rmvaContinuations: command.__rmvaContinuations,
        text: firstString(command.parameters[0])
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;

    const indent = runIndent(params);
    const continuations = Array.isArray(params.__rmvaContinuations) ? params.__rmvaContinuations : undefined;
    return [
      {
        code: SCRIPT,
        indent,
        parameters: [firstString(params.text)],
        __rmvaContinuations: continuations as RmvaEventCommand[] | undefined
      }
    ];
  }
};

// --- Wave G: battle processing and map-change commands --------------------
//
// These are all single-command leaves. Enemy targets use a troop-member index
// (where -1 means all members), unlike actor commands which carry a designation
// byte before their id.

const CHANGE_ENEMY_HP = 331;
const CHANGE_ENEMY_MP = 332;
const CHANGE_ENEMY_STATE = 333;
const ENEMY_RECOVER_ALL = 334;
const ENEMY_APPEAR = 335;
const ENEMY_TRANSFORM = 336;
const SHOW_BATTLE_ANIMATION = 337;
const FORCE_ACTION = 339;
const CHANGE_MAP_NAME_DISPLAY = 281;
const CHANGE_TILESET = 282;
const CHANGE_BATTLE_BACK = 283;

export const RMVA_CHANGE_ENEMY_HP_NODE_TYPE = 'rmva.changeEnemyHp';
export const RMVA_CHANGE_ENEMY_MP_NODE_TYPE = 'rmva.changeEnemyMp';
export const RMVA_CHANGE_ENEMY_STATE_NODE_TYPE = 'rmva.changeEnemyState';
export const RMVA_ENEMY_RECOVER_ALL_NODE_TYPE = 'rmva.enemyRecoverAll';
export const RMVA_ENEMY_APPEAR_NODE_TYPE = 'rmva.enemyAppear';
export const RMVA_ENEMY_TRANSFORM_NODE_TYPE = 'rmva.enemyTransform';
export const RMVA_SHOW_BATTLE_ANIMATION_NODE_TYPE = 'rmva.showBattleAnimation';
export const RMVA_FORCE_ACTION_NODE_TYPE = 'rmva.forceAction';
export const RMVA_CHANGE_MAP_NAME_DISPLAY_NODE_TYPE = 'rmva.changeMapNameDisplay';
export const RMVA_CHANGE_TILESET_NODE_TYPE = 'rmva.changeTileset';
export const RMVA_CHANGE_BATTLE_BACK_NODE_TYPE = 'rmva.changeBattleBack';

function enemyStatCoalescer(nodeType: string, code: number, flagKey?: string): RichCoalescer {
  return {
    nodeType,

    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      const operandType = asNumber(command.parameters[2], 0);
      const params: Record<string, unknown> = {
        __rmvaRun: [command],
        enemyIndex: asNumber(command.parameters[0], -1),
        operation: asNumber(command.parameters[1], 0),
        operandType,
        constantValue: operandType === 0 ? asNumber(command.parameters[3], 0) : 0
      };
      if (flagKey !== undefined) params[flagKey] = command.parameters[4] === true;
      return { consumed: 1, params };
    },

    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;

      const operandType = asNumber(params.operandType, 0) === 0 ? 0 : 1;
      const operand = operandType === 0
        ? asNumber(params.constantValue, 0)
        : (run !== null ? asNumber(run[0].parameters[3], 0) : 0);
      const parameters: unknown[] = [
        Math.max(-1, Math.round(asNumber(params.enemyIndex, -1))),
        asNumber(params.operation, 0) === 0 ? 0 : 1,
        operandType,
        operand
      ];
      if (flagKey !== undefined) parameters.push(params[flagKey] === true);
      return [{ code, indent: runIndent(params), parameters }];
    }
  };
}

export const changeEnemyHpCoalescer = enemyStatCoalescer(
  RMVA_CHANGE_ENEMY_HP_NODE_TYPE,
  CHANGE_ENEMY_HP,
  'allowKnockout'
);
export const changeEnemyMpCoalescer = enemyStatCoalescer(RMVA_CHANGE_ENEMY_MP_NODE_TYPE, CHANGE_ENEMY_MP);

export const changeEnemyStateCoalescer: RichCoalescer = {
  nodeType: RMVA_CHANGE_ENEMY_STATE_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CHANGE_ENEMY_STATE);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        enemyIndex: asNumber(command.parameters[0], -1),
        operation: asNumber(command.parameters[1], 0),
        stateId: asNumber(command.parameters[2], 1)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;
    return [{
      code: CHANGE_ENEMY_STATE,
      indent: runIndent(params),
      parameters: [
        Math.max(-1, Math.round(asNumber(params.enemyIndex, -1))),
        asNumber(params.operation, 0) === 0 ? 0 : 1,
        Math.max(1, Math.round(asNumber(params.stateId, 1)))
      ]
    }];
  }
};

function enemyIndexCoalescer(nodeType: string, code: number): RichCoalescer {
  return {
    nodeType,

    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      return { consumed: 1, params: { __rmvaRun: [command], enemyIndex: asNumber(command.parameters[0], -1) } };
    },

    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;
      return [{ code, indent: runIndent(params), parameters: [Math.max(-1, Math.round(asNumber(params.enemyIndex, -1)))] }];
    }
  };
}

export const enemyRecoverAllCoalescer = enemyIndexCoalescer(RMVA_ENEMY_RECOVER_ALL_NODE_TYPE, ENEMY_RECOVER_ALL);
export const enemyAppearCoalescer = enemyIndexCoalescer(RMVA_ENEMY_APPEAR_NODE_TYPE, ENEMY_APPEAR);

function enemyNumberPairCoalescer(nodeType: string, code: number, secondKey: string, secondFallback: number): RichCoalescer {
  return {
    nodeType,

    match(siblings, index) {
      const command = matchSingleLeaf(siblings, index, code);
      if (command === null) return null;
      return {
        consumed: 1,
        params: {
          __rmvaRun: [command],
          enemyIndex: asNumber(command.parameters[0], -1),
          [secondKey]: asNumber(command.parameters[1], secondFallback)
        }
      };
    },

    expand(params) {
      const run = retainedRun(params);
      if (params.__rmvaDirty !== true && run !== null) return run;
      return [{
        code,
        indent: runIndent(params),
        parameters: [
          Math.max(-1, Math.round(asNumber(params.enemyIndex, -1))),
          Math.max(0, Math.round(asNumber(params[secondKey], secondFallback)))
        ]
      }];
    }
  };
}

export const enemyTransformCoalescer = enemyNumberPairCoalescer(
  RMVA_ENEMY_TRANSFORM_NODE_TYPE,
  ENEMY_TRANSFORM,
  'newEnemyId',
  1
);
export const showBattleAnimationCoalescer = enemyNumberPairCoalescer(
  RMVA_SHOW_BATTLE_ANIMATION_NODE_TYPE,
  SHOW_BATTLE_ANIMATION,
  'animationId',
  1
);

export const forceActionCoalescer: RichCoalescer = {
  nodeType: RMVA_FORCE_ACTION_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, FORCE_ACTION);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        battlerType: asNumber(command.parameters[0], 0),
        battlerIndexOrId: asNumber(command.parameters[1], 0),
        skillId: asNumber(command.parameters[2], 1),
        targetIndex: asNumber(command.parameters[3], -1)
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;
    return [{
      code: FORCE_ACTION,
      indent: runIndent(params),
      parameters: [
        asNumber(params.battlerType, 0) === 0 ? 0 : 1,
        Math.max(0, Math.round(asNumber(params.battlerIndexOrId, 0))),
        Math.max(1, Math.round(asNumber(params.skillId, 1))),
        Math.max(-2, Math.round(asNumber(params.targetIndex, -1)))
      ]
    }];
  }
};

export const changeMapNameDisplayCoalescer = singleFlagCoalescer(
  RMVA_CHANGE_MAP_NAME_DISPLAY_NODE_TYPE,
  CHANGE_MAP_NAME_DISPLAY,
  'displayFlag'
);

export const changeTilesetCoalescer: RichCoalescer = {
  nodeType: RMVA_CHANGE_TILESET_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CHANGE_TILESET);
    if (command === null) return null;
    return { consumed: 1, params: { __rmvaRun: [command], tilesetId: asNumber(command.parameters[0], 1) } };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;
    return [{ code: CHANGE_TILESET, indent: runIndent(params), parameters: [Math.max(1, Math.round(asNumber(params.tilesetId, 1)))] }];
  }
};

export const changeBattleBackCoalescer: RichCoalescer = {
  nodeType: RMVA_CHANGE_BATTLE_BACK_NODE_TYPE,

  match(siblings, index) {
    const command = matchSingleLeaf(siblings, index, CHANGE_BATTLE_BACK);
    if (command === null) return null;
    return {
      consumed: 1,
      params: {
        __rmvaRun: [command],
        battleback1Name: firstString(command.parameters[0]),
        battleback2Name: firstString(command.parameters[1])
      }
    };
  },

  expand(params) {
    const run = retainedRun(params);
    if (params.__rmvaDirty !== true && run !== null) return run;
    return [{
      code: CHANGE_BATTLE_BACK,
      indent: runIndent(params),
      parameters: [firstString(params.battleback1Name), firstString(params.battleback2Name)]
    }];
  }
};

// --- Registry -------------------------------------------------------------

/** Ordered list of Wave-1 rich coalescers (first match wins). */
export const RICH_COALESCERS: readonly RichCoalescer[] = [
  textCoalescer,
  commentCoalescer,
  switchCoalescer,
  selfSwitchCoalescer,
  waitCoalescer,
  goldCoalescer,
  transferCoalescer,
  itemCoalescer,
  weaponCoalescer,
  armorCoalescer,
  variableCoalescer,
  labelCoalescer,
  jumpCoalescer,
  shakeCoalescer,
  changeHpCoalescer,
  changeMpCoalescer,
  recoverAllCoalescer,
  changeExpCoalescer,
  changeLevelCoalescer,
  changeStateCoalescer,
  changeSkillsCoalescer,
  nameInputCoalescer,
  showPictureCoalescer,
  rotatePictureCoalescer,
  erasePictureCoalescer,
  fadeoutBgmCoalescer,
  fadeoutBgsCoalescer,
  tintScreenCoalescer,
  flashScreenCoalescer,
  tintPictureCoalescer,
  playBgmCoalescer,
  playBgsCoalescer,
  playMeCoalescer,
  playSeCoalescer,
  moveRouteCoalescer,
  weatherCoalescer,
  parallaxCoalescer,
  movePictureCoalescer,
  actorGraphicCoalescer,
  vehicleGraphicCoalescer,
  locationInfoCoalescer,
  exitEventCoalescer,
  breakLoopCoalescer,
  gatherFollowersCoalescer,
  stopSeCoalescer,
  abortBattleCoalescer,
  openMenuCoalescer,
  openSaveCoalescer,
  gameOverCoalescer,
  returnToTitleCoalescer,
  saveBgmCoalescer,
  resumeBgmCoalescer,
  transparencyCoalescer,
  fadeoutScreenCoalescer,
  fadeinScreenCoalescer,
  scrollMapCoalescer,
  playMovieCoalescer,
  getOnOffVehicleCoalescer,
  eraseEventCoalescer,
  setVehicleLocationCoalescer,
  setEventLocationCoalescer,
  showAnimationCoalescer,
  showBalloonCoalescer,
  changePartyMemberCoalescer,
  changeBattleBgmCoalescer,
  changeVictoryMeCoalescer,
  changeSaveAccessCoalescer,
  changeMenuAccessCoalescer,
  changeEncounterCoalescer,
  changeFormationAccessCoalescer,
  changeWindowColorCoalescer,
  changePlayerFollowersCoalescer,
  inputNumberCoalescer,
  selectItemCoalescer,
  callCommonEventCoalescer,
  controlTimerCoalescer,
  scrollingTextCoalescer,
  changeParametersCoalescer,
  changeEquipmentCoalescer,
  changeNameCoalescer,
  changeNicknameCoalescer,
  changeClassCoalescer,
  shopCoalescer,
  scriptCoalescer,
  changeEnemyHpCoalescer,
  changeEnemyMpCoalescer,
  changeEnemyStateCoalescer,
  enemyRecoverAllCoalescer,
  enemyAppearCoalescer,
  enemyTransformCoalescer,
  showBattleAnimationCoalescer,
  forceActionCoalescer,
  changeMapNameDisplayCoalescer,
  changeTilesetCoalescer,
  changeBattleBackCoalescer
];

/** Build a `type → coalescer` lookup for the flatten (expand) direction. */
export function coalescerMap(coalescers: readonly RichCoalescer[]): Map<string, RichCoalescer> {
  const map = new Map<string, RichCoalescer>();
  for (const coalescer of coalescers) map.set(coalescer.nodeType, coalescer);
  return map;
}
