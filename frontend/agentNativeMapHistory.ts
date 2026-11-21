import { eventIdMappingForMap } from './eventIdentity';
import { importRmvaMapGraph } from './importer';
import { importMapInfosGraph } from './mapInfos';
import { independentGraph, type RmvaProjectState } from './projectWorkflow';
import { nativeFile, owns, RMVA_MAP_INFO_ORIGIN_KEY, type AuthoringFields, type RmvaAuthoringEvent } from './agentNativeMapDraft';

/** Restore native origin only on undo. Keep audited before/after fields exact. */
export function undoWithDeletedOrigins(state: RmvaProjectState, ids: Record<string, number>, before: AuthoringFields, after: AuthoringFields): AuthoringFields {
  const maps = { ...before.maps };
  const mapInfos = state.graphs['MapInfos.rvdata2'];
  for (const [key, previous] of Object.entries(before.maps)) {
    if (!previous) continue;
    const next = after.maps[key];
    if (!next) {
      // The workflow retains deleted Map*.rvdata2 baselines, including their events.
      // Only the row in MapInfos.rvdata2 needs to be carried by a map deletion undo.
      const info = importMapInfosGraph(mapInfos).entries[String(ids[key])];
      if (info) maps[key] = { ...previous, formatData: { ...previous.formatData,
        [RMVA_MAP_INFO_ORIGIN_KEY]: { ...info, _rmvaOpaque: independentGraph(info._rmvaOpaque, mapInfos) } } };
      continue;
    }
    const deleted = Object.keys(previous.events).filter(eventId => !owns(next.events, eventId));
    if (!deleted.length) continue;
    const file = nativeFile(ids[key]);
    const source = state.graphs[file];
    if (!source) continue;
    const imported = importRmvaMapGraph(file, source).imported;
    const eventIds = eventIdMappingForMap(state, key, previous.formatData?.rmvaMapId);
    const events: Record<string, RmvaAuthoringEvent> = { ...previous.events };
    for (const eventId of deleted) {
      const origin = imported.events.find(event => Number(event.eventId) === eventIds[eventId]);
      if (origin) events[eventId] = { ...events[eventId], rmvaEventOrigin: {
        graph: independentGraph(origin._rmvaEvent, source), triggerType: origin.triggerType
      } };
    }
    maps[key] = { ...previous, events };
  }
  return { ...before, maps };
}
