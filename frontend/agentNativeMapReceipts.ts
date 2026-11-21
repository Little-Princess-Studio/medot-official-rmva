import { contentRevision, type OperationReceipt } from '@core/agent/editOperations';
import type { ProjectSaveContext } from '@core/plugins/core/projectHooks';
import type { GameProject } from '@core/store/useProjectStore';
import type { EventDefinition } from '@core/types/eventFile';
import { clone, isRecord, lookup, owns, RMVA_NATIVE_MAP_OPERATION, type AuthoringFields } from './agentNativeMapDraft';
import { nativePlayerStart, type PlayerStart } from './agentNativeMapStructure';

type MapReceiptSnapshot = { readonly project: GameProject; readonly events: ReadonlyMap<string, EventDefinition> };

/** Map and event fields come from the input to the same transaction that prepares the native graph. */
export function captureRmvaMapReceiptSnapshot(context: ProjectSaveContext): MapReceiptSnapshot {
  return { project: clone(context.project), events: new Map<string, EventDefinition>(context.eventEntries.flatMap(file => {
    if (!file.path.endsWith('.event.json') || typeof file.contents !== 'string') return [];
    const document: EventDefinition = JSON.parse(file.contents);
    return [[document.metadata.id, document]];
  })) };
}

/** Only the prepared native graph knows which System start tuple the save actually writes. */
export function acknowledgeRmvaMapReceipts(context: ProjectSaveContext, snapshot: MapReceiptSnapshot, system: Record<string, unknown>): void {
  const playerStart = nativePlayerStart(system);
  context.acknowledgeOperation?.(receipt => matchesRmvaNativeMapReceipt(receipt, snapshot, playerStart));
}

async function matchesRmvaNativeMapReceipt(receipt: OperationReceipt, snapshot: MapReceiptSnapshot, playerStart: PlayerStart | null): Promise<boolean> {
  if (receipt.objectRef.kind !== RMVA_NATIVE_MAP_OPERATION) return false;
  const fields = receipt.after.fields;
  if (!isRecord(fields.maps) || !isRecord(fields.documents)) return false;
  const actual: AuthoringFields = {
    maps: Object.fromEntries(Object.keys(fields.maps).map(key => [key, lookup(snapshot.project.maps, key) ?? null])),
    documents: Object.fromEntries(Object.keys(fields.documents).map(id => [id, snapshot.events.get(id) ?? null])),
    ...(owns(fields, 'playerStart') ? { playerStart } : {})
  };
  return await contentRevision(actual) === await contentRevision(fields);
}
