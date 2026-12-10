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
    id: 'rmva-overview',
    name: 'RMVA template architecture & playbook',
    description: 'Authoritative RMVA project layout (data/ JSON vs RMProject/Data/*.rvdata2 vs RGSS/GameScripts vs RGSS/main.rb), save vs export rules, dual runtime targets (both clamp Graphics.resize_screen to 640x480; widescreen requires project.godot on rmva-godot), window matching rules, and role-scoped tool map.',
    instructions: () => import('./skills/rmva-overview/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'project-analysis',
    name: 'RMVA project analysis',
    description: 'Read-only analysis of the open VX Ace project: count maps and event pages, inspect dialogue and references, and cross-check database rows, Ruby scripts, and assets.',
    instructions: () => import('./skills/project-analysis/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'native-event-pages',
    name: 'RMVA event pages, graphs, and database rows',
    description: 'Edit VX Ace map authoring/events/graphs, Show Text dialogue, Switch 1 conditions, event graphics, common/troop commands, and supported database rows with exact revisions.',
    instructions: () => import('./skills/native-event-pages/SKILL.md?raw').then(module => module.default),
    references: {
      'references/native-preservation.md': () => import('./skills/native-event-pages/references/native-preservation.md?raw').then(module => module.default)
    }
  }, {
    id: 'role-planner',
    name: 'RMVA Planner',
    description: 'Read-only audit of maps, events, database, scripts, and assets to produce unambiguous gameplay specs and verifiable acceptance scenarios.',
    instructions: () => import('./skills/role-planner/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'role-writer',
    name: 'RMVA Writer',
    description: 'Edit existing Show Text dialogue in place via rmva-support.dialogue.edit while preserving line counts, control codes, and native command runs.',
    instructions: () => import('./skills/role-writer/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'role-programmer',
    name: 'RMVA Programmer',
    description: 'Author map properties/playerStart/events/graphs/NPC graphics/database, unpack & repack Scripts.rvdata2, save to RMProject/Data via core.project.save, and run dual-target launch checks.',
    instructions: () => import('./skills/role-programmer/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'role-artist',
    name: 'RMVA Artist',
    description: 'Generate style-anchored scene & character assets via RMVA workflows (rmva-scene-interior/outdoor, rmva-walking-fast), land tileset sheets + .tileset.json sidecars, bind slots, and stamp maps.',
    instructions: () => import('./skills/role-artist/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'artist-self-check-after-generation',
    name: 'Artist Self-Check After Generation',
    description: 'Mandatory post-generation self-check checklist for rmva-support.artist: inspect new canvas.run variants with core.image.inspect and core.image.composeDiagnostic and report objective 5-point pixel observations before handing off to PM.',
    instructions: () => import('./skills/artist-self-check-after-generation/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'role-qa',
    name: 'RMVA QA',
    description: 'Independently verify playability and event simulation, select rmva-native vs rmva-godot, launch read-only with skipSave:true, and run interactive keyPress/click/screenshot verification.',
    instructions: () => import('./skills/role-qa/SKILL.md?raw').then(module => module.default)
  }]);
}
