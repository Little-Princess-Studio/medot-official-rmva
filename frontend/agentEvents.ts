import { createEventDomainTools } from '@core/agent/templateTools';
import { registerProjectTextDiscovery, registerProjectSwitchDiscovery } from '@core/agent/projectDiscovery';
import type { ToolDefinition } from '@core/agent/ToolRegistry';
import type { EventDefinition } from '@core/types/eventFile';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import { pageGraph } from './database/eventPage';
import { flowToCommandList } from './database/eventConvert';

export function createRmvaEventTools(projectPath: string): ToolDefinition[] {
  const switchNames = (): unknown[] | undefined => {
    const names = useDatabaseStore().database.system?.['1']?.switches;
    return Array.isArray(names) ? names : undefined;
  };
  registerProjectSwitchDiscovery('rmva', () => switchNames()?.map((name, index) => ({ id: String(index + 1), name: String(name ?? '') })));
  const switchExists = (id: number): boolean => {
    const names = switchNames();
    return names ? id > 0 && id <= names.length : useDatabaseStore().getRow('switches', String(id)) !== undefined;
  };
  registerProjectTextDiscovery('rmva', (node) => node.type === 'rmva.text' && typeof node.data?.params.text === 'string'
    ? node.data.params.text : undefined);
  const updateText = (document: EventDefinition, args: Record<string, unknown>): EventDefinition => {
    const node = document.logic.nodes.find((entry) => entry.id === args.textNodeId);
    if (!node?.data || node.type !== 'rmva.text' || typeof args.text !== 'string') throw new Error('Existing RMVA text node is required');
    const run = node.data.params.__rmvaRun;
    if (!Array.isArray(run) || node.data.params.__rmvaDirty === true) throw new Error('Pristine retained text command run is required');
    const lines = args.text.split('\n');
    const commands = run.filter((command: unknown): command is Record<string, unknown> => !!command && typeof command === 'object' && 'code' in command && command.code === 401);
    if (commands.length !== lines.length) throw new Error('Preserving native text metadata requires the existing line count');
    commands.forEach((command, index) => {
      if (!Array.isArray(command.parameters)) throw new Error('Invalid retained text parameters');
      command.parameters = [lines[index], ...command.parameters.slice(1)];
    });
    node.data.params = { ...node.data.params, text: args.text };
    return document;
  };
  const updateSwitch = (document: EventDefinition, args: Record<string, unknown>): EventDefinition => {
    if (!Number.isInteger(args.switch1Id) || typeof args.switch1Id !== 'number' || args.switch1Id < 1 || typeof args.switch1Enabled !== 'boolean') throw new Error('Expected switch1 id and enabled flag');
    const page = pageGraph(document.templateData?.page);
    const condition = pageGraph(page?.ivars?.['@condition'], page);
    if (!page || !condition) throw new Error('Retained native page condition is unavailable; open and save this page first');
    if (args.switch1Enabled && !switchExists(args.switch1Id)) throw new Error('Switch reference does not exist');
    condition.ivars = { ...condition.ivars, '@switch1_id': args.switch1Id, '@switch1_valid': args.switch1Enabled };
    page.ivars = { ...page.ivars, '@condition': condition };
    document.templateData = { ...document.templateData, page };
    return document;
  };
  const validate = (document: EventDefinition): string[] => {
    const errors: string[] = [];
    try { flowToCommandList(document.logic); } catch (error) { errors.push(error instanceof Error ? error.message : String(error)); }
    const page = pageGraph(document.templateData?.page);
    const condition = pageGraph(page?.ivars?.['@condition'], page);
    if (condition?.ivars?.['@switch1_valid'] && !switchExists(Number(condition.ivars['@switch1_id']))) errors.push('Switch1 references missing switch');
    return errors;
  };
  const resolveDocument = (mapId: string, eventId: string, pageIndex: number): string => {
    const event = useProjectStore().project.maps[mapId]?.events?.[eventId];
    const summary = event?.pages?.[pageIndex];
    if (!summary) throw new Error('NPC event page reference does not exist');
    return summary.documentId;
  };
  const textFields = { textNodeId: { type: 'string' }, text: { type: 'string' } };
  const switchFields = { switch1Id: { type: 'integer', minimum: 1 }, switch1Enabled: { type: 'boolean' } };
  const events = createEventDomainTools('rmva-support.events', projectPath, 'edit', { ...textFields, ...switchFields }, (document, args) => {
    if (args.text !== undefined) updateText(document, args);
    if (args.switch1Id !== undefined || args.switch1Enabled !== undefined) updateSwitch(document, args);
    if (args.text === undefined && args.switch1Id === undefined) throw new Error('No supported page changes');
    return document;
  }, validate, resolveDocument);
  const scopedEdit = (namespace: string, fields: Record<string, unknown>, mutate: typeof updateText, description: string): ToolDefinition[] =>
    createEventDomainTools(namespace, projectPath, 'edit', fields, mutate, validate, resolveDocument)
      .filter(tool => tool.effect === 'edit').map(tool => ({ ...tool, description, async invoke(args, context) {
        const accepted = ['mapId', 'eventId', 'pageIndex', 'expectedRevision', 'operationId', ...Object.keys(fields)];
        if (Object.keys(args).some(key => !accepted.includes(key))) throw new Error('Unexpected fields for this RMVA edit');
        return tool.invoke(args, context);
      } }));
  return [...events,
    ...scopedEdit('rmva-support.dialogue', textFields, updateText, 'Replace text on an existing VX Ace dialogue node without changing its line count, conditions or branches. Read rmva-support.events.read first.'),
    ...scopedEdit('rmva-support.eventCondition', switchFields, updateSwitch, 'Change only the existing VX Ace page Switch 1 appearance condition. Read rmva-support.events.read first.')];
}
