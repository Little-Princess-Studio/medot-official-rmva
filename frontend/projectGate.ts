// Project gate for the RMVA import/export surface.
//
// The "Import RMVA Project" / "Export to RMVA Project" menu actions must only
// be reachable for projects scaffolded from the RMVA template (T1). The marker
// is `GameProject.templateId === 'rmva'`, written by `scaffoldRmva` (T3/T9) and
// persisted in `editor_project.json`, so it survives close/reopen.

import type { GameProject } from '@core/store/useProjectStore';

/** Canonical template id for RPG Maker VX Ace projects. */
export const RMVA_TEMPLATE_ID = 'rmva';

/**
 * True when `project` is an active RMVA-template project, i.e. it carries the
 * `templateId === 'rmva'` marker. Returns `false` for `null`/`undefined` and
 * for every non-RMVA (standard/legacy) project, which keeps the RMVA
 * import/export menu actions hidden everywhere else.
 */
export function isRmvaProject(project: GameProject | null | undefined): boolean {
  return project?.templateId === RMVA_TEMPLATE_ID;
}
