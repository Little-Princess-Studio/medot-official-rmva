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
import { createRmvaWalkSheetTools } from './agentWalkSheetTools';
import { registerRmvaVerificationRunners } from './verificationRunners';
import { RmvaDatabaseCommandError } from './database/eventDatabaseDrafts';
import { registerRmvaDatabaseCommandSeed } from './database/eventDatabaseSeed';
import { seedRmvaDatabaseRow } from './database/databaseRowSeed';
import { RMVA_TABLE_IDS } from './mapper';

export function registerRmvaAgentTools(): void {
  registerRmvaDatabaseCommandSeed();
  registerRmvaVerificationRunners();
  registerTemplateToolProvider('rmva-support', (projectPath) => [...createDatabaseDomainTools('rmva-support.database', projectPath, {
    actors: {
      name: { type: 'string', required: true }, nickname: { type: 'string' }, note: { type: 'string' },
      classId: { type: 'string', reference: 'classes' },
      initialLevel: { type: 'number', min: 1, max: 99 }, maxLevel: { type: 'number', min: 1, max: 99 },
      characterName: { type: 'string' }, characterIndex: { type: 'number', min: 0, max: 7 },
      faceName: { type: 'string' }, faceIndex: { type: 'number', min: 0, max: 7 }
    },
    classes: {
      name: { type: 'string', required: true }, note: { type: 'string' }
    },
    skills: {
      name: { type: 'string', required: true }, description: { type: 'string' }, note: { type: 'string' },
      stypeId: { type: 'number', min: 0 }, mpCost: { type: 'number', min: 0 }, tpCost: { type: 'number', min: 0 },
      scope: { type: 'number', min: 0, max: 11 }, occasion: { type: 'number', min: 0, max: 3 },
      speed: { type: 'number' }, successRate: { type: 'number', min: 0, max: 100 },
      repeats: { type: 'number', min: 1, max: 9 }, tpGain: { type: 'number', min: 0 },
      hitType: { type: 'number', min: 0, max: 2 }, iconIndex: { type: 'number', min: 0 },
      message1: { type: 'string' }, message2: { type: 'string' }
    },
    items: {
      name: { type: 'string', required: true }, description: { type: 'string' }, note: { type: 'string' },
      itypeId: { type: 'number', min: 1, max: 2 }, price: { type: 'number', min: 0 }, consumable: { type: 'boolean' },
      scope: { type: 'number', min: 0, max: 11 }, occasion: { type: 'number', min: 0, max: 3 },
      speed: { type: 'number' }, successRate: { type: 'number', min: 0, max: 100 },
      repeats: { type: 'number', min: 1, max: 9 }, tpGain: { type: 'number', min: 0 },
      hitType: { type: 'number', min: 0, max: 2 }, iconIndex: { type: 'number', min: 0 }
    },
    weapons: {
      name: { type: 'string', required: true }, description: { type: 'string' }, note: { type: 'string' },
      wtypeId: { type: 'number', min: 0 }, price: { type: 'number', min: 0 },
      iconIndex: { type: 'number', min: 0 }, etypeId: { type: 'number', min: 0 }
    },
    armors: {
      name: { type: 'string', required: true }, description: { type: 'string' }, note: { type: 'string' },
      atypeId: { type: 'number', min: 0 }, price: { type: 'number', min: 0 },
      iconIndex: { type: 'number', min: 0 }, etypeId: { type: 'number', min: 0 }
    },
    enemies: {
      name: { type: 'string', required: true }, note: { type: 'string' },
      battlerName: { type: 'string' }, battlerHue: { type: 'number', min: 0, max: 360 },
      exp: { type: 'number', min: 0 }, gold: { type: 'number', min: 0 }
    },
    troops: {
      name: { type: 'string', required: true }, note: { type: 'string' }
    },
    states: {
      name: { type: 'string', required: true }, description: { type: 'string' }, note: { type: 'string' },
      restriction: { type: 'number', min: 0, max: 4 }, iconIndex: { type: 'number', min: 0 },
      priority: { type: 'number', min: 0, max: 100 },
      removeAtBattleEnd: { type: 'boolean' }, removeByRestriction: { type: 'boolean' },
      autoRemovalTiming: { type: 'number', min: 0, max: 2 }, minTurns: { type: 'number', min: 0 }, maxTurns: { type: 'number', min: 0 },
      removeByDamage: { type: 'boolean' }, chanceByDamage: { type: 'number', min: 0, max: 100 },
      removeByWalking: { type: 'boolean' }, stepsToRemove: { type: 'number', min: 0 },
      message1: { type: 'string' }, message2: { type: 'string' }, message3: { type: 'string' }, message4: { type: 'string' }
    },
    animations: {
      name: { type: 'string', required: true }, note: { type: 'string' },
      position: { type: 'number', min: 0, max: 3 },
      animation1Name: { type: 'string' }, animation1Hue: { type: 'number', min: 0, max: 360 },
      animation2Name: { type: 'string' }, animation2Hue: { type: 'number', min: 0, max: 360 },
      frameMax: { type: 'number', min: 1, max: 200 }
    },
    tilesets: {
      name: { type: 'string', required: true }, note: { type: 'string' }, mode: { type: 'number', min: 0, max: 2 }
    },
    common_events: {
      name: { type: 'string', required: true }, trigger: { type: 'number', min: 0, max: 2 }, switchId: { type: 'number', min: 1 }
    },
    system: {
      gameTitle: { type: 'string' }, currencyUnit: { type: 'string' }, title1Name: { type: 'string' }, title2Name: { type: 'string' }
    }
  }, RMVA_TABLE_IDS, {
    seedRow: (table, id) => seedRmvaDatabaseRow({ table, id }),
    singletonTables: ['system']
  }), ...createRmvaEventTools(projectPath), ...createRmvaEventGraphTools(projectPath).map<ToolDefinition>(tool => ({ ...tool,
    async invoke(args, context) {
      if (typeof args.documentId === 'string' && /^common-[1-9][0-9]*$/.test(args.documentId)) {
        throw new RmvaDatabaseCommandError('Common events are owned by rmva-support.database.commands; use the database row ID and common page key');
      }
      return tool.invoke(args, context);
    }
  })), ...createRmvaEventPageTools(projectPath), ...createRmvaMapTools(projectPath), ...createRmvaTilesetTools(projectPath), ...createRmvaExportTools(projectPath), ...createRmvaDatabaseCommandTools(projectPath), ...createRmvaVerificationTools(projectPath), ...createRmvaWalkSheetTools()]);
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
    instructions: () => import('./skills/role-planner/SKILL.md?raw').then(module => module.default),
    references: {
      'examples/audit-and-spec-template.md': () => import('./skills/role-planner/examples/audit-and-spec-template.md?raw').then(module => module.default)
    }
  }, {
    id: 'role-writer',
    name: 'RMVA Writer',
    description: 'Edit existing Show Text dialogue in place via rmva-support.dialogue.edit while preserving line counts, control codes, and native command runs.',
    instructions: () => import('./skills/role-writer/SKILL.md?raw').then(module => module.default),
    references: {
      'examples/dialogue-recipes.md': () => import('./skills/role-writer/examples/dialogue-recipes.md?raw').then(module => module.default)
    }
  }, {
    id: 'role-programmer',
    name: 'RMVA Programmer',
    description: 'Author map properties/playerStart/events/graphs/NPC graphics/database, unpack & repack Scripts.rvdata2, save to RMProject/Data via core.project.save, and run dual-target launch checks.',
    instructions: () => import('./skills/role-programmer/SKILL.md?raw').then(module => module.default),
    references: {
      'references/tool-contracts.md': () => import('./skills/role-programmer/references/tool-contracts.md?raw').then(module => module.default),
      'examples/codemode-recipes.md': () => import('./skills/role-programmer/examples/codemode-recipes.md?raw').then(module => module.default)
    }
  }, {
    id: 'role-artist',
    name: 'RMVA Artist',
    description: 'Generate style-anchored scene & character assets via RMVA workflows (rmva-scene-interior/outdoor, walking-preset H3 INT8 standard walking pipeline), land tileset sheets + .tileset.json sidecars, bind slots, and stamp maps.',
    instructions: () => import('./skills/role-artist/SKILL.md?raw').then(module => module.default),
    references: {
      'examples/h3-walking-pipeline.md': () => import('./skills/role-artist/examples/h3-walking-pipeline.md?raw').then(module => module.default),
      'examples/tileset-and-map.md': () => import('./skills/role-artist/examples/tileset-and-map.md?raw').then(module => module.default)
    }
  }, {
    id: 'artist-self-check-after-generation',
    name: 'Artist Self-Check After Generation',
    description: 'Mandatory post-generation self-check checklist for rmva-support.artist: inspect new canvas.run variants with core.image.inspect and core.image.composeDiagnostic and report objective 5-point pixel observations before handing off to PM.',
    instructions: () => import('./skills/artist-self-check-after-generation/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'canvas-single-run-landing',
    name: 'Canvas Single-Run Landing',
    description: 'Run the full generate → wire → transform → run → landOutput chain in one dispatch for non-persisted Canvas Sets, use node labels (not path/fileName) to land and rename, avoid unaddressable overwrite approvals, and verify landed bytes against disk.',
    instructions: () => import('./skills/canvas-single-run-landing/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'rmva-terrain-stamping-recipe',
    name: 'RMVA Terrain Stamping Recipe',
    description: 'Stamp walkable RMVA terrain deterministically: rebind the tileset sidecar, verify prefabs, read the correct revision from map.tiles.read, stamp atomically with a fresh operationId, and read back both tile IDs and player-start playability.',
    instructions: () => import('./skills/rmva-terrain-stamping-recipe/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'canvas-job-error-triage',
    name: 'Canvas Job Error Triage',
    description: 'Triage canvas.run jobs that end in error or blocked without an error field: distinguish waitingApproval/blocked/error, inspect node errors and required input edges, handle generation-vs-recipe updates, and know when to stop retrying.',
    instructions: () => import('./skills/canvas-job-error-triage/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'qa-acceptance-evidence-hygiene',
    name: 'QA Acceptance Evidence Hygiene',
    description: 'Write honest QA acceptanceChecks: distinguish fresh disk reads from quoted earlier receipts, disclose PM-approved rework deviations from ac text, establish existence by direct read-back, and use the review.result → board.submit order.',
    instructions: () => import('./skills/qa-acceptance-evidence-hygiene/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'capability-gap-blocker-card',
    name: 'Capability Gap Blocker Card',
    description: 'Handle genuine platform capability gaps: confirm via capability.dsearch before dispatch, stop immediately without workarounds when hit mid-task, collect raw schema/read evidence, report via board.reportBlocker, and give manual remediation steps.',
    instructions: () => import('./skills/capability-gap-blocker-card/SKILL.md?raw').then(module => module.default)
  }, {
    id: 'role-qa',
    name: 'RMVA QA',
    description: 'Independently verify playability and event simulation, select rmva-native vs rmva-godot, launch read-only with skipSave:true, and run interactive keyPress/click/screenshot verification.',
    instructions: () => import('./skills/role-qa/SKILL.md?raw').then(module => module.default),
    references: {
      'examples/e2e-verification.md': () => import('./skills/role-qa/examples/e2e-verification.md?raw').then(module => module.default)
    }
  }, {
    id: 'walk-sheet-node-v2',
    name: 'RMVA 4-Direction Walk Sheet Node & G0-G9 Gates',
    description: 'Authoritative RMVA 4-direction 192x256 walk-sheet pipeline (H3 INT8 standard walking-preset, box default sampling, no forced 12-color quantization, G0-G9 quantitative gates, 32-item lesson ledger L01-L32, and internalized rmva-support.walkSheet.* tools).',
    instructions: () => import('./skills/walk-sheet-node-v2/SKILL.md?raw').then(module => module.default),
    references: {
      'references/lesson-ledger.md': () => import('./skills/walk-sheet-node-v2/references/lesson-ledger.md?raw').then(module => module.default),
      'references/walk-sheet-node.md': () => import('./skills/walk-sheet-node-v2/references/walk-sheet-node.md?raw').then(module => module.default),
      'references/ab-report.md': () => import('./skills/walk-sheet-node-v2/references/ab-report.md?raw').then(module => module.default)
    }
  }, {
    id: 'walk-sheet-node',
    name: 'RMVA Walk Sheet Node (Alias -> walk-sheet-node-v2)',
    description: 'Backward-compatible alias pointing to walk-sheet-node-v2 for RMVA 4-direction walk-sheet generation and G0-G9 acceptance.',
    instructions: () => import('./skills/walk-sheet-node/SKILL.md?raw').then(module => module.default)
  }]);
}
