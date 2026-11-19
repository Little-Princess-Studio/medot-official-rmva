/**
 * Runtime factory for the RMVA canvas workflow entries.
 *
 * The manifest only names this export; the editor resolves it and passes the
 * contribution's registered kind. Insertion itself stays in the core canvas
 * runtime, so graphs created before this registration existed keep loading and
 * running exactly as before.
 */

import type { TemplateCanvasWorkflowFactory } from '@core/plugins/types';

type WalkingWorkflowKind = 'subgraph' | 'preset';

function isWalkingWorkflowKind(kind: string): kind is WalkingWorkflowKind {
  return kind === 'subgraph' || kind === 'preset';
}

export const insertWalkingWorkflow: TemplateCanvasWorkflowFactory = ({ kind, placement, position, scope }) => {
  if (!isWalkingWorkflowKind(kind)) return { status: 'refused' };
  if (scope === undefined) return { status: 'refused', reason: 'missing_graph' };
  return scope.insertUnconnectedWalking(placement === undefined ? kind : placement === 'subgraph' ? 'subgraph' : 'preset', position);
};
