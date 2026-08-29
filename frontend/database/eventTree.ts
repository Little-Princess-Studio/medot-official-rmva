/**
 * LAYER A — RGSS command-list structure (de)serializer.
 *
 * RGSS event pages store control flow as a *flat* `RmvaEventCommand[]` where
 * nesting is encoded purely by each command's `indent`. Block openers (111 If,
 * 102 Choices, 112 Loop, 301 Battle, ...) are followed by a deeper-indented
 * body; their continuation/terminator rows (411 Else, 402 When, 412 End, 413
 * Repeat, 60x, 404, ...) sit at the SAME indent as the opener, and the body sits
 * at `indent + 1`.
 *
 * This layer is deliberately **code-agnostic**: it brackets the flat list into a
 * nested {@link CommandTree} using `indent` alone and never inspects or mutates a
 * command. That makes the round-trip exact by construction:
 *
 *     flattenCommandTree(parseCommandTree(list)) deep-equals list
 *
 * which is the foundation of the byte-identical export guarantee (Wave 0). All
 * semantic interpretation of specific codes lives in LAYER B (eventGraph.ts).
 */

import type { RmvaEventCommand } from '../eventCommands';

/** One node in the command tree: a single command plus its deeper-indented body. */
export interface CommandTreeNode {
  command: RmvaEventCommand;
  children: CommandTreeNode[];
}

/** A forest of sibling commands at a given indent level. */
export type CommandTree = CommandTreeNode[];

/**
 * Bracket a flat command list into a nested tree by `indent`.
 *
 * A command becomes a child of the most recent shallower command. A command that
 * is immediately followed by a deeper-indented command owns that deeper run as
 * its `children`. Continuation/terminator rows (411/402/412/...) naturally land
 * as siblings of their opener because RGSS emits them at the opener's indent.
 */
export function parseCommandTree(list: readonly RmvaEventCommand[]): CommandTree {
  let index = 0;

  function parseBlock(parentIndent: number): CommandTreeNode[] {
    const nodes: CommandTreeNode[] = [];

    while (index < list.length) {
      const command = list[index];
      if (command.indent <= parentIndent) break;

      index += 1;
      const node: CommandTreeNode = { command, children: [] };

      const next = list[index];
      if (next !== undefined && next.indent > command.indent) {
        node.children = parseBlock(command.indent);
      }

      nodes.push(node);
    }

    return nodes;
  }

  // Top-level commands have indent >= 0, so a sentinel of -1 admits them all.
  return parseBlock(-1);
}

/**
 * Flatten a command tree back to a depth-first, in-order command list — the
 * exact inverse of {@link parseCommandTree}. Commands are emitted by reference,
 * untouched, so no `indent`/`parameters`/origin bytes can drift.
 */
export function flattenCommandTree(tree: CommandTree): RmvaEventCommand[] {
  const out: RmvaEventCommand[] = [];

  function walk(nodes: readonly CommandTreeNode[]): void {
    for (const node of nodes) {
      out.push(node.command);
      walk(node.children);
    }
  }

  walk(tree);
  return out;
}
