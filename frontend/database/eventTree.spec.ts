import { describe, expect, it } from 'vitest';
import { parseCommandTree, flattenCommandTree } from './eventTree';
import type { RmvaEventCommand } from '../eventCommands';

function cmd(code: number, indent: number, parameters: unknown[] = []): RmvaEventCommand {
  return { code, indent, parameters };
}

/** Codes mapped to the bare structure under test (mirrors real RGSS pages). */
function ifElseEndList(): RmvaEventCommand[] {
  return [
    cmd(111, 0, [0, 1, 0]), // Conditional Branch
    cmd(101, 1, ['then text']), // body of then
    cmd(411, 0, []), // Else
    cmd(101, 1, ['else text']), // body of else
    cmd(412, 0, []), // Branch End
    cmd(0, 0, []) // trailing terminator row RGSS appends
  ];
}

function choicesList(): RmvaEventCommand[] {
  return [
    cmd(102, 0, [['Yes', 'No'], 1]), // Show Choices
    cmd(402, 0, [0, 'Yes']), // When [Yes] — sibling of 102
    cmd(101, 1, ['picked yes']),
    cmd(402, 0, [1, 'No']), // When [No] — sibling of 102
    cmd(101, 1, ['picked no']),
    cmd(404, 0, []), // Branch End — sibling of 102
    cmd(0, 0, [])
  ];
}

describe('eventTree LAYER A — parse/flatten', () => {
  it('returns an empty tree for an empty list', () => {
    expect(parseCommandTree([])).toEqual([]);
    expect(flattenCommandTree([])).toEqual([]);
  });

  it('keeps a flat (all indent 0) list as flat top-level siblings', () => {
    const list = [cmd(101, 0, ['a']), cmd(401, 0, ['b']), cmd(0, 0, [])];
    const tree = parseCommandTree(list);
    expect(tree).toHaveLength(3);
    expect(tree.every((node) => node.children.length === 0)).toBe(true);
  });

  it('brackets If/Else/End: bodies nest under their indent, 411/412 are siblings of 111', () => {
    const tree = parseCommandTree(ifElseEndList());

    // Top-level siblings: 111, 411, 412, 0  (the terminators sit at the opener indent)
    expect(tree.map((n) => n.command.code)).toEqual([111, 411, 412, 0]);

    // 111 owns the "then" body, 411 owns the "else" body.
    expect(tree[0].children.map((n) => n.command.code)).toEqual([101]);
    expect(tree[0].children[0].command.parameters).toEqual(['then text']);
    expect(tree[1].children.map((n) => n.command.code)).toEqual([101]);
    expect(tree[1].children[0].command.parameters).toEqual(['else text']);
    expect(tree[2].children).toEqual([]);
  });

  it('brackets Choices: 102 and its 402/404 rows are siblings; each When owns its body', () => {
    const tree = parseCommandTree(choicesList());
    // 102, 402, 402, 404, 0 are all top-level siblings (indent 0).
    expect(tree.map((n) => n.command.code)).toEqual([102, 402, 402, 404, 0]);
    // The 102 header has no body; each 402 owns its indent-1 body.
    expect(tree[0].children).toEqual([]);
    expect(tree[1].children.map((n) => n.command.code)).toEqual([101]);
    expect(tree[2].children.map((n) => n.command.code)).toEqual([101]);
    expect(tree[3].children).toEqual([]);
  });

  it('handles deeply nested blocks (If within a When within Choices)', () => {
    const list = [
      cmd(102, 0, [['A'], 1]),
      cmd(402, 0, [0, 'A']),
      cmd(111, 1, [0, 5, 0]),
      cmd(101, 2, ['deep']),
      cmd(412, 1, []),
      cmd(404, 0, []),
      cmd(0, 0, [])
    ];
    const tree = parseCommandTree(list);
    // 102, 402, 404, 0 are siblings; the 402 owns the If block as its body.
    expect(tree.map((n) => n.command.code)).toEqual([102, 402, 404, 0]);
    const when = tree[1];
    expect(when.command.code).toBe(402);
    expect(when.children.map((n) => n.command.code)).toEqual([111, 412]);
    expect(when.children[0].children.map((n) => n.command.code)).toEqual([101]);
  });

  // ---- Property: flatten ∘ parse === identity (byte-identity foundation) ----

  it('round-trips ifElse/choices/nested fixtures exactly (flatten(parse(x)) === x)', () => {
    for (const list of [ifElseEndList(), choicesList()]) {
      expect(flattenCommandTree(parseCommandTree(list))).toEqual(list);
    }
  });

  it('preserves command object references (no clone/mutation of commands)', () => {
    const list = ifElseEndList();
    const out = flattenCommandTree(parseCommandTree(list));
    out.forEach((command, i) => expect(command).toBe(list[i]));
  });

  it('round-trips well-formed random indent sequences (indent steps by at most +1)', () => {
    let seed = 0x12345678;
    const rand = (): number => {
      // xorshift32 — deterministic, no external dep
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return ((seed >>> 0) % 1000) / 1000;
    };

    for (let trial = 0; trial < 200; trial += 1) {
      const len = 1 + Math.floor(rand() * 40);
      const list: RmvaEventCommand[] = [];
      let indent = 0;
      for (let i = 0; i < len; i += 1) {
        list.push(cmd(100 + Math.floor(rand() * 50), indent, [rand()]));
        // Move indent: down sometimes, up by 1 sometimes, else stay.
        const r = rand();
        if (r < 0.3 && indent > 0) indent -= 1 + Math.floor(rand() * indent);
        else if (r < 0.6) indent += 1;
      }
      expect(flattenCommandTree(parseCommandTree(list))).toEqual(list);
    }
  });

  it('round-trips arbitrary (even malformed, jumpy) indent sequences', () => {
    let seed = 0xC0FFEE;
    const rand = (): number => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return ((seed >>> 0) % 1000) / 1000;
    };
    for (let trial = 0; trial < 200; trial += 1) {
      const len = 1 + Math.floor(rand() * 30);
      const list: RmvaEventCommand[] = [];
      for (let i = 0; i < len; i += 1) {
        list.push(cmd(100 + Math.floor(rand() * 50), Math.floor(rand() * 5), [rand()]));
      }
      expect(flattenCommandTree(parseCommandTree(list))).toEqual(list);
    }
  });

  it('does not lose opaque/__rmvaGraph metadata carried on commands', () => {
    const list: RmvaEventCommand[] = [
      { code: 999, indent: 0, parameters: ['x'], opaque: '["x"]', __rmvaGraph: { __class: 'RPG::EventCommand' } },
      cmd(0, 0, [])
    ];
    const out = flattenCommandTree(parseCommandTree(list));
    expect(out[0].opaque).toBe('["x"]');
    expect(out[0].__rmvaGraph).toEqual({ __class: 'RPG::EventCommand' });
  });
});
