import { invoke } from '@tauri-apps/api/core';
import { exists, mkdir, readFile, readTextFile, remove } from '@tauri-apps/plugin-fs';
import { safeWriteFile } from '@core/services/persistence';
import { registerVerificationRunner, type VerificationRunnerOutcome } from '@core/plugins/core/verificationRunners';
import type { VerificationAssertion } from '@core/agent/orchestration/verificationEvidence';
import { getProjectEventService } from '@core/services/EventFileService';
import { launchOwnedProjectTarget, listProjectRunTargets } from '@core/services/projectRun';
import { joinPaths } from '@core/utils/path';
import { flowToCommandList } from './database/eventConvert';
import { simulateRmvaCommandList, type RmvaSimulationStateInput } from './database/eventSimulator';
import {
  buildNativeRmvaE2ERubyDriver,
  injectNativeE2EDriverSection,
  validateAndNormalizeE2ESteps,
  type NativeE2EStep
} from './nativeE2EDriver';
import { resolveRmvaProjectRoot } from './rmvaProjectRoot';
import { exportRmvaScripts, packRmvaScripts } from './templateBridge';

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
    description: 'Startup-liveness smoke launcher only (RGSS-Godot or Game.exe): spawns the saved RMVA project read-only with guaranteed process-tree teardown. Does NOT capture frames, drive input, or run assertions — use `rmva-support.e2e.native-script` (for native Game.exe frames/state) or `rmva-support.e2e.headless-script` (for Godot headless logic).',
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
    description: 'Godot-only (`rmva-godot` target): runs a deterministic headless Godot E2E script (`godot --headless -s <temp.gd>`) without modifying project files or stealing focus. `args.bootFrames` defaults to 90. Every item in `args.steps[]` MUST use discriminator key `kind` (NOT `type`): `waitFrames`, `keyPress`, `snapshot`, `ruby`. Example: `{ "bootFrames": 90, "steps": [{ "kind": "snapshot", "label": "title" }, { "kind": "keyPress", "key": "Enter", "holdFrames": 6 }, { "kind": "waitFrames", "frames": 60 }, { "kind": "snapshot", "label": "map" }] }`. For native Game.exe frames and assertions, use `rmva-support.e2e.native-script`.',
    async run(request): Promise<VerificationRunnerOutcome> {
      if (request.target && request.target !== 'rmva-godot') {
        return {
          status: 'unavailable',
          reason: 'target_mismatch',
          summary: `Runner 'rmva-support.e2e.headless-script' only supports target 'rmva-godot' (got '${request.target}'). Use 'rmva-support.e2e.native-script' for native Game.exe.`,
          evidence: {
            channel: 'e2e',
            targetRef: `rmva:headless:${request.target}`,
            passed: false,
            assertions: [{ label: 'runner target matches rmva-godot', passed: false, expected: 'rmva-godot', actual: request.target }],
            limitations: ['Use rmva-support.e2e.native-script for target rmva-native.']
          }
        };
      }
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

      const rawSteps = Array.isArray(request.args?.steps) ? request.args.steps : [];
      let steps: HeadlessE2EStep[];
      if (rawSteps.length > 0) {
        const validated = validateAndNormalizeE2ESteps(rawSteps, ['waitFrames', 'keyPress', 'snapshot', 'ruby']);
        if (!validated.ok) {
          return {
            status: 'failed',
            reason: validated.errorCode ?? 'invalid_step',
            summary: `Invalid args.steps for headless-script: ${validated.errorMessage}`,
            evidence: {
              channel: 'e2e',
              targetRef: 'rmva:headless:rmva-godot',
              passed: false,
              assertions: [{ label: 'args.steps schema valid', passed: false, actual: validated.errorMessage }]
            }
          };
        }
        steps = validated.steps as HeadlessE2EStep[];
      } else {
        steps = [
          { kind: 'snapshot', label: 'title-ready' },
          { kind: 'keyPress', key: 'Enter', holdFrames: 6, repeat: 1, label: 'enter-new-game' },
          { kind: 'waitFrames', frames: 90, label: 'wait-map-load' },
          { kind: 'snapshot', label: 'map-loaded' }
        ];
      }
      const bootFrames = typeof request.args?.bootFrames === 'number' ? request.args.bootFrames : 90;

      const runId = `medot-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const tempDir = joinPaths(request.projectPath, '.medot', 'verification', 'headless');
      const scriptPath = joinPaths(tempDir, `${runId}.gd`);
      const resultPath = joinPaths(tempDir, `${runId}.result.json`);
      await mkdir(tempDir, { recursive: true });
      await safeWriteFile(
        scriptPath,
        buildHeadlessE2EGdScript(steps, resultPath, bootFrames),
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

  registerVerificationRunner({
    id: 'rmva-support.e2e.native-script',
    label: 'RMVA Native Game.exe Deterministic E2E & Screenshot Runner',
    kind: 'e2e',
    templateId: 'rmva',
    pluginId: 'rmva-support',
    description: 'Native RMVA (`rmva-native` / `Game.exe` / RGSS3) deterministic in-process E2E & framebuffer screenshot runner in an isolated OS temp sandbox (user project is never modified). `args.bootFrames` defaults to 60. Every entry in `args.steps[]` MUST use discriminator key `kind` (NOT `type`): `"waitFrames" | "keyPress" | "snapshot" | "screenshot" | "ruby"`. Unknown fields like `type` are rejected immediately. Copyable example: `{ "bootFrames": 60, "steps": [{ "kind": "snapshot", "label": "title" }, { "kind": "keyPress", "key": "Enter", "holdFrames": 4 }, { "kind": "waitFrames", "frames": 60 }, { "kind": "snapshot", "label": "map" }, { "kind": "screenshot", "label": "map", "filename": "map.png" }] }`.',
    async run(request): Promise<VerificationRunnerOutcome> {
      if (request.target && request.target !== 'rmva-native') {
        return {
          status: 'unavailable',
          reason: 'target_mismatch',
          summary: `Runner 'rmva-support.e2e.native-script' only supports target 'rmva-native' (got '${request.target}'). Use 'rmva-support.e2e.headless-script' for Godot headless.`,
          evidence: {
            channel: 'e2e',
            targetRef: `rmva:native:${request.target}`,
            passed: false,
            assertions: [{ label: 'runner target matches rmva-native', passed: false, expected: 'rmva-native', actual: request.target }],
            limitations: ['Use rmva-support.e2e.headless-script for target rmva-godot.']
          }
        };
      }
      const manifestPresent = await exists(joinPaths(request.projectPath, 'editor_project.json'));
      if (!manifestPresent) {
        return {
          status: 'unavailable',
          reason: 'savedProjectRequired',
          summary: 'Native E2E runner requires an already-saved project on disk.',
          evidence: {
            channel: 'e2e',
            targetRef: `rmva:native:${request.projectPath}`,
            passed: false,
            assertions: [{ label: 'saved project manifest exists', passed: false }]
          }
        };
      }
      const targets = await listProjectRunTargets(request.project);
      const nativeTarget = targets.find((t) => t.id === 'rmva-native' && !t.unavailableReason && t.executable);
      if (!nativeTarget) {
        return {
          status: 'unavailable',
          reason: 'rmvaNativeTargetUnavailable',
          summary: 'Native E2E runner requires a configured `rmva-native` (`Game.exe`) runtime target.',
          evidence: {
            channel: 'e2e',
            targetRef: 'rmva:native:rmva-native',
            passed: false,
            assertions: [{ label: 'rmva-native target configured', passed: false }],
            limitations: ['Configure RMVA Game.exe before running native E2E scripts.']
          }
        };
      }

      const nativeRoot = await resolveRmvaProjectRoot(request.projectPath);
      const scriptsPath = joinPaths(nativeRoot, 'Data', 'Scripts.rvdata2');
      if (!await exists(scriptsPath)) {
        return {
          status: 'unavailable',
          reason: 'scriptsArchiveMissing',
          summary: `Native E2E runner could not find ${scriptsPath}.`,
          evidence: {
            channel: 'e2e',
            targetRef: 'rmva:native:rmva-native',
            passed: false,
            assertions: [{ label: 'Data/Scripts.rvdata2 exists', passed: false }]
          }
        };
      }

      const rawSteps = Array.isArray(request.args?.steps) ? request.args.steps : [];
      const defaultSteps: NativeE2EStep[] = [
        { kind: 'snapshot', label: 'title-ready' },
        { kind: 'keyPress', key: 'Enter', holdFrames: 4, repeat: 1, label: 'enter-new-game' },
        { kind: 'waitFrames', frames: 60, label: 'wait-map-load' },
        { kind: 'snapshot', label: 'map-loaded' },
        { kind: 'screenshot', label: 'map-loaded' }
      ];
      const validated = validateAndNormalizeE2ESteps(rawSteps.length > 0 ? rawSteps : defaultSteps);
      if (!validated.ok) {
        return {
          status: 'failed',
          reason: validated.errorCode ?? 'invalid_step',
          summary: `Invalid args.steps for native-script: ${validated.errorMessage}`,
          evidence: {
            channel: 'e2e',
            targetRef: 'rmva:native:rmva-native',
            passed: false,
            assertions: [{ label: 'args.steps schema valid', passed: false, actual: validated.errorMessage }]
          }
        };
      }
      const steps = validated.steps;
      const normalizedSteps = validated.normalized;
      const bootFrames = typeof request.args?.bootFrames === 'number' ? request.args.bootFrames : 60;

      const baseline = await readFile(scriptsPath);
      const sections = await exportRmvaScripts(scriptsPath);
      const driverSource = buildNativeRmvaE2ERubyDriver({
        steps,
        resultRelativePath: '__medot_e2e_result.json',
        screenshotsRelativeDir: '__medot_e2e_shots',
        bootFrames
      });
      const patchedSections = injectNativeE2EDriverSection(sections, driverSource);
      const patchedScriptsBytes = await packRmvaScripts(baseline, patchedSections);

      const execName = nativeTarget.executable.split(/[\\/]/).pop() || 'Game.exe';
      const runId = `native-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const artifactsDir = joinPaths(request.projectPath, '.medot', 'verification', 'native-e2e', runId);

      interface NativeSandboxRunResponse {
        readonly exited: boolean;
        readonly timedOut: boolean;
        readonly exitCode: number | null;
        readonly durationMs: number;
        readonly resultJson: string | null;
        readonly screenshots: readonly { readonly name: string; readonly path: string; readonly byteSize: number; readonly sha256: string }[];
        readonly outputTail: string;
      }

      let sandboxResult: NativeSandboxRunResponse;
      try {
        sandboxResult = await invoke<NativeSandboxRunResponse>('project_native_sandbox_run', {
          request: {
            projectRoot: request.projectPath,
            sourceDir: nativeRoot,
            executableName: execName,
            args: [...nativeTarget.args],
            overrideFiles: [
              { relativePath: 'Data/Scripts.rvdata2', bytes: Array.from(patchedScriptsBytes) }
            ],
            resultRelativePath: '__medot_e2e_result.json',
            screenshotsRelativeDir: '__medot_e2e_shots',
            outputArtifactsDir: artifactsDir,
            timeoutMs: Math.max(5_000, request.timeoutMs - 1_000)
          }
        });
      } catch (error) {
        const message = error instanceof Error
          ? error.message
          : (typeof error === 'string' ? error : (() => { try { return JSON.stringify(error); } catch { return String(error); } })());
        const missingBackend = /not allowed|command not found/i.test(message);
        return {
          status: missingBackend ? 'unavailable' : 'failed',
          reason: missingBackend ? 'nativeSandboxBackendNotBuilt' : 'nativeSandboxInvokeFailed',
          summary: missingBackend
            ? `Native E2E backend command 'project_native_sandbox_run' is not registered/permitted in the running Medot binary (${message}). Rebuild & restart via 'npm run tauri dev'.`
            : `Native E2E sandbox invocation failed: ${message}`,
          evidence: {
            channel: 'e2e',
            targetRef: 'rmva:native:rmva-native',
            passed: false,
            assertions: [{ label: 'invoke project_native_sandbox_run', passed: false, actual: message.slice(0, 240) }],
            limitations: missingBackend
              ? ['Rebuild and restart Medot via `npm run tauri dev` so the Tauri backend registers and permits `project_native_sandbox_run`.']
              : undefined
          }
        };
      }

      let parsedResult: { ok?: boolean; error?: string | null; frames?: number; steps?: Array<Record<string, unknown>> } | null = null;
      if (sandboxResult.resultJson) {
        try {
          parsedResult = JSON.parse(sandboxResult.resultJson) as { ok?: boolean; error?: string | null; frames?: number; steps?: Array<Record<string, unknown>> };
        } catch {
          parsedResult = null;
        }
      }

      const shotByName = new Map(sandboxResult.screenshots.map((s) => [s.name, s]));
      const stepRecords = (parsedResult?.steps ?? []).map((s) => {
        if (s.kind === 'screenshot' && typeof s.filename === 'string') {
          const artifact = shotByName.get(s.filename);
          if (artifact) {
            return { ...s, path: artifact.path, sha256: artifact.sha256, byteSize: artifact.byteSize };
          }
        }
        return s;
      });

      const assertions: VerificationAssertion[] = [
        {
          label: 'native RMVA sandbox exited cleanly',
          passed: sandboxResult.exited && !sandboxResult.timedOut && sandboxResult.exitCode === 0,
          expected: 'exitCode=0',
          actual: sandboxResult.timedOut ? 'timed_out' : `exitCode=${String(sandboxResult.exitCode)}`
        }
      ];
      if (parsedResult?.error) {
        assertions.push({ label: 'native RGSS3 driver completed without error', passed: false, actual: parsedResult.error });
      }
      for (const s of stepRecords) {
        const summaryVal = s.kind === 'snapshot' && s.state && typeof s.state === 'object'
          ? JSON.stringify(s.state)
          : s.kind === 'screenshot' && typeof s.sha256 === 'string'
            ? `${String(s.filename)} sha256=${s.sha256.slice(0, 16)}...`
            : String(s.error ?? s.value ?? (s.ok !== false ? 'ok' : 'failed'));
        assertions.push({
          label: `${String(s.kind ?? 'step')}: ${String(s.label ?? '')}`,
          passed: s.ok !== false,
          actual: summaryVal.slice(0, 260)
        });
      }

      const lastSnapshot = [...stepRecords].reverse().find((s) => s.kind === 'snapshot' && s.state && typeof s.state === 'object');
      const finalScene = lastSnapshot && typeof (lastSnapshot.state as Record<string, unknown>).scene === 'string'
        ? String((lastSnapshot.state as Record<string, unknown>).scene)
        : undefined;
      const finalFrame = typeof parsedResult?.frames === 'number' ? parsedResult.frames : 0;
      const hadKeyPress = steps.some((s) => s.kind === 'keyPress');
      if (hadKeyPress && finalFrame <= bootFrames + 1) {
        assertions.push({
          label: 'frames advanced past bootFrames during keyPress steps',
          passed: false,
          expected: `> ${bootFrames + 1}`,
          actual: String(finalFrame)
        });
      }

      const passed = Boolean(parsedResult?.ok)
        && sandboxResult.exited
        && !sandboxResult.timedOut
        && sandboxResult.exitCode === 0
        && assertions.every((a) => a.passed);

      return {
        status: passed ? 'passed' : 'failed',
        summary: passed
          ? `Native RMVA E2E passed (${stepRecords.length} steps, ${sandboxResult.screenshots.length} PNGs, frame=${finalFrame}, scene=${finalScene ?? 'unknown'}, ${sandboxResult.durationMs}ms) in isolated sandbox.`
          : `Native RMVA E2E failed (${parsedResult?.error ?? (sandboxResult.timedOut ? 'timeout' : `exitCode=${String(sandboxResult.exitCode)}`)}).`,
        evidence: {
          channel: 'e2e',
          targetRef: 'rmva:native:rmva-native',
          passed,
          assertions,
          limitations: ['Runs in an isolated OS temp sandbox with read-only asset links; user project files are untouched.']
        },
        details: {
          durationMs: sandboxResult.durationMs,
          bootFrames,
          frames: finalFrame,
          frame: finalFrame,
          ...(finalScene ? { scene: finalScene } : {}),
          exitCode: sandboxResult.exitCode,
          timedOut: sandboxResult.timedOut,
          normalizedSteps,
          screenshots: sandboxResult.screenshots,
          steps: stepRecords,
          ...(sandboxResult.outputTail ? { outputTail: sandboxResult.outputTail } : {})
        }
      };
    }
  });
}
