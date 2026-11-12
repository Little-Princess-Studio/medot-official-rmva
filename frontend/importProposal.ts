import type { IntegrityReport } from '@core/database/integrity';
import type { PatchOperation } from '@core/store/useDatabaseStore';

export interface RmvaImportProposal {
  readonly tableId: string;
  readonly intent: string;
  readonly proposedRows: Record<string, unknown>[];
  readonly patch: PatchOperation[];
  readonly integrityReport: IntegrityReport;
}
