import { describe, expect, it } from 'vitest';
import {
  ifCoalescer,
  loopCoalescer,
  choicesCoalescer,
  battleCoalescer,
  summarizeCondition,
  structuralMap,
  STRUCTURAL_COALESCERS,
  RMVA_IF_NODE_TYPE,
  RMVA_LOOP_NODE_TYPE,
  RMVA_CHOICES_NODE_TYPE,
  RMVA_BATTLE_NODE_TYPE,
  IF_THEN_HANDLE,
  IF_ELSE_HANDLE,
  LOOP_BODY_HANDLE,
  WHEN_HANDLES,
  CANCEL_HANDLE,
  BATTLE_WIN_HANDLE,
  BATTLE_ESCAPE_HANDLE,
  BATTLE_LOSE_HANDLE
} from './eventStructural';
import type { CommandTreeNode } from './eventTree';
import type { RmvaEventCommand } from '../eventCommands';

function leaf(code: number, indent: number, parameters: unknown[] = []): CommandTreeNode {
  return { command: { code, indent, parameters }, children: [] };
}

function node(code: number, indent: number, parameters: unknown[], children: CommandTreeNode[]): CommandTreeNode {
  return { command: { code, indent, parameters }, children };
}

/** if/else/end as it appears after LAYER A: 111(+then), 411(+else), 412. */
function ifElseSiblings(): CommandTreeNode[] {
  return [
    node(111, 0, [0, 1, 0], [leaf(101, 1, ['then'])]),
    node(411, 0, [], [leaf(101, 1, ['else'])]),
    leaf(412, 0, [])
  ];
}

function branchesMap(then: CommandTreeNode[], els: CommandTreeNode[]): Map<string, CommandTreeNode[]> {
  return new Map([
    [IF_THEN_HANDLE, then],
    [IF_ELSE_HANDLE, els]
  ]);
}

describe('eventStructural — ifCoalescer match', () => {
  it('matches 111/411/412 and consumes all three siblings', () => {
    const match = ifCoalescer.matchStructural(ifElseSiblings(), 0);
    expect(match).not.toBeNull();
    expect(match?.consumed).toBe(3);
    expect(match?.nodeType).toBe(RMVA_IF_NODE_TYPE);
    expect(match?.params.hasElse).toBe(true);
  });

  it('exposes then/else bodies as branches off their handles', () => {
    const match = ifCoalescer.matchStructural(ifElseSiblings(), 0);
    const handles = match?.branches.map((b) => b.handle);
    expect(handles).toEqual([IF_THEN_HANDLE, IF_ELSE_HANDLE]);
    expect(match?.branches[0].children[0].command.parameters).toEqual(['then']);
    expect(match?.branches[1].children[0].command.parameters).toEqual(['else']);
  });

  it('matches an if WITHOUT else (111 + 412)', () => {
    const siblings = [node(111, 0, [0, 1, 0], [leaf(121, 1, [1, 1, 0])]), leaf(412, 0, [])];
    const match = ifCoalescer.matchStructural(siblings, 0);
    expect(match?.consumed).toBe(2);
    expect(match?.params.hasElse).toBe(false);
    expect(match?.branches.map((b) => b.handle)).toEqual([IF_THEN_HANDLE]);
  });

  it('returns null when the head is not 111', () => {
    expect(ifCoalescer.matchStructural(ifElseSiblings(), 1)).toBeNull();
  });

  it('returns null for a malformed 111 with no 412 terminator', () => {
    const siblings = [node(111, 0, [0, 1, 0], [leaf(101, 1, ['x'])]), leaf(0, 0, [])];
    expect(ifCoalescer.matchStructural(siblings, 0)).toBeNull();
  });

  it('retains header/else/end commands verbatim for replay', () => {
    const siblings = ifElseSiblings();
    const match = ifCoalescer.matchStructural(siblings, 0);
    expect(match?.params.__rmvaHeader).toBe(siblings[0].command);
    expect(match?.params.__rmvaElse).toBe(siblings[1].command);
    expect(match?.params.__rmvaEnd).toBe(siblings[2].command);
  });
});

