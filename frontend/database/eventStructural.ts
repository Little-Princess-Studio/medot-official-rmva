/**
 * Wave-1b structural (branching) coalescing for the RGSS ⇄ flowchart converter.
 *
 * Unlike a leaf {@link RichCoalescer} (eventCoalesce.ts), which folds a run of
 * sibling commands into one node's params, a {@link StructuralCoalescer} folds a
 * branching construct whose BODIES are separate subtrees. A Conditional Branch is
 * the sibling sequence `111(+thenBody) , 411(+elseBody) , 412`, where `thenBody`
 * is the 111 command's tree children and `elseBody` is the 411's children.
 *
 * The rich node retains the HEADER (111) and TERMINATORS (411/412) verbatim and
 * replays them on export (byte-identity), while the then/else bodies are emitted
 * as real graph branches off `then` / `else` handles — so editing a node INSIDE a
 * branch propagates naturally through the normal flatten recursion, and an
 * unedited construct round-trips byte-for-byte:
 *
 *     expandStructural(match.params, { then: thenTree, else: elseTree })
 *       deep-equals the original sibling sequence (when bodies unchanged)
 *
 * Condition editing is read-only in Wave 1b (the node visualises then/else
 * structure + a human-readable condition); the 111 header therefore always
 * replays verbatim. Branch restructuring (add/remove else) is a later wave.
 */

import type { RmvaEventCommand } from '../eventCommands';
import type { CommandTreeNode } from './eventTree';

/** A then/else branch body to be emitted off a named source handle. */
export interface StructuralBranch {
  handle: string;
  children: CommandTreeNode[];
}

/** Result of a successful structural match. */
export interface StructuralMatch {
  /** Number of consecutive siblings consumed (2 for if-only, 3 for if/else). */
  consumed: number;
  /** Plugin node `type` produced (e.g. `rmva.if`). */
  nodeType: string;
  /** Rich-node params (condition summary + retained header/terminators). */
  params: Record<string, unknown>;
  /** Branch bodies to recurse into named handles. */
  branches: StructuralBranch[];
}

/** A reversible rule that folds a branching construct into one rich node. */
export interface StructuralCoalescer {
  /** Plugin node `type` produced. */
  nodeType: string;
  /** Source handles whose chains are the branch bodies (read on flatten). */
  branchHandles: readonly string[];
  /** Try to match a branching construct at `index`; return the match or null. */
  matchStructural(siblings: readonly CommandTreeNode[], index: number): StructuralMatch | null;
  /** Rebuild the sibling sequence from params + flattened branch bodies. */
  expandStructural(
    params: Record<string, unknown>,
    branchesByHandle: Map<string, CommandTreeNode[]>
  ): CommandTreeNode[];
}

// --- Command codes --------------------------------------------------------
const IF = 111;
const ELSE = 411;
const BRANCH_END = 412;
const LOOP = 112;
const REPEAT_ABOVE = 413;
const CHOICES = 102;
const WHEN = 402;
const WHEN_CANCEL = 403;
const CHOICES_END = 404;
const BATTLE = 301;
const BATTLE_WIN = 601;
const BATTLE_ESCAPE = 602;
const BATTLE_LOSE = 603;
const BATTLE_END = 604;

/** Branch handle ids for the If node. */
export const IF_THEN_HANDLE = 'then';
export const IF_ELSE_HANDLE = 'else';

/** Branch handle id for the Loop node body. */
export const LOOP_BODY_HANDLE = 'loopBody';

/** Max selectable choices in RMVA (the editor caps Show Choices at 4 options). */
export const MAX_CHOICES = 4;
/** Branch handle ids for the Choices node's `when` branches (when0..when3). */
export const WHEN_HANDLES: readonly string[] = ['when0', 'when1', 'when2', 'when3'];
/** Branch handle id for the Choices node's cancel branch. */
export const CANCEL_HANDLE = 'cancel';

/** Branch handle ids for the Battle node's result branches. */
export const BATTLE_WIN_HANDLE = 'win';
export const BATTLE_ESCAPE_HANDLE = 'escape';
export const BATTLE_LOSE_HANDLE = 'lose';

