import { registerTemplateSkills } from '@core/agent/templateSkills';
import { createDatabaseDomainTools, registerTemplateToolProvider } from '@core/agent/templateTools';
import { version } from '../package.json';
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
  registerTemplateSkills('rmva-support', version, [{
    id: 'native-event-pages',
    name: 'RMVA event pages and database rows',
    description: 'Read and validate VX Ace event pages, edit retained text or Switch 1 conditions, and patch supported database rows.',
    instructions: () => import('./skills/native-event-pages/SKILL.md?raw').then(module => module.default),
    references: {
      'references/native-preservation.md': () => import('./skills/native-event-pages/references/native-preservation.md?raw').then(module => module.default)
    }
  }]);
}