describe('eventStructural — ifCoalescer expand (byte-identity replay)', () => {
  it('expandStructural rebuilds the exact sibling sequence when bodies unchanged', () => {
    const siblings = ifElseSiblings();
    const match = ifCoalescer.matchStructural(siblings, 0);
    const then = match?.branches[0].children ?? [];
    const els = match?.branches[1].children ?? [];

    const rebuilt = ifCoalescer.expandStructural(match?.params ?? {}, branchesMap(then, els));
    expect(rebuilt).toEqual(siblings);
  });

  it('preserves header/terminator command references (byte-identity)', () => {
    const siblings = ifElseSiblings();
    const match = ifCoalescer.matchStructural(siblings, 0);
    const rebuilt = ifCoalescer.expandStructural(
      match?.params ?? {},
      branchesMap(match?.branches[0].children ?? [], match?.branches[1].children ?? [])
    );
    expect(rebuilt[0].command).toBe(siblings[0].command); // 111
    expect(rebuilt[1].command).toBe(siblings[1].command); // 411
    expect(rebuilt[2].command).toBe(siblings[2].command); // 412
  });

  it('propagates an edited then-body through expand', () => {
    const siblings = ifElseSiblings();
    const match = ifCoalescer.matchStructural(siblings, 0);
    const editedThen = [leaf(121, 1, [9, 9, 0])];
    const rebuilt = ifCoalescer.expandStructural(
      match?.params ?? {},
      branchesMap(editedThen, match?.branches[1].children ?? [])
    );
    expect(rebuilt[0].children).toEqual(editedThen);
    // else + terminators still the originals
    expect(rebuilt[1].command).toBe(siblings[1].command);
    expect(rebuilt[2].command).toBe(siblings[2].command);
  });

  it('rebuilds an if-only construct (no else) with empty then', () => {
    const siblings = [node(111, 2, [0, 3, 0], []), leaf(412, 2, [])];
    const match = ifCoalescer.matchStructural(siblings, 0);
    const rebuilt = ifCoalescer.expandStructural(match?.params ?? {}, branchesMap([], []));
    expect(rebuilt.map((n) => n.command.code)).toEqual([111, 412]);
  });
});

describe('eventStructural — condition summaries', () => {
  it('summarizes switch conditions', () => {
    expect(summarizeCondition({ code: 111, indent: 0, parameters: [0, 5, 0] })).toBe('Switch [5] is ON');
    expect(summarizeCondition({ code: 111, indent: 0, parameters: [0, 5, 1] })).toBe('Switch [5] is OFF');
  });

  it('summarizes variable comparisons', () => {
    expect(summarizeCondition({ code: 111, indent: 0, parameters: [1, 2, 0, 10, 1] })).toBe('Variable [2] >= 10');
    expect(summarizeCondition({ code: 111, indent: 0, parameters: [1, 2, 1, 3, 0] })).toBe('Variable [2] == Variable [3]');
  });

  it('summarizes script conditions', () => {
    expect(summarizeCondition({ code: 111, indent: 0, parameters: [12, '$game_party.gold > 0'] })).toBe(
      'Script: $game_party.gold > 0'
    );
  });
});

describe('eventStructural — registry', () => {
  it('STRUCTURAL_COALESCERS exposes the if coalescer', () => {
    expect(STRUCTURAL_COALESCERS.map((c) => c.nodeType)).toEqual([
      RMVA_IF_NODE_TYPE,
      RMVA_LOOP_NODE_TYPE,
      RMVA_CHOICES_NODE_TYPE,
      RMVA_BATTLE_NODE_TYPE
    ]);
  });

  it('structuralMap maps node types to coalescers', () => {
    const map = structuralMap(STRUCTURAL_COALESCERS);
    expect(map.get(RMVA_IF_NODE_TYPE)).toBe(ifCoalescer);
    expect(map.get('nope')).toBeUndefined();
  });

  it('exposes branchHandles for the flatten direction', () => {
    expect(ifCoalescer.branchHandles).toEqual([IF_THEN_HANDLE, IF_ELSE_HANDLE]);
  });

  it('synthesizes a default header for a hand-added node with no retained command', () => {
    const rebuilt: CommandTreeNode[] = ifCoalescer.expandStructural(
      { hasElse: false },
      new Map<string, CommandTreeNode[]>()
    );
    const codes = rebuilt.map((n) => n.command.code);
    expect(codes).toEqual([111, 412]);
    const header: RmvaEventCommand = rebuilt[0].command;
    expect(header.parameters).toEqual([0, 1, 0]);
  });
});