/** `rmva.if` node type. */
export const RMVA_IF_NODE_TYPE = 'rmva.if';

/** `rmva.loop` node type. */
export const RMVA_LOOP_NODE_TYPE = 'rmva.loop';

/** `rmva.choices` node type. */
export const RMVA_CHOICES_NODE_TYPE = 'rmva.choices';

/** `rmva.battle` node type. */
export const RMVA_BATTLE_NODE_TYPE = 'rmva.battle';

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

function retainedCommand(value: unknown): RmvaEventCommand | null {
  return isCommand(value) ? value : null;
}

function paramAt(command: RmvaEventCommand, index: number): unknown {
  return command.parameters[index];
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Human-readable, read-only summary of a 111 Conditional Branch's condition. */
export function summarizeCondition(header: RmvaEventCommand): string {
  const type = asNumber(paramAt(header, 0), -1);
  switch (type) {
    case 0: {
      const on = asNumber(paramAt(header, 2)) === 0;
      return `Switch [${asNumber(paramAt(header, 1))}] is ${on ? 'ON' : 'OFF'}`;
    }
    case 1: {
      const ops = ['==', '>=', '<=', '>', '<', '!='];
      const op = ops[asNumber(paramAt(header, 4))] ?? '?';
      const rhs = asNumber(paramAt(header, 2)) === 0
        ? String(asNumber(paramAt(header, 3)))
        : `Variable [${asNumber(paramAt(header, 3))}]`;
      return `Variable [${asNumber(paramAt(header, 1))}] ${op} ${rhs}`;
    }
    case 2: {
      const on = asNumber(paramAt(header, 2)) === 0;
      const ch = paramAt(header, 1);
      return `Self Switch ${typeof ch === 'string' ? ch : 'A'} is ${on ? 'ON' : 'OFF'}`;
    }
    case 7:
      return 'Gold condition';
    case 12: {
      const script = paramAt(header, 1);
      return `Script: ${typeof script === 'string' ? script : ''}`;
    }
    default:
      return 'Condition';
  }
}

function synthesizeHeader(indent: number): RmvaEventCommand {
  // A default "Switch [1] is ON" condition for hand-added nodes.
  return { code: IF, indent, parameters: [0, 1, 0] };
}

export const ifCoalescer: StructuralCoalescer = {
  nodeType: RMVA_IF_NODE_TYPE,
  branchHandles: [IF_THEN_HANDLE, IF_ELSE_HANDLE],

  matchStructural(siblings, index) {
    const headerNode = siblings[index];
    if (headerNode === undefined || headerNode.command.code !== IF) return null;

    let consumed = 1;
    let elseNode: CommandTreeNode | undefined;
    let endNode: CommandTreeNode | undefined;

    const next = siblings[index + 1];
    if (next !== undefined && next.command.code === ELSE) {
      elseNode = next;
      consumed += 1;
      const after = siblings[index + 2];
      if (after !== undefined && after.command.code === BRANCH_END) {
        endNode = after;
        consumed += 1;
      }
    } else if (next !== undefined && next.command.code === BRANCH_END) {
      endNode = next;
      consumed += 1;
    }

    // Require a well-formed 412 terminator; otherwise leave 111 as a passthrough
    // node (still round-trips via the Wave-0 body handle).
    if (endNode === undefined) return null;

    const branches: StructuralBranch[] = [{ handle: IF_THEN_HANDLE, children: headerNode.children }];
    if (elseNode !== undefined) {
      branches.push({ handle: IF_ELSE_HANDLE, children: elseNode.children });
    }

    return {
      consumed,
      nodeType: RMVA_IF_NODE_TYPE,
      params: {
        __rmvaHeader: headerNode.command,
        __rmvaElse: elseNode?.command,
        __rmvaEnd: endNode.command,
        hasElse: elseNode !== undefined,
        conditionSummary: summarizeCondition(headerNode.command)
      },
      branches
    };
  },

  expandStructural(params, branchesByHandle) {
    const thenTree = branchesByHandle.get(IF_THEN_HANDLE) ?? [];
    const elseTree = branchesByHandle.get(IF_ELSE_HANDLE) ?? [];

    const header = retainedCommand(params.__rmvaHeader) ?? synthesizeHeader(0);
    const indent = header.indent;

    const result: CommandTreeNode[] = [{ command: header, children: thenTree }];

    if (params.hasElse === true) {
      const elseCommand = retainedCommand(params.__rmvaElse) ?? { code: ELSE, indent, parameters: [] };
      result.push({ command: elseCommand, children: elseTree });
    }

    const endCommand = retainedCommand(params.__rmvaEnd) ?? { code: BRANCH_END, indent, parameters: [] };
    result.push({ command: endCommand, children: [] });

    return result;
  }
};

/**
 * A Loop is the sibling sequence `112(+body) , 413` — like an if without else,
 * with one branch body. Break Loop (113) stays a passthrough leaf inside the body.
 * The 112 header + 413 terminator are retained and replayed for byte-identity.
 */
export const loopCoalescer: StructuralCoalescer = {
  nodeType: RMVA_LOOP_NODE_TYPE,
  branchHandles: [LOOP_BODY_HANDLE],

  matchStructural(siblings, index) {
    const headerNode = siblings[index];
    if (headerNode === undefined || headerNode.command.code !== LOOP) return null;

    const endNode = siblings[index + 1];
    if (endNode === undefined || endNode.command.code !== REPEAT_ABOVE) return null;

    return {
      consumed: 2,
      nodeType: RMVA_LOOP_NODE_TYPE,
      params: {
        __rmvaHeader: headerNode.command,
        __rmvaEnd: endNode.command
      },
      branches: [{ handle: LOOP_BODY_HANDLE, children: headerNode.children }]
    };
  },

  expandStructural(params, branchesByHandle) {
    const body = branchesByHandle.get(LOOP_BODY_HANDLE) ?? [];
    const header = retainedCommand(params.__rmvaHeader) ?? { code: LOOP, indent: 0, parameters: [] };
    const indent = header.indent;
    const endCommand = retainedCommand(params.__rmvaEnd) ?? { code: REPEAT_ABOVE, indent, parameters: [] };

    return [
      { command: header, children: body },
      { command: endCommand, children: [] }
    ];
  }
};

/** Read a header command's first parameter as a string array (choice texts). */
function headerArrayParam(header: RmvaEventCommand): string[] {
  const first = header.parameters[0];
  if (Array.isArray(first)) return first.map((value) => (typeof value === 'string' ? value : String(value)));
  return [];
}

/**
 * Show Choices is `102 , 402[*](+whenBody) , [403(+cancelBody)] , 404` where ALL
 * rows are SIBLINGS at the same indent as the 102 (verified from the interpreter:
 * 102 sets `@branch[@indent]=n` and each 402 reads `@branch[@indent]`, so they
 * share an indent — exactly like If's 111/411/412). The 102 itself has no body;
 * each 402/403 owns its branch body as tree children.
 *
 * Each 402 maps to a `whenN` handle by position; the optional 403 maps to
 * `cancel`. All row commands (102/402/403/404) are retained and replayed verbatim,
 * while the bodies are emitted as graph branches. Falls back to null (Wave-0
 * passthrough) for >4 choices, a missing 404, or an unexpected row code.
 */
export const choicesCoalescer: StructuralCoalescer = {
  nodeType: RMVA_CHOICES_NODE_TYPE,
  branchHandles: [...WHEN_HANDLES, CANCEL_HANDLE],

  matchStructural(siblings, index) {
    const headerNode = siblings[index];
    if (headerNode === undefined || headerNode.command.code !== CHOICES) return null;

    const branches: StructuralBranch[] = [];
    const whenCommands: RmvaEventCommand[] = [];
    let cancelCommand: RmvaEventCommand | undefined;
    let endCommand: RmvaEventCommand | undefined;
    let consumed = 1; // the 102 header itself
    let whenCount = 0;
    let cursor = index + 1;

    while (cursor < siblings.length) {
      const row = siblings[cursor];
      const code = row.command.code;
      if (code === WHEN) {
        if (whenCount >= MAX_CHOICES) return null; // too many — leave as passthrough
        branches.push({ handle: WHEN_HANDLES[whenCount], children: row.children });
        whenCommands.push(row.command);
        whenCount += 1;
        consumed += 1;
        cursor += 1;
      } else if (code === WHEN_CANCEL) {
        cancelCommand = row.command;
        branches.push({ handle: CANCEL_HANDLE, children: row.children });
        consumed += 1;
        cursor += 1;
      } else if (code === CHOICES_END) {
        endCommand = row.command;
        consumed += 1;
        break;
      } else {
        break; // unexpected sibling — stop collecting
      }
    }

    // Require a well-formed 404 terminator; otherwise 102 stays a passthrough.
    if (endCommand === undefined) return null;

    return {
      consumed,
      nodeType: RMVA_CHOICES_NODE_TYPE,
      params: {
        __rmvaHeader: headerNode.command,
        __rmvaWhens: whenCommands,
        __rmvaCancel: cancelCommand,
        __rmvaEnd: endCommand,
        choices: headerArrayParam(headerNode.command),
        hasCancel: cancelCommand !== undefined
      },
      branches
    };
  },

  expandStructural(params, branchesByHandle) {
    const header = retainedCommand(params.__rmvaHeader) ?? { code: CHOICES, indent: 0, parameters: [[], 0] };
    const indent = header.indent;
    const whens = Array.isArray(params.__rmvaWhens) ? params.__rmvaWhens : [];

    // The 102 header is emitted with NO body; the 402/403/404 follow as siblings.
    const result: CommandTreeNode[] = [{ command: header, children: [] }];

    whens.forEach((whenCommand, whenIndex) => {
      const command = retainedCommand(whenCommand) ?? { code: WHEN, indent, parameters: [whenIndex, ''] };
      result.push({ command, children: branchesByHandle.get(WHEN_HANDLES[whenIndex]) ?? [] });
    });

    if (params.hasCancel === true) {
      const cancelCommand = retainedCommand(params.__rmvaCancel) ?? { code: WHEN_CANCEL, indent, parameters: [] };
      result.push({ command: cancelCommand, children: branchesByHandle.get(CANCEL_HANDLE) ?? [] });
    }

    const endCommand = retainedCommand(params.__rmvaEnd) ?? { code: CHOICES_END, indent, parameters: [] };
    result.push({ command: endCommand, children: [] });

    return result;
  }
};

/**
 * Battle Processing is `301 , [601(+winBody)] , [602(+escapeBody)] ,
 * [603(+loseBody)] , 604` — all SIBLINGS at the 301's indent (same mechanism as
 * choices/if: 301 sets `@branch[@indent]` and 601/602/603 read it). Each result
 * row is optional and maps to a FIXED named handle (win/escape/lose). All row
 * commands (301/601/602/603/604) are retained and replayed verbatim; the bodies
 * are emitted as graph branches. Falls back to null (passthrough) without a 604.
 */
export const battleCoalescer: StructuralCoalescer = {
  nodeType: RMVA_BATTLE_NODE_TYPE,
  branchHandles: [BATTLE_WIN_HANDLE, BATTLE_ESCAPE_HANDLE, BATTLE_LOSE_HANDLE],

  matchStructural(siblings, index) {
    const headerNode = siblings[index];
    if (headerNode === undefined || headerNode.command.code !== BATTLE) return null;

    const branches: StructuralBranch[] = [];
    let winCommand: RmvaEventCommand | undefined;
    let escapeCommand: RmvaEventCommand | undefined;
    let loseCommand: RmvaEventCommand | undefined;
    let endCommand: RmvaEventCommand | undefined;
    let consumed = 1; // the 301 header
    let cursor = index + 1;

    while (cursor < siblings.length) {
      const row = siblings[cursor];
      const code = row.command.code;
      if (code === BATTLE_WIN && winCommand === undefined) {
        winCommand = row.command;
        branches.push({ handle: BATTLE_WIN_HANDLE, children: row.children });
      } else if (code === BATTLE_ESCAPE && escapeCommand === undefined) {
        escapeCommand = row.command;
        branches.push({ handle: BATTLE_ESCAPE_HANDLE, children: row.children });
      } else if (code === BATTLE_LOSE && loseCommand === undefined) {
        loseCommand = row.command;
        branches.push({ handle: BATTLE_LOSE_HANDLE, children: row.children });
      } else if (code === BATTLE_END) {
        endCommand = row.command;
        consumed += 1;
        break;
      } else {
        break; // unexpected sibling — stop collecting
      }
      consumed += 1;
      cursor += 1;
    }

    // A battle WITH result handling ends in 604. A BARE 301 (the common "just
    // fight, then continue linearly" case, with NO 601/602/603/604 at all) is
    // ALSO a valid battle — match it so it renders as a Battle node instead of a
    // generic `rmva.command`. Only a 301 that HAS result rows but is MISSING the
    // closing 604 is malformed → leave it as a passthrough.
    const hasResultRows = branches.length > 0;
    if (endCommand === undefined && hasResultRows) return null;

    return {
      consumed,
      nodeType: RMVA_BATTLE_NODE_TYPE,
      params: {
        __rmvaHeader: headerNode.command,
        __rmvaWin: winCommand,
        __rmvaEscape: escapeCommand,
        __rmvaLose: loseCommand,
        __rmvaEnd: endCommand,
        hasWin: winCommand !== undefined,
        hasEscape: escapeCommand !== undefined,
        hasLose: loseCommand !== undefined,
        // Whether the source had a 604 terminator. A bare 301 has none, and must
        // NOT gain a phantom 604 on export (byte-identity).
        hasEnd: endCommand !== undefined
      },
      branches
    };
  },

  expandStructural(params, branchesByHandle) {
    const header = retainedCommand(params.__rmvaHeader) ?? { code: BATTLE, indent: 0, parameters: [0, 0, false, false] };
    const indent = header.indent;
    const result: CommandTreeNode[] = [{ command: header, children: [] }];

    if (params.hasWin === true) {
      const command = retainedCommand(params.__rmvaWin) ?? { code: BATTLE_WIN, indent, parameters: [] };
      result.push({ command, children: branchesByHandle.get(BATTLE_WIN_HANDLE) ?? [] });
    }
    if (params.hasEscape === true) {
      const command = retainedCommand(params.__rmvaEscape) ?? { code: BATTLE_ESCAPE, indent, parameters: [] };
      result.push({ command, children: branchesByHandle.get(BATTLE_ESCAPE_HANDLE) ?? [] });
    }
    if (params.hasLose === true) {
      const command = retainedCommand(params.__rmvaLose) ?? { code: BATTLE_LOSE, indent, parameters: [] };
      result.push({ command, children: branchesByHandle.get(BATTLE_LOSE_HANDLE) ?? [] });
    }

    const endCommand = retainedCommand(params.__rmvaEnd) ?? { code: BATTLE_END, indent, parameters: [] };
    if (params.hasEnd !== false) {
      // Only replay a 604 when the source had one. A bare 301 (hasEnd === false)
      // must NOT gain a phantom terminator, or export would break byte-identity.
      result.push({ command: endCommand, children: [] });
    }

    return result;
  }
};

/** Ordered list of Wave-1b structural coalescers (first match wins). */
export const STRUCTURAL_COALESCERS: readonly StructuralCoalescer[] = [
  ifCoalescer,
  loopCoalescer,
  choicesCoalescer,
  battleCoalescer
];

/** Build a `type → structural coalescer` lookup for the flatten direction. */
export function structuralMap(coalescers: readonly StructuralCoalescer[]): Map<string, StructuralCoalescer> {
  const map = new Map<string, StructuralCoalescer>();
  for (const coalescer of coalescers) map.set(coalescer.nodeType, coalescer);
  return map;
}
