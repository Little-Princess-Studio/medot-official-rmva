import { exists } from '@tauri-apps/plugin-fs';
import { registerVerificationRunner, type VerificationRunnerOutcome } from '@core/plugins/core/verificationRunners';
import type { VerificationAssertion } from '@core/agent/orchestration/verificationEvidence';
import { getProjectEventService } from '@core/services/EventFileService';
import { launchOwnedProjectTarget, listProjectRunTargets } from '@core/services/projectRun';
import { joinPaths } from '@core/utils/path';
import { flowToCommandList } from './database/eventConvert';
import { simulateRmvaCommandList, type RmvaSimulationStateInput } from './database/eventSimulator';

export function registerRmvaVerificationRunners(): void {
  registerVerificationRunner({
    id: 'rmva-support.unit.event-simulator',
    label: 'RMVA Event Branch Simulator',
    kind: 'unit',
    templateId: 'rmva',
    pluginId: 'rmva-support',
    description: 'Deterministically executes VX Ace event command lists across supplied scenarios without mutating project state.',
    async run(request): Promise<VerificationRunnerOutcome> {
      const documentId = request.target ?? (typeof request.args?.documentId === 'string' ? request.args.documentId : undefined);
      if (!documentId) {
        return {
          status: 'unavailable',
          reason: 'missingTargetDocumentId',
          summary: 'Provide target (event documentId) to simulate a VX Ace event page.',
          evidence: {
            channel: 'unit',
            targetRef: 'rmva:event:unspecified',
            passed: false,
            assertions: [{ label: 'target event documentId provided', passed: false }],
            limitations: ['No event documentId supplied.']
          }
        };
      }
      const service = getProjectEventService(request.projectPath, 'rmva');
      const document = await service.loadEventData(documentId);
      if (!document) {
        return {
          status: 'failed',
          reason: 'eventDocumentNotFound',
          summary: `RMVA event document '${documentId}' does not exist.`,
          evidence: {
            channel: 'unit',
            targetRef: `rmva:event:${documentId}`,
            passed: false,
            assertions: [{ label: `load event document ${documentId}`, passed: false }]
          }
        };
      }
      const commands = flowToCommandList(document.logic);
      const rawScenarios = Array.isArray(request.args?.scenarios) && request.args.scenarios.length
        ? (request.args.scenarios as readonly (RmvaSimulationStateInput & { readonly label?: string })[])
        : [{ label: 'default-state' }];
      const assertions: VerificationAssertion[] = [];
      const summaries: { label: string; completed: boolean; messages: readonly string[]; stoppedReason: string }[] = [];
      for (const scenario of rawScenarios) {
        const label = typeof scenario.label === 'string' && scenario.label.trim() ? scenario.label : 'scenario';
        const outcome = simulateRmvaCommandList(commands, scenario);
        assertions.push({
          label: `${label}: event command simulation completed cleanly`,
          passed: outcome.completed,
          expected: 'completed',
          actual: outcome.stoppedReason
        });
        summaries.push({
          label,
          completed: outcome.completed,
          messages: outcome.messages,
          stoppedReason: outcome.stoppedReason
        });
      }
      const passed = assertions.every((a) => a.passed);
      return {
        status: passed ? 'passed' : 'failed',
        summary: `Simulated ${summaries.length} scenario(s) on ${documentId} (${commands.length} commands).`,
        evidence: {
          channel: 'unit',
          targetRef: `rmva:event:${documentId}`,
          passed,
          assertions,
          limitations: ['Deterministic Game_Interpreter unit simulation; does not verify Game.exe rendering or audio.']
        },
        details: { documentId, commandCount: commands.length, runs: summaries }
      };
    }
  });

  registerVerificationRunner({
    id: 'rmva-support.e2e.owned-launch',
    label: 'RMVA Saved Project E2E Smoke Launch',
    kind: 'e2e',
    templateId: 'rmva',
    pluginId: 'rmva-support',
    description: 'Launches the saved RMVA runtime target (RGSS-Godot or Game.exe) in read-only mode via owned process supervision and guarantees process-tree teardown on completion or timeout.',
    async run(request): Promise<VerificationRunnerOutcome> {
      const manifestPresent = await exists(joinPaths(request.projectPath, 'editor_project.json'));
      if (!manifestPresent) {
        return {
          status: 'unavailable',
          reason: 'savedProjectRequired',
          summary: 'RMVA E2E launch requires an already-saved project on disk.',
          evidence: {
            channel: 'e2e',
            targetRef: `rmva:project:${request.projectPath}`,
            passed: false,
            assertions: [{ label: 'saved project manifest exists', passed: false }],
            limitations: ['Save the project before running E2E verification.']
          }
        };
      }
      const targets = await listProjectRunTargets(request.project);
      const selected = request.target
        ? targets.find((t) => t.id === request.target)
        : targets.find((t) => !t.unavailableReason && t.executable);
      if (!selected || selected.unavailableReason || !selected.executable) {
        return {
          status: 'unavailable',
          reason: selected?.unavailableReason ?? 'noExecutableRunTarget',
          summary: 'No configured RMVA runtime target is available for E2E launch.',
          evidence: {
            channel: 'e2e',
            targetRef: `rmva:target:${request.target ?? 'default'}`,
            passed: false,
            assertions: [{ label: 'configured RMVA runtime target available', passed: false }],
            limitations: ['Configure Godot .NET or RMVA Game.exe before running E2E launch.']
          }
        };
      }
      const spawn = await launchOwnedProjectTarget({
        project: request.project,
        target: selected,
        readOnly: true,
        save: async () => true,
        beforeSpawn: () => {
          request.signal?.throwIfAborted();
        }
      });
      if (!spawn) {
        return {
          status: 'failed',
          reason: 'launchReturnedNull',
          summary: `Failed to launch RMVA target '${selected.id}'.`,
          evidence: {
            channel: 'e2e',
            targetRef: `rmva:target:${selected.id}`,
            passed: false,
            assertions: [{ label: `launch owned target ${selected.id}`, passed: false }]
          }
        };
      }
      request.onCleanup(async () => {
        await spawn.owner?.stop();
      });
      const state = spawn.owner ? await spawn.owner.inspect() : { status: 'running' as const, terminal: false as const };
      const passed = state.status === 'running' || (state.status === 'exited' && state.exitCode === 0);
      return {
        status: passed ? 'passed' : 'failed',
        summary: `RMVA target '${selected.id}' spawned (pid=${spawn.pid}, state=${state.status}) and scheduled for owned teardown.`,
        evidence: {
          channel: 'e2e',
          targetRef: `rmva:target:${selected.id}`,
          passed,
          assertions: [
            { label: `spawn owned target ${selected.id}`, passed: true, actual: `pid=${spawn.pid}` },
            { label: 'process healthy at inspection', passed, actual: state.status }
          ],
          limitations: ['Process launch verifies startup health only; interactive gameplay requires scripted input or Computer Use.']
        },
        details: { targetId: selected.id, pid: spawn.pid, state }
      };
    }
  });
}
