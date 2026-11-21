import { registerTemplateSkills } from '@core/agent/templateSkills';
import type { ToolDefinition } from '@core/agent/ToolRegistry';
import { createDatabaseDomainTools, registerTemplateToolProvider } from '@core/agent/templateTools';
import { version } from '../package.json';
import { createRmvaEventTools } from './agentEvents';
import { createRmvaMapTools } from './agentMapTools';
import { createRmvaExportTools } from './agentExportTools';
import { createRmvaEventGraphTools } from './agentEventGraphTools';
import { createRmvaEventPageTools } from './agentEventPageTools';
import { createRmvaDatabaseCommandTools } from './agentDatabaseCommandTools';
import { RmvaDatabaseCommandError } from './database/eventDatabaseDrafts';
import { registerRmvaDatabaseCommandSeed } from './database/eventDatabaseSeed';

export function registerRmvaAgentTools(): void {
  registerRmvaDatabaseCommandSeed();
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
  }), ...createRmvaEventTools(projectPath), ...createRmvaEventGraphTools(projectPath).map<ToolDefinition>(tool => ({ ...tool,
    async invoke(args, context) {
      if (typeof args.documentId === 'string' && /^common-[1-9][0-9]*$/.test(args.documentId)) {
        throw new RmvaDatabaseCommandError('Common events are owned by rmva-support.database.commands; use the database row ID and common page key');
      }
      return tool.invoke(args, context);
    }
  })), ...createRmvaEventPageTools(projectPath), ...createRmvaMapTools(projectPath), ...createRmvaExportTools(projectPath), ...createRmvaDatabaseCommandTools(projectPath)]);
  registerTemplateSkills('rmva-support', version, [{
    id: 'native-event-pages',
    name: 'RMVA event pages and database rows',
    description: 'Read and validate VX Ace event pages, apply native event graph batches, edit Switch 1 conditions, and patch supported database rows.',
    instructions: () => import('./skills/native-event-pages/SKILL.md?raw').then(module => module.default),
    references: {
      'references/native-preservation.md': () => import('./skills/native-event-pages/references/native-preservation.md?raw').then(module => module.default)
    }
  }]);
}