describe('eventStructural — loopCoalescer (112/413)', () => {
  function loopSiblings(): CommandTreeNode[] {
    return [
      node(112, 0, [], [leaf(101, 1, ['looping']), leaf(113, 1, [])]),
      leaf(413, 0, [])
    ];
  }

  it('matches 112/413 and consumes both siblings', () => {
    const match = loopCoalescer.matchStructural(loopSiblings(), 0);
    expect(match?.consumed).toBe(2);
    expect(match?.nodeType).toBe(RMVA_LOOP_NODE_TYPE);
    expect(match?.branches.map((b) => b.handle)).toEqual([LOOP_BODY_HANDLE]);
  });

  it('exposes the loop body (including a Break Loop 113) off the loopBody handle', () => {
    const match = loopCoalescer.matchStructural(loopSiblings(), 0);
    const body = match?.branches[0].children ?? [];
    expect(body.map((n) => n.command.code)).toEqual([101, 113]);
  });

  it('returns null when there is no 413 terminator', () => {
    const siblings = [node(112, 0, [], [leaf(101, 1, ['x'])]), leaf(0, 0, [])];
    expect(loopCoalescer.matchStructural(siblings, 0)).toBeNull();
  });

  it('returns null when the head is not 112', () => {
    expect(loopCoalescer.matchStructural(loopSiblings(), 1)).toBeNull();
  });

  it('expandStructural rebuilds the exact 112/413 sequence when body unchanged', () => {
    const siblings = loopSiblings();
    const match = loopCoalescer.matchStructural(siblings, 0);
    const body = match?.branches[0].children ?? [];
    const rebuilt = loopCoalescer.expandStructural(
      match?.params ?? {},
      new Map([[LOOP_BODY_HANDLE, body]])
    );
    expect(rebuilt).toEqual(siblings);
    expect(rebuilt[0].command).toBe(siblings[0].command); // 112 ref
    expect(rebuilt[1].command).toBe(siblings[1].command); // 413 ref
  });

  it('propagates an edited loop body through expand', () => {
    const siblings = loopSiblings();
    const match = loopCoalescer.matchStructural(siblings, 0);
    const editedBody = [leaf(121, 1, [1, 1, 0])];
    const rebuilt = loopCoalescer.expandStructural(
      match?.params ?? {},
      new Map([[LOOP_BODY_HANDLE, editedBody]])
    );
    expect(rebuilt[0].children).toEqual(editedBody);
    expect(rebuilt[1].command).toBe(siblings[1].command); // terminator unchanged
  });
});

