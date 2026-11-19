import { createDatabaseDomainTools, registerTemplateToolProvider } from '@core/agent/templateTools';
import { createRmvaEventTools } from './agentEvents';

export function registerRmvaAgentTools(): void {
  registerTemplateToolProvider('rmva-support', (projectPath) => [...createDatabaseDomainTools('rmva-support.database', projectPath, {
    actors: {
      name: { type: 'string', required: true }, nickname: { type: 'string' }, note: { type: 'string' },
      initialLevel: { type: 'number', min: 1, max: 99 }, maxLevel: { type: 'number', min: 1, max: 99 }
    },
    skills: {
      name: { type: 'string', required: true }, description: { type: 'string' }, note: { type: 'string' },
      mpCost: { type: 'number', min: 0 }, tpCost: { type: 'number', min: 0 }
    },
    items: { name: { type: 'string', required: true }, description: { type: 'string' }, note: { type: 'string' }, price: { type: 'number', min: 0 } }
  }), ...createRmvaEventTools(projectPath)]);
}
