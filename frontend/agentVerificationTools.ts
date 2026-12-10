import { canonicalProjectIdentity } from '@core/agent/projectDiscovery';
import type { ToolDefinition, ToolInvocationContext } from '@core/agent/ToolRegistry';
import type { VerificationAssertion, VerificationEvidence } from '@core/agent/orchestration/verificationEvidence';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { getProjectEventService } from '@core/services/EventFileService';
import { useProjectStore } from '@core/store/useProjectStore';
import { flowToCommandList } from './database/eventConvert';
import { simulateRmvaCommandList, type RmvaSelfSwitchKey, type RmvaSimulationStateInput } from './database/eventSimulator';

const documentIdSchema = { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,160}$' };
const positiveIntMapSchema = {
  type: 'object',
  additionalProperties: { type: 'integer' }
};
const booleanMapSchema = {
  type: 'object',
  additionalProperties: { type: 'boolean' }
};
const selfSwitchMapSchema = {
  type: 'object',
  properties: {
    A: { type: 'boolean' },
    B: { type: 'boolean' },
    C: { type: 'boolean' },
    D: { type: 'boolean' }
  },
  additionalProperties: false
};

const scenarioSchema = {
  type: 'object',
  properties: {
    label: { type: 'string', minLength: 1, maxLength: 256 },
    switches: booleanMapSchema,
    variables: positiveIntMapSchema,
    selfSwitches: selfSwitchMapSchema,
    items: positiveIntMapSchema,
    gold: { type: 'integer', minimum: 0 },
    choiceSelections: { type: 'array', items: { type: 'integer', minimum: -1, maximum: 4 }, maxItems: 32 },
    battleOutcomes: { type: 'array', items: { type: 'string', enum: ['win', 'escape', 'lose'] }, maxItems: 16 },
    maxSteps: { type: 'integer', minimum: 1, maximum: 4096 },
    expect: {
      type: 'object',
      properties: {
        messagesContain: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 512 }, maxItems: 32 },
        switches: booleanMapSchema,
        variables: positiveIntMapSchema,
        selfSwitches: selfSwitchMapSchema,
        items: positiveIntMapSchema,
        gold: { type: 'integer', minimum: 0 }
      },
      additionalProperties: false
    }
  },
  required: ['label'],
  additionalProperties: false
};

interface ScenarioExpectation {
  readonly messagesContain?: readonly string[];
  readonly switches?: Readonly<Record<string, boolean>>;
  readonly variables?: Readonly<Record<string, number>>;
  readonly selfSwitches?: Readonly<Partial<Record<RmvaSelfSwitchKey, boolean>>>;
  readonly items?: Readonly<Record<string, number>>;
  readonly gold?: number;
}

interface ScenarioInput extends RmvaSimulationStateInput {
  readonly label: string;
  readonly maxSteps?: number;
  readonly expect?: ScenarioExpectation;
}

function evaluateScenarioExpectations(
  label: string,
  outcome: ReturnType<typeof simulateRmvaCommandList>,
  expectation: ScenarioExpectation | undefined
): VerificationAssertion[] {
  const assertions: VerificationAssertion[] = [
    {
      label: `${label}: completed cleanly`,
      passed: outcome.completed,
      expected: 'completed',
      actual: outcome.stoppedReason
    }
  ];
  if (!expectation) return assertions;

  for (const snippet of expectation.messagesContain ?? []) {
    const matched = outcome.messages.some((msg) => msg.includes(snippet));
    assertions.push({
      label: `${label}: message contains "${snippet}"`,
      passed: matched,
      expected: snippet,
      actual: outcome.messages.join(' | ').slice(0, 512)
    });
  }
  for (const [key, expected] of Object.entries(expectation.switches ?? {})) {
    const actual = Boolean(outcome.state.switches[Number(key)]);
    assertions.push({
      label: `${label}: switch[${key}] === ${String(expected)}`,
      passed: actual === expected,
      expected: String(expected),
      actual: String(actual)
    });
  }
  for (const [key, expected] of Object.entries(expectation.variables ?? {})) {
    const actual = outcome.state.variables[Number(key)] ?? 0;
    assertions.push({
      label: `${label}: variable[${key}] === ${expected}`,
      passed: actual === expected,
      expected: String(expected),
      actual: String(actual)
    });
  }
  for (const [key, expected] of Object.entries(expectation.selfSwitches ?? {})) {
    const actual = Boolean(outcome.state.selfSwitches[key as RmvaSelfSwitchKey]);
    assertions.push({
      label: `${label}: selfSwitch[${key}] === ${String(expected)}`,
      passed: actual === expected,
      expected: String(expected),
      actual: String(actual)
    });
  }
  for (const [key, expected] of Object.entries(expectation.items ?? {})) {
    const actual = outcome.state.items[Number(key)] ?? 0;
    assertions.push({
      label: `${label}: item[${key}] === ${expected}`,
      passed: actual === expected,
      expected: String(expected),
      actual: String(actual)
    });
  }
  if (expectation.gold !== undefined) {
    assertions.push({
      label: `${label}: gold === ${expectation.gold}`,
      passed: outcome.state.gold === expectation.gold,
      expected: String(expectation.gold),
      actual: String(outcome.state.gold)
    });
  }
  return assertions;
}