describe('eventStructural — choicesCoalescer (102/402/403/404)', () => {
  /** 102 then two whens + a cancel — all SIBLINGS at the 102's indent; each
   *  402/403 owns its branch body as children at indent+1. */
  function choicesSiblings(): CommandTreeNode[] {
    return [
      node(102, 0, [['Yes', 'No'], 1], []),
      node(402, 0, [0, 'Yes'], [leaf(101, 1, ['picked yes'])]),
      node(402, 0, [1, 'No'], [leaf(101, 1, ['picked no'])]),
      node(403, 0, [], [leaf(101, 1, ['cancelled'])]),
      leaf(404, 0, []),
      leaf(0, 0, [])
    ];
  }

  function branchMap(entries: [string, CommandTreeNode[]][]): Map<string, CommandTreeNode[]> {
    return new Map(entries);
  }

  it('matches a 102 and consumes the 102 + all sibling rows through 404', () => {
    const match = choicesCoalescer.matchStructural(choicesSiblings(), 0);
    expect(match?.consumed).toBe(5); // 102 + 402 + 402 + 403 + 404
    expect(match?.nodeType).toBe(RMVA_CHOICES_NODE_TYPE);
    expect(match?.params.choices).toEqual(['Yes', 'No']);
    expect(match?.params.hasCancel).toBe(true);
  });

  it('maps each when to when0/when1 and the cancel to the cancel handle', () => {
    const match = choicesCoalescer.matchStructural(choicesSiblings(), 0);
    const handles = match?.branches.map((b) => b.handle);
    expect(handles).toEqual([WHEN_HANDLES[0], WHEN_HANDLES[1], CANCEL_HANDLE]);
    expect(match?.branches[0].children[0].command.parameters).toEqual(['picked yes']);
    expect(match?.branches[2].children[0].command.parameters).toEqual(['cancelled']);
  });

  it('returns null when there is no 404 terminator', () => {
    const malformed = [node(102, 0, [[], 0], []), node(402, 0, [0, 'A'], []), leaf(0, 0, [])];
    expect(choicesCoalescer.matchStructural(malformed, 0)).toBeNull();
  });

  it('returns null for more than 4 choices (left as passthrough)', () => {
    const fiveWhens = [
      node(102, 0, [['a', 'b', 'c', 'd', 'e'], 0], []),
      node(402, 0, [0, 'a'], []),
      node(402, 0, [1, 'b'], []),
      node(402, 0, [2, 'c'], []),
      node(402, 0, [3, 'd'], []),
      node(402, 0, [4, 'e'], []),
      leaf(404, 0, [])
    ];
    expect(choicesCoalescer.matchStructural(fiveWhens, 0)).toBeNull();
  });

  it('expandStructural rebuilds the exact 102 sibling sequence when unchanged', () => {
    const siblings = choicesSiblings();
    const match = choicesCoalescer.matchStructural(siblings, 0);
    const branches = branchMap([
      [WHEN_HANDLES[0], match?.branches[0].children ?? []],
      [WHEN_HANDLES[1], match?.branches[1].children ?? []],
      [CANCEL_HANDLE, match?.branches[2].children ?? []]
    ]);
    const rebuilt = choicesCoalescer.expandStructural(match?.params ?? {}, branches);
    // The 5 consumed rows (102, 402, 402, 403, 404) are rebuilt in order.
    expect(rebuilt).toEqual(siblings.slice(0, 5));
    expect(rebuilt[0].command).toBe(siblings[0].command); // 102 ref
    expect(rebuilt[4].command).toBe(siblings[4].command); // 404 ref
  });

  it('rebuilds a choices WITHOUT cancel', () => {
    const siblings = [
      node(102, 0, [['Only'], 0], []),
      node(402, 0, [0, 'Only'], [leaf(121, 1, [1, 1, 0])]),
      leaf(404, 0, [])
    ];
    const match = choicesCoalescer.matchStructural(siblings, 0);
    expect(match?.params.hasCancel).toBe(false);
    const rebuilt = choicesCoalescer.expandStructural(
      match?.params ?? {},
      branchMap([[WHEN_HANDLES[0], match?.branches[0].children ?? []]])
    );
    expect(rebuilt.map((n) => n.command.code)).toEqual([102, 402, 404]);
  });

  it('propagates an edited when-body through expand', () => {
    const siblings = choicesSiblings();
    const match = choicesCoalescer.matchStructural(siblings, 0);
    const editedWhen0 = [leaf(121, 1, [9, 9, 0])];
    const rebuilt = choicesCoalescer.expandStructural(
      match?.params ?? {},
      branchMap([
        [WHEN_HANDLES[0], editedWhen0],
        [WHEN_HANDLES[1], match?.branches[1].children ?? []],
        [CANCEL_HANDLE, match?.branches[2].children ?? []]
      ])
    );
    expect(rebuilt[1].children).toEqual(editedWhen0); // the first 402's body
    expect(rebuilt[4].command).toBe(siblings[4].command); // 404 ref
  });
});

