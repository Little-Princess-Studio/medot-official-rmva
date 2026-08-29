/**
 * Test helper for the template-process RPC.
 *
 * rvdata2 commands are no longer hosted by the editor: the frontend calls
 * `template_invoke`, which the editor forwards to the RMVA template process.
 * Specs still want to assert on the underlying method (`parse_rvdata2`, ...),
 * so this unwraps the envelope and leaves every existing mock arm untouched.
 */
export interface UnwrappedInvoke {
  command: string;
  args: Record<string, unknown>;
}

export function unwrapInvoke(command: string, args: Record<string, unknown>): UnwrappedInvoke {
  if (command !== 'template_invoke') {
    return { command, args };
  }
  return {
    command: String(args['method']),
    args: (args['params'] as Record<string, unknown> | undefined) ?? {}
  };
}