export function createRmvaVerificationTools(projectPath: string): ToolDefinition[] {
  const store = useProjectStore();
  const project = store.project;
  const projectId = canonicalProjectIdentity(projectPath);
  const provider = pluginRegistry.getPlugin('rmva-support');
  if (project.templateId !== 'rmva' || !provider) return [];
  const service = getProjectEventService(projectPath, project.templateId);

  const ensureCurrent = (context?: ToolInvocationContext): void => {
    context?.signal?.throwIfAborted();
    if (!projectId || canonicalProjectIdentity(store.project.projectPath) !== projectId
      || store.project !== project || store.project.templateId !== 'rmva'
      || pluginRegistry.getPlugin('rmva-support') !== provider
      || context?.isCurrentProject?.() === false) {
      throw new Error('VX Ace simulation project or provider changed');
    }
  };

  const resolveDocumentId = (args: Record<string, unknown>): string => {
    if (typeof args.documentId === 'string') return args.documentId;
    if (typeof args.mapId === 'string' && typeof args.eventId === 'string' && typeof args.pageIndex === 'number') {
      const page = project.maps[args.mapId]?.events?.[args.eventId]?.pages?.[args.pageIndex];
      if (!page) throw new Error('VX Ace event page reference does not exist');
      return page.documentId;
    }
    throw new Error('Provide either documentId or mapId + eventId + pageIndex');
  };

  return [
    {
      owner: 'rmva-support',
      majorVersion: 1,
      scope: 'project',
      name: 'rmva-support.events.simulate',
      effect: 'execute',
      verificationOnly: true,
      codeModeOnly: true,
      persistence: 'none',
      audience: 'readers',
      description: 'Deterministically simulate a VX Ace event page command list (Game_Interpreter branches, choices, switches, variables, self-switches, items, gold, loops) across one or more scenarios without mutating the project. Returns structured VerificationEvidence ready for review.result.',
      inputSchema: {
        type: 'object',
        properties: {
          documentId: documentIdSchema,
          mapId: { type: 'string', minLength: 1, maxLength: 192 },
          eventId: { type: 'string', minLength: 1, maxLength: 192 },
          pageIndex: { type: 'integer', minimum: 0, maximum: 99 },
          scenarios: { type: 'array', minItems: 1, maxItems: 16, items: scenarioSchema }
        },
        required: ['scenarios'],
        additionalProperties: false
      },
      async invoke(args, context) {
        ensureCurrent(context);
        const documentId = resolveDocumentId(args);
        const document = await service.loadEventData(documentId);
        ensureCurrent(context);
        if (!document) throw new Error(`VX Ace event document '${documentId}' not found`);
        const commands = flowToCommandList(document.logic);
        const scenarios = args.scenarios as readonly ScenarioInput[];
        const runs = scenarios.map((scenario) => {
          const outcome = simulateRmvaCommandList(commands, scenario, scenario.maxSteps);
          const assertions = evaluateScenarioExpectations(scenario.label, outcome, scenario.expect);
          return {
            label: scenario.label,
            passed: assertions.every((a) => a.passed),
            outcome,
            assertions
          };
        });

        const allAssertions = runs.flatMap((run) => run.assertions);
        const allUnsupported = Array.from(new Set(runs.flatMap((run) => run.outcome.unsupportedCodes))).sort((a, b) => a - b);
        const limitations: string[] = [
          'Deterministic Game_Interpreter simulation; does not verify rendering, collision, or audio in Game.exe.'
        ];
        if (allUnsupported.length) {
          limitations.push(`Skipped unsupported RMVA event codes: ${allUnsupported.join(', ')}`);
        }
        const evidence: VerificationEvidence = {
          channel: 'simulation',
          targetRef: `rmva:event:${documentId}`,
          passed: allAssertions.every((a) => a.passed),
          assertions: allAssertions,
          limitations
        };

        return {
          status: evidence.passed ? 'passed' : 'failed',
          documentId,
          commandCount: commands.length,
          runs: runs.map(({ label, passed, outcome }) => ({
            label,
            passed,
            stoppedReason: outcome.stoppedReason,
            stepsExecuted: outcome.stepsExecuted,
            messages: outcome.messages,
            choicesPresented: outcome.choicesPresented,
            state: outcome.state,
            unsupportedCodes: outcome.unsupportedCodes
          })),
          verificationEvidence: evidence
        };
      }
    }
  ];
}