describe('eventStructural — battleCoalescer (301/601/602/603/604)', () => {
  /** 301 then win/escape/lose + 604 — all SIBLINGS at the 301's indent. */
  function battleSiblings(): CommandTreeNode[] {
    return [
      node(301, 0, [0, 5, false, false], []),
      node(601, 0, [], [leaf(101, 1, ['you won'])]),
      node(602, 0, [], [leaf(101, 1, ['you fled'])]),
      node(603, 0, [], [leaf(101, 1, ['you lost'])]),
      leaf(604, 0, []),
      leaf(0, 0, [])
    ];
  }

  function branchMap(entries: [string, CommandTreeNode[]][]): Map<string, CommandTreeNode[]> {
    return new Map(entries);
  }

  it('matches 301 and consumes the header + win/escape/lose + 604', () => {
    const match = battleCoalescer.matchStructural(battleSiblings(), 0);
    expect(match?.consumed).toBe(5);
    expect(match?.nodeType).toBe(RMVA_BATTLE_NODE_TYPE);
    expect(match?.params.hasWin).toBe(true);
    expect(match?.params.hasEscape).toBe(true);
    expect(match?.params.hasLose).toBe(true);
  });

  it('maps result rows to win/escape/lose handles', () => {
    const match = battleCoalescer.matchStructural(battleSiblings(), 0);
    expect(match?.branches.map((b) => b.handle)).toEqual([
      BATTLE_WIN_HANDLE,
      BATTLE_ESCAPE_HANDLE,
      BATTLE_LOSE_HANDLE
    ]);
    expect(match?.branches[0].children[0].command.parameters).toEqual(['you won']);
  });

  it('matches a battle with only some result branches (e.g. win + lose, no escape)', () => {
    const siblings = [
      node(301, 0, [0, 1, true, false], []),
      node(601, 0, [], [leaf(121, 1, [1, 1, 0])]),
      node(603, 0, [], [leaf(121, 1, [2, 1, 0])]),
      leaf(604, 0, [])
    ];
    const match = battleCoalescer.matchStructural(siblings, 0);
    expect(match?.params.hasWin).toBe(true);
    expect(match?.params.hasEscape).toBe(false);
    expect(match?.params.hasLose).toBe(true);
    expect(match?.branches.map((b) => b.handle)).toEqual([BATTLE_WIN_HANDLE, BATTLE_LOSE_HANDLE]);
  });

  it('returns null without a 604 terminator', () => {
    const malformed = [node(301, 0, [0, 1, false, false], []), node(601, 0, [], []), leaf(0, 0, [])];
    expect(battleCoalescer.matchStructural(malformed, 0)).toBeNull();
  });

  it('expandStructural rebuilds the exact 301 sequence when unchanged', () => {
    const siblings = battleSiblings();
    const match = battleCoalescer.matchStructural(siblings, 0);
    const rebuilt = battleCoalescer.expandStructural(
      match?.params ?? {},
      branchMap([
        [BATTLE_WIN_HANDLE, match?.branches[0].children ?? []],
        [BATTLE_ESCAPE_HANDLE, match?.branches[1].children ?? []],
        [BATTLE_LOSE_HANDLE, match?.branches[2].children ?? []]
      ])
    );
    expect(rebuilt).toEqual(siblings.slice(0, 5));
    expect(rebuilt[0].command).toBe(siblings[0].command); // 301 ref
    expect(rebuilt[4].command).toBe(siblings[4].command); // 604 ref
  });

  it('propagates an edited win-body through expand', () => {
    const siblings = battleSiblings();
    const match = battleCoalescer.matchStructural(siblings, 0);
    const editedWin = [leaf(121, 1, [7, 7, 0])];
    const rebuilt = battleCoalescer.expandStructural(
      match?.params ?? {},
      branchMap([
        [BATTLE_WIN_HANDLE, editedWin],
        [BATTLE_ESCAPE_HANDLE, match?.branches[1].children ?? []],
        [BATTLE_LOSE_HANDLE, match?.branches[2].children ?? []]
      ])
    );
    expect(rebuilt[1].children).toEqual(editedWin);
    expect(rebuilt[4].command).toBe(siblings[4].command); // 604 ref unchanged
  });

  it('matches a BARE 301 with no result rows and no 604', () => {
    // RMVA emits a lone 301 when "Battle Processing" has no win/escape/lose
    // handling. It must still become a Battle node, not a generic command.
    const bare = [node(301, 0, [0, 5, false, false], []), leaf(0, 0, [])];
    const match = battleCoalescer.matchStructural(bare, 0);
    expect(match?.nodeType).toBe(RMVA_BATTLE_NODE_TYPE);
    expect(match?.consumed).toBe(1); // only the 301 header
    expect(match?.params.hasWin).toBe(false);
    expect(match?.params.hasEscape).toBe(false);
    expect(match?.params.hasLose).toBe(false);
    expect(match?.params.hasEnd).toBe(false);
    expect(match?.branches).toEqual([]);
  });

  it('rebuilds a bare 301 WITHOUT a phantom 604 (byte-identity)', () => {
    const bareHeader = node(301, 0, [0, 5, false, false], []);
    const match = battleCoalescer.matchStructural([bareHeader, leaf(0, 0, [])], 0);
    const rebuilt = battleCoalescer.expandStructural(match?.params ?? {}, branchMap([]));
    expect(rebuilt).toHaveLength(1);
    expect(rebuilt[0].command).toBe(bareHeader.command); // exact 301 ref, no 604 appended
  });

  it('still returns null for a 301 that HAS result rows but is MISSING the 604', () => {
    const malformed = [node(301, 0, [0, 1, false, false], []), node(601, 0, [], []), leaf(0, 0, [])];
    expect(battleCoalescer.matchStructural(malformed, 0)).toBeNull();
  });
});
