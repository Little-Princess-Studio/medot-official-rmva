import { exists, mkdir, readTextFile, remove } from '@tauri-apps/plugin-fs';
import { safeWriteFile } from '@core/services/persistence';
import { registerVerificationRunner, type VerificationRunnerOutcome } from '@core/plugins/core/verificationRunners';
import type { VerificationAssertion } from '@core/agent/orchestration/verificationEvidence';
import { getProjectEventService } from '@core/services/EventFileService';
import { launchOwnedProjectTarget, listProjectRunTargets } from '@core/services/projectRun';
import { joinPaths } from '@core/utils/path';
import { flowToCommandList } from './database/eventConvert';
import { simulateRmvaCommandList, type RmvaSimulationStateInput } from './database/eventSimulator';

interface HeadlessE2EStep {
  readonly kind: 'waitFrames' | 'keyPress' | 'ruby' | 'snapshot';
  readonly label?: string;
  readonly frames?: number;
  readonly key?: string;
  readonly holdFrames?: number;
  readonly repeat?: number;
  readonly code?: string;
}

const KEY_TO_GODOT: Readonly<Record<string, string>> = {
  Enter: 'KEY_ENTER',
  Return: 'KEY_ENTER',
  Space: 'KEY_SPACE',
  Escape: 'KEY_ESCAPE',
  Esc: 'KEY_ESCAPE',
  Up: 'KEY_UP',
  Down: 'KEY_DOWN',
  Left: 'KEY_LEFT',
  Right: 'KEY_RIGHT',
  Z: 'KEY_Z',
  X: 'KEY_X',
  Shift: 'KEY_SHIFT'
};

function escapeGdString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '')
    .replace(/\n/g, '\\n');
}

