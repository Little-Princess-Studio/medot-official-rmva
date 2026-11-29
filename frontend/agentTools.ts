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
import { createRmvaTilesetTools } from './agentTilesetTools';
import { createRmvaVerificationTools } from './agentVerificationTools';
import { registerRmvaVerificationRunners } from './verificationRunners';
import { RmvaDatabaseCommandError } from './database/eventDatabaseDrafts';
import { registerRmvaDatabaseCommandSeed } from './database/eventDatabaseSeed';
import { RMVA_TABLE_IDS } from './mapper';

export function registerRmvaAgentTools(): void {
  registerRmvaDatabaseCommandSeed();
  registerRmvaVerificationRunners();
  registerTemplateToolProvider('rmva-support', (projectPath) => [...createDatabaseDomainTools('rmva-support.database', projectPath, {
    actors: {
      name: { type: 'string', required: true }, nickname: { type: 'string' }, note: { type: 'string' },
      initialLevel: { type: 'number', min: 1, max: 99 }, maxLevel: { type: 'number', min: 1, max: 99 },
      characterName: { type: 'string' }, characterIndex: { type: 'number', min: 0, max: 7 },
      faceName: { type: 'string' }, faceIndex: { type: 'number', min: 0, max: 7 }
    },
    skills: {
      name: { type: 'string', required: true }, description: { type: 'string' }, note: { type: 'string' },
      mpCost: { type: 'number', min: 0 }, tpCost: { type: 'number', min: 0 }
    },
    items: { name: { type: 'string', required: true }, description: { type: 'string' }, note: { type: 'string' }, price: { type: 'number', min: 0 } }
  }, RMVA_TABLE_IDS), ...createRmvaEventTools(projectPath), ...createRmvaEventGraphTools(projectPath).map<ToolDefinition>(tool => ({ ...tool,
    async invoke(args, context) {
      if (typeof args.documentId === 'string' && /^common-[1-9][0-9]*$/.test(args.documentId)) {
        throw new RmvaDatabaseCommandError('Common events are owned by rmva-support.database.commands; use the database row ID and common page key');
      }
      return tool.invoke(args, context);
    }
  })), ...createRmvaEventPageTools(projectPath), ...createRmvaMapTools(projectPath), ...createRmvaTilesetTools(projectPath), ...createRmvaExportTools(projectPath), ...createRmvaDatabaseCommandTools(projectPath), ...createRmvaVerificationTools(projectPath)]);
  registerTemplateSkills('rmva-support', version, [{
    id: 'project-analysis',
    name: 'RMVA project analysis',
    description: 'Read-only analysis of the open VX Ace project: count maps and event pages, inspect dialogue and references, and cross-check database rows, Ruby scripts, and assets.',
    instructions: () => import('./skills/project-analysis/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'native-event-pages',
    name: 'RMVA event pages and database rows',
    description: 'Read and validate VX Ace event pages, apply native event graph batches, edit Switch 1 conditions, and patch supported database rows.',
    instructions: () => import('./skills/native-event-pages/SKILL.md?raw').then(module => module.default),
    references: {
      'references/native-preservation.md': () => import('./skills/native-event-pages/references/native-preservation.md?raw').then(module => module.default)
    }
  }, {
    id: 'role-planner', name: 'RMVA 策划', description: '只读核对现状，制定玩法和验收场景。',
    instructions: () => import('./skills/role-planner/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'role-writer', name: 'RMVA 文案／剧本', description: '修改现有对白并区分已写入内容和文案提议。',
    instructions: () => import('./skills/role-writer/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'role-programmer', name: 'RMVA 程序', description: '按修订修改受支持的事件条件和数据库字段。',
    instructions: () => import('./skills/role-programmer/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'role-artist', name: 'RMVA 美术', description: '按模板规格制作画布候选，并在需要时等待人工审阅。',
    instructions: () => import('./skills/role-artist/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'role-qa', name: 'RMVA QA', description: '独立读回工程证据并提交复核结论。',
    instructions: () => import('./skills/role-qa/SKILL.md?raw').then(module => module.default)
  }]);
}
