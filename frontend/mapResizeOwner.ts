import { contentRevision } from '@core/agent/editOperations';
import { registerTemplateMapResize } from '@core/plugins/core/templateMapCommands';
import { getProjectEventService } from '@core/services/EventFileService';
import { projectMapHistory } from '@core/services/mapHistoryOwner';
import { useProjectStore, type GameProject } from '@core/store/useProjectStore';
import { createRmvaNativeMapOwner } from './agentNativeMapCommands';

export function registerRmvaMapResizeOwner(): void {
  registerTemplateMapResize('rmva-support', async request => {
    const store = useProjectStore();
    const project = store.project;
    const map = project.maps[request.id];
    if (!map || await contentRevision(map) !== request.expectedRevision) throw new Error('Map revision changed');
    const service = getProjectEventService(project.projectPath, project.templateId);
    const history = projectMapHistory();
    const owner = createRmvaNativeMapOwner(project.projectPath, {
      prepareDocuments: changes => service.prepareDraftMutation(changes),
      recordHistory: entry => history.recordTransaction(entry),
      canRecordHistory: () => !history.readHeads().busy
    });
    const snapshot = await owner.read();
    if (await contentRevision(map) !== request.expectedRevision) throw new Error('Map revision changed');
    const change = await owner.prepare(snapshot.revision, [{ op: 'map.resize', mapId: request.id, width: request.width, height: request.height }]);
    const before: GameProject['maps'][string] = JSON.parse(JSON.stringify(map));
    const after = change.after.fields.maps;
    if (!after || typeof after !== 'object' || !(request.id in after)) throw new Error('Missing resized native map');
    const resized: GameProject['maps'][string] = JSON.parse(JSON.stringify(Object.entries(after).find(([id]) => id === request.id)?.[1]));
    return { before, after: resized, async apply() { await change.apply(); } };
  });
}