function buildHeadlessE2EGdScript(
  steps: readonly HeadlessE2EStep[],
  resultPath: string,
  bootFrames: number
): string {
  const safeResultPath = escapeGdString(resultPath.replace(/\\/g, '/'));
  const lines: string[] = [
    'extends SceneTree',
    '',
    'var _driver = null',
    'var _results: Array = []',
    'var _failed: bool = false',
    '',
    'func _initialize() -> void:',
    '\tcall_deferred("_run")',
    '',
    'func _frames(count: int) -> void:',
    '\tfor _i in range(max(1, count)):',
    '\t\tawait process_frame',
    '',
    'func _write_result(payload: Dictionary) -> void:',
    `\tvar f := FileAccess.open("${safeResultPath}", FileAccess.WRITE)`,
    '\tif f != null:',
    '\t\tf.store_string(JSON.stringify(payload))',
    '\t\tf.close()',
    '',
    'func _eval_ruby_json(expr: String) -> Dictionary:',
    '\tvar out_path := OS.get_user_data_dir().path_join("medot_e2e_probe.json")',
    '\tvar safe_out := out_path.replace("\\\\", "/")',
    '\tvar wrapper := "begin; __r = (" + expr + "); File.open(\'" + safe_out + "\', \'wb\') { |f| f.write(__r.to_s) }; rescue Exception => e; File.open(\'" + safe_out + "\', \'wb\') { |f| f.write(\'__ERR__:\' + e.class.to_s + \': \' + e.message.to_s) }; raise e; end"',
    '\tvar ok: bool = _driver.RunRuby(wrapper)',
    '\tvar raw := ""',
    '\tif FileAccess.file_exists(out_path):',
    '\t\tvar rf := FileAccess.open(out_path, FileAccess.READ)',
    '\t\tif rf != null:',
    '\t\t\traw = rf.get_as_text()',
    '\t\t\trf.close()',
    '\treturn { "ok": ok, "value": raw }',
    '',
    'func _snapshot(label: String) -> void:',
    '\tvar expr := "s = SceneManager.scene ? SceneManager.scene.class.name : \'nil\'; m = $game_map ? $game_map.map_id : 0; px = $game_player ? $game_player.x : -1; py = $game_player ? $game_player.y : -1; pd = $game_player ? $game_player.direction : 0; busy = ($game_map && $game_map.interpreter && $game_map.interpreter.running?) ? true : false; msg = ($game_message && $game_message.busy?) ? ($game_message.texts.join(\' | \')) : \'\'; sw = (1..10).select { |i| $game_switches && $game_switches[i] }; \\"scene=#{s};map=#{m};x=#{px};y=#{py};dir=#{pd};busy=#{busy};switches=#{sw.join(\',\')};msg=#{msg}\\""',
    '\tvar res := _eval_ruby_json(expr)',
    '\t_results.append({ "kind": "snapshot", "label": label, "ok": res.get("ok", false), "state": res.get("value", "") })',
    '\tif not res.get("ok", false):',
    '\t\t_failed = true',
    '',
    'func _press_key(keycode: int, hold_frames: int, repeat_count: int) -> void:',
    '\tfor _r in range(max(1, repeat_count)):',
    '\t\tvar down := InputEventKey.new()',
    '\t\tdown.keycode = keycode',
    '\t\tdown.pressed = true',
    '\t\tInput.parse_input_event(down)',
    '\t\tawait _frames(max(2, hold_frames))',
    '\t\tvar up := InputEventKey.new()',
    '\t\tup.keycode = keycode',
    '\t\tup.pressed = false',
    '\t\tInput.parse_input_event(up)',
    '\t\tawait _frames(4)',
    '',
    'func _run() -> void:',
    '\tvar driver_script = load("res://Scripts/StressDisposeTestDriver.cs")',
    '\tif driver_script == null:',
    '\t\t_write_result({ "ok": false, "error": "StressDisposeTestDriver.cs not found in project", "steps": [] })',
    '\t\tquit(1)',
    '\t\treturn',
    '\t_driver = driver_script.new()',
    '\tvar boot_scene = load("res://Scenes/Boot.tscn")',
    '\tif boot_scene == null:',
    '\t\t_write_result({ "ok": false, "error": "Scenes/Boot.tscn not found in project", "steps": [] })',
    '\t\tquit(1)',
    '\t\treturn',
    '\troot.add_child(boot_scene.instantiate())',
    `\tawait _frames(${Math.max(30, Math.min(360, bootFrames))})`
  ];

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    if (!step) continue;
    const label = escapeGdString(step.label?.trim() || `step-${i + 1}-${step.kind}`);
    if (step.kind === 'waitFrames') {
      const f = Math.max(1, Math.min(600, Math.floor(step.frames ?? 30)));
      lines.push(`\tawait _frames(${f})`);
      lines.push(`\t_results.append({ "kind": "waitFrames", "label": "${label}", "ok": true, "frames": ${f} })`);
    } else if (step.kind === 'keyPress') {
      const keyName = step.key ?? 'Enter';
      const gdKey = KEY_TO_GODOT[keyName] ?? 'KEY_ENTER';
      const hold = Math.max(2, Math.min(180, Math.floor(step.holdFrames ?? 6)));
      const repeat = Math.max(1, Math.min(20, Math.floor(step.repeat ?? 1)));
      lines.push(`\tawait _press_key(${gdKey}, ${hold}, ${repeat})`);
      lines.push(`\t_results.append({ "kind": "keyPress", "label": "${label}", "ok": true, "key": "${escapeGdString(keyName)}", "repeat": ${repeat} })`);
    } else if (step.kind === 'snapshot') {
      lines.push(`\t_snapshot("${label}")`);
    } else if (step.kind === 'ruby' && step.code?.trim()) {
      const escapedCode = escapeGdString(step.code.trim());
      lines.push(`\tvar r_${i} := _eval_ruby_json("${escapedCode}")`);
      lines.push(`\t_results.append({ "kind": "ruby", "label": "${label}", "ok": r_${i}.get("ok", false), "value": r_${i}.get("value", "") })`);
      lines.push(`\tif not r_${i}.get("ok", false):`);
      lines.push('\t\t_failed = true');
    }
  }

  lines.push('\t_write_result({ "ok": not _failed, "steps": _results })');
  lines.push('\tquit(1 if _failed else 0)');
  return `${lines.join('\n')}\n`;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

  registerVerificationRunner({
    id: 'rmva-support.e2e.headless-script',
    label: 'RMVA Headless RGSS-Godot E2E Script Runner',
    kind: 'e2e',
    templateId: 'rmva',
    pluginId: 'rmva-support',
    description: 'Runs a deterministic headless Godot E2E test script (`godot --headless -s <temp.gd>`) against the saved RMVA project without modifying project files or stealing window focus. Supports `args.steps`: `waitFrames`, `keyPress`, `snapshot` (scene/map/player x,y/switches/message), and `ruby` assertions.',
    async run(request): Promise<VerificationRunnerOutcome> {
      const manifestPresent = await exists(joinPaths(request.projectPath, 'editor_project.json'));
      if (!manifestPresent) {
        return {
          status: 'unavailable',
          reason: 'savedProjectRequired',
          summary: 'Headless E2E runner requires an already-saved project on disk.',
          evidence: {
            channel: 'e2e',
            targetRef: `rmva:headless:${request.projectPath}`,
            passed: false,
            assertions: [{ label: 'saved project manifest exists', passed: false }]
          }
        };
      }
      const targets = await listProjectRunTargets(request.project);
      const godotTarget = targets.find((t) => t.id === 'rmva-godot' && !t.unavailableReason && t.executable);
      if (!godotTarget) {
        return {
          status: 'unavailable',
          reason: 'rmvaGodotTargetUnavailable',
          summary: 'Headless E2E script runner requires the configured `rmva-godot` (Godot .NET) runtime target.',
          evidence: {
            channel: 'e2e',
            targetRef: 'rmva:headless:rmva-godot',
            passed: false,
            assertions: [{ label: 'rmva-godot target configured', passed: false }],
            limitations: ['Configure Godot .NET executable for rmva-godot before running headless E2E scripts.']
          }
        };
      }

      const rawSteps = Array.isArray(request.args?.steps) ? (request.args.steps as HeadlessE2EStep[]) : [];
      const steps: HeadlessE2EStep[] = rawSteps.length > 0
        ? rawSteps.slice(0, 40)
        : [
          { kind: 'snapshot', label: 'title-ready' },
          { kind: 'keyPress', key: 'Enter', holdFrames: 6, repeat: 1, label: 'enter-new-game' },
          { kind: 'waitFrames', frames: 90, label: 'wait-map-load' },
          { kind: 'snapshot', label: 'map-loaded' }
        ];
      const bootFrames = typeof request.args?.bootFrames === 'number' ? request.args.bootFrames : 90;

      const runId = `medot-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const tempDir = joinPaths(request.projectPath, '.medot', 'verification', 'headless');
      const scriptPath = joinPaths(tempDir, `${runId}.gd`);
      const resultPath = joinPaths(tempDir, `${runId}.result.json`);
      await mkdir(tempDir, { recursive: true });
      await safeWriteFile(
        scriptPath,
        { kind: 'text', data: buildHeadlessE2EGdScript(steps, resultPath, bootFrames) },
        request.projectPath
      );

      request.onCleanup(async () => {
        await remove(scriptPath).catch(() => undefined);
        await remove(resultPath).catch(() => undefined);
      });

      const spawn = await launchOwnedProjectTarget({
        project: request.project,
        target: godotTarget,
        readOnly: true,
        extraArgs: ['--headless', '-s', scriptPath],
        save: async () => true,
        beforeSpawn: () => {
          request.signal?.throwIfAborted();
        }
      });
      if (!spawn) {
        return {
          status: 'failed',
          reason: 'launchReturnedNull',
          summary: 'Failed to spawn headless RGSS-Godot process.',
          evidence: {
            channel: 'e2e',
            targetRef: 'rmva:headless:rmva-godot',
            passed: false,
            assertions: [{ label: 'spawn headless rmva-godot', passed: false }]
          }
        };
      }
      request.onCleanup(async () => {
        await spawn.owner?.stop().catch(() => undefined);
      });

      const deadline = Date.now() + Math.max(5_000, request.timeoutMs - 1_000);
      let finalState = spawn.owner ? await spawn.owner.inspect() : { status: 'running' as const, terminal: false as const };
      while (!finalState.terminal && Date.now() < deadline) {
        request.signal?.throwIfAborted();
        await sleepMs(200);
        if (spawn.owner) {
          finalState = await spawn.owner.inspect();
        } else {
          break;
        }
      }
      if (!finalState.terminal) {
        await spawn.owner?.stop().catch(() => undefined);
      }

      let parsedResult: { ok?: boolean; error?: string; steps?: Array<Record<string, unknown>> } | null = null;
      if (await exists(resultPath)) {
        try {
          parsedResult = JSON.parse(await readTextFile(resultPath)) as { ok?: boolean; error?: string; steps?: Array<Record<string, unknown>> };
        } catch {
          parsedResult = null;
        }
      }

      const rawEvidence = await spawn.owner?.evidence?.().catch(() => undefined);
      const evidenceSnapshot = rawEvidence && !Array.isArray(rawEvidence) && 'outputTail' in rawEvidence ? rawEvidence : undefined;

      const stepRecords = parsedResult?.steps ?? [];
      const assertions: VerificationAssertion[] = [
        {
          label: 'headless process exited cleanly',
          passed: finalState.status === 'exited' && finalState.exitCode === 0,
          expected: 'exitCode=0',
          actual: finalState.status === 'exited' ? `exitCode=${String(finalState.exitCode)}` : finalState.status
        }
      ];
      if (parsedResult?.error) {
        assertions.push({ label: 'headless driver initialized', passed: false, actual: parsedResult.error });
      }
      for (const s of stepRecords) {
        assertions.push({
          label: `${String(s.kind ?? 'step')}: ${String(s.label ?? '')}`,
          passed: s.ok !== false,
          actual: String(s.state ?? s.value ?? (s.ok !== false ? 'ok' : 'failed')).slice(0, 240)
        });
      }

      const passed = Boolean(parsedResult?.ok) && finalState.status === 'exited' && finalState.exitCode === 0 && assertions.every((a) => a.passed);
      return {
        status: passed ? 'passed' : 'failed',
        summary: passed
          ? `Headless E2E passed (${stepRecords.length} steps) in rmva-godot without opening a window.`
          : `Headless E2E failed (${parsedResult?.error ?? finalState.status}).`,
        evidence: {
          channel: 'e2e',
          targetRef: 'rmva:headless:rmva-godot',
          passed,
          assertions,
          limitations: ['Headless mode verifies real RGSS3 scripts, scenes, input, events, switches, and Ruby exceptions; use Computer Use only when pixel/art inspection is required.']
        },
        details: {
          pid: spawn.pid,
          exitState: finalState,
          steps: stepRecords,
          ...(evidenceSnapshot ? {
            outputTail: evidenceSnapshot.outputTail,
            hasErrors: evidenceSnapshot.hasErrors,
            events: evidenceSnapshot.events
          } : {})
        }
      };
    }
  });
}
