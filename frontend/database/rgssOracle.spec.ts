import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { exportEventCommands, importEventCommands, type JsonGraph, type RmvaEventCommand } from '../eventCommands';
import { commandListToFlow, flowToCommandList } from './eventConvert';

const sourceProject = process.env['RMVA_TEST_PROJECT'] ?? 'E:/Projects/RMProject';
const testbed = join(process.cwd(), '.rmva-testbed');
const provisioner = join(process.cwd(), 'scripts', 'provision-rgss-oracle.rb');
const casesPath = join(testbed, 'Data', 'RgssOracleCases.txt');
const resultsPath = join(testbed, 'Data', 'RgssOracleResults.json');
const gamePath = join(testbed, 'Game.exe');
const sourceGamePath = join(sourceProject, 'Game.exe');

interface OracleSnapshot {
  readonly switches: readonly boolean[];
  readonly variables: readonly number[];
  readonly gold: number;
  readonly selfSwitches: readonly boolean[];
  readonly items: readonly number[];
  readonly weapons: readonly number[];
  readonly armors: readonly number[];
  readonly partyMembers: readonly number[];
  readonly system: {
    readonly saveDisabled: boolean;
    readonly menuDisabled: boolean;
    readonly encounterDisabled: boolean;
    readonly formationDisabled: boolean;
  };
  readonly timer: { readonly working: boolean; readonly seconds: number };
  readonly player: {
    readonly transparent: boolean;
    readonly followersVisible: boolean;
    readonly direction: number;
    readonly x: number;
    readonly y: number;
    readonly mapId: number;
  };
  readonly actor: {
    readonly hp: number;
    readonly mp: number;
    readonly level: number;
    readonly exp: number;
    readonly name: string;
    readonly nickname: string;
    readonly classId: number;
    readonly states: readonly boolean[];
    readonly skills: readonly boolean[];
    readonly paramPlus: readonly number[];
    readonly equips: readonly (number | null)[];
    readonly characterName: string;
    readonly characterIndex: number;
    readonly faceName: string;
    readonly faceIndex: number;
  };
  readonly troop: readonly {
    readonly enemyId: number;
    readonly hp: number;
    readonly mp: number;
    readonly alive: boolean;
    readonly hidden: boolean;
    readonly states: readonly boolean[];
    readonly animationId: number;
  }[];
  readonly map: {
    readonly nameDisplay: boolean;
    readonly tilesetId: number;
    readonly parallaxName: string;
    readonly battleback1Name: string | null;
    readonly battleback2Name: string | null;
  };
  readonly audio: {
    readonly bgm: { readonly name: string; readonly volume: number; readonly pitch: number };
    readonly bgs: { readonly name: string; readonly volume: number; readonly pitch: number };
  };
  readonly screen: {
    readonly tone: readonly number[];
    readonly shake: number;
    readonly flashDuration: number;
    readonly weatherType: string;
    readonly weatherPower: number;
  };
  readonly scene: {
    readonly className: string;
    readonly stackDepth: number;
    readonly shopGoods: readonly (readonly (number | boolean)[])[] | null;
    readonly shopPurchaseOnly: boolean | null;
    readonly nameInputActorId: number | null;
    readonly nameInputMaxChar: number | null;
  };
  readonly terminated: boolean;
  readonly battleAborting: boolean;
  readonly battleActionForced: boolean;
}

interface OracleResult {
  readonly id: string;
  readonly snapshot: OracleSnapshot | null;
  readonly error: { readonly class: string; readonly message: string } | null;
}

interface OracleResponse {
  readonly results?: OracleResult[];
  readonly harnessError?: { readonly class: string; readonly message: string };
}

/**
 * Extra driving the harness applies after each interpreter update. Declared
 * explicitly per case: the harness used to infer this from the case id prefix,
 * which meant renaming a case silently dropped its pump and could turn a real
 * assertion into a vacuous one.
 */
type OraclePump = 'move-route' | 'transfer' | 'screen' | `choice:${number}`;

interface OracleCase {
  readonly id: string;
  readonly context?: 'map' | `battle:${number}` | `battle:${number}:hide0` | `battle:${number}:force`;
  readonly pumps?: readonly OraclePump[];
  readonly commands: readonly RmvaEventCommand[];
  readonly expected: OracleSnapshot;
}

interface OracleSnapshotOverrides extends Omit<Partial<OracleSnapshot>, 'system' | 'timer' | 'player' | 'actor' | 'map' | 'audio' | 'screen' | 'scene'> {
  readonly system?: Partial<OracleSnapshot['system']>;
  readonly timer?: Partial<OracleSnapshot['timer']>;
  readonly player?: Partial<OracleSnapshot['player']>;
  readonly actor?: Partial<OracleSnapshot['actor']>;
  readonly map?: Partial<OracleSnapshot['map']>;
  readonly audio?: Partial<OracleSnapshot['audio']>;
  readonly screen?: Partial<OracleSnapshot['screen']>;
  readonly scene?: Partial<OracleSnapshot['scene']>;
}

interface ObjectGraph extends JsonGraph {
  readonly __class: string;
  readonly ivars: Record<string, unknown>;
}

function commandGraph(command: RmvaEventCommand): JsonGraph {
  return {
    __class: 'RPG::EventCommand',
    ivars: {
      '@code': command.code,
      '@indent': command.indent,
      '@parameters': { __class: 'Array', items: command.parameters }
    }
  };
}

function exportedPipeline(commands: readonly RmvaEventCommand[]): RmvaEventCommand[] {
  const graphs = commands.map(commandGraph);
  const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(graphs))));
  return exported.map(graphToCommand);
}

function graphToCommand(graph: JsonGraph): RmvaEventCommand {
  const ivars = graph.ivars;
  const code = ivars?.['@code'];
  const indent = ivars?.['@indent'];
  const parameterGraph = ivars?.['@parameters'];
  if (typeof code !== 'number' || typeof indent !== 'number' || !isArrayGraph(parameterGraph)) {
    throw new Error('pipeline export did not produce an RPG::EventCommand graph');
  }
  return { code, indent, parameters: parameterGraph.items };
}

function audioGraph(className: 'RPG::BGM' | 'RPG::BGS' | 'RPG::ME' | 'RPG::SE', name: string, volume: number, pitch: number): ObjectGraph {
  return { __class: className, ivars: { '@name': name, '@volume': volume, '@pitch': pitch } };
}

function toneGraph(red: number, green: number, blue: number, gray: number): ObjectGraph {
  return { __class: 'Tone', ivars: { '@red': red, '@green': green, '@blue': blue, '@gray': gray } };
}

function moveRouteGraph(): ObjectGraph {
  const move = (code: number, parameters: readonly unknown[] = []): ObjectGraph => ({
    __class: 'RPG::MoveCommand',
    ivars: { '@code': code, '@parameters': { __class: 'Array', items: [...parameters] } }
  });
  return {
    __class: 'RPG::MoveRoute',
    ivars: {
      '@repeat': false,
      '@skippable': true,
      '@wait': false,
      '@list': { __class: 'Array', items: [move(18), move(0, ['森林 空间'])] }
    }
  };
}

function isArrayGraph(value: unknown): value is { readonly __class: 'Array'; readonly items: unknown[] } {
  return typeof value === 'object' && value !== null &&
    !Array.isArray(value) &&
    '__class' in value && value['__class'] === 'Array' &&
    'items' in value && Array.isArray(value['items']);
}

function isObjectGraph(value: unknown): value is ObjectGraph {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    '__class' in value && typeof value['__class'] === 'string' &&
    'ivars' in value && typeof value['ivars'] === 'object' && value['ivars'] !== null && !Array.isArray(value['ivars']);
}

function isSymbolGraph(value: unknown): value is { readonly __symbol: string } {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    '__symbol' in value && typeof value['__symbol'] === 'string';
}

function encodedBase64(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64');
}

function objectString(ivar: Record<string, unknown>, name: string): string {
  const value = ivar[name];
  if (typeof value !== 'string') throw new Error(`RGSS oracle object ${name} must be a string`);
  return value;
}

function objectNumber(ivar: Record<string, unknown>, name: string): number {
  const value = ivar[name];
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`RGSS oracle object ${name} must be a finite number`);
  return value;
}

function encodeObject(value: ObjectGraph): string {
  const className = value.__class;
  const ivars = value.ivars;
  if (className === 'RPG::BGM' || className === 'RPG::BGS' || className === 'RPG::ME' || className === 'RPG::SE') {
    return `o:audio:${encodedBase64(className)}:${encodedBase64(objectString(ivars, '@name'))}:${objectNumber(ivars, '@volume')}:${objectNumber(ivars, '@pitch')}`;
  }
  if (className === 'Tone') {
    return `o:tone:${objectNumber(ivars, '@red')}:${objectNumber(ivars, '@green')}:${objectNumber(ivars, '@blue')}:${objectNumber(ivars, '@gray')}`;
  }
  if (className === 'Color') {
    return `o:color:${objectNumber(ivars, '@red')}:${objectNumber(ivars, '@green')}:${objectNumber(ivars, '@blue')}:${objectNumber(ivars, '@alpha')}`;
  }
  if (className === 'RPG::MoveRoute') {
    const list = ivars['@list'];
    if (!isArrayGraph(list)) throw new Error('RGSS oracle move route @list must be an Array graph');
    const commands = list.items.map((item) => {
      if (!isObjectGraph(item) || item.__class !== 'RPG::MoveCommand') throw new Error('RGSS oracle move route entries must be RPG::MoveCommand graphs');
      const parameters = item.ivars['@parameters'];
      if (!isArrayGraph(parameters)) throw new Error('RGSS oracle move command @parameters must be an Array graph');
      return [String(objectNumber(item.ivars, '@code')), ...parameters.items.map((parameter) => encodedBase64(encode(parameter)))].join(':');
    });
    return `o:moveRoute:${ivars['@repeat'] === true ? 't' : 'f'}:${ivars['@skippable'] === true ? 't' : 'f'}:${ivars['@wait'] === true ? 't' : 'f'}:${commands.join(';')}`;
  }
  throw new Error(`RGSS oracle does not support object parameter class ${className}`);
}

function encode(value: unknown): string {
  if (value === null) return 'n';
  if (value === true) return 't';
  if (value === false) return 'f';
  if (typeof value === 'number' && Number.isInteger(value)) return `i:${value}`;
  if (typeof value === 'string') return `s:${Buffer.from(value, 'utf8').toString('base64')}`;
  if (Array.isArray(value)) return `a:${value.map(encode).join(',')}`;
  if (isSymbolGraph(value)) return `y:${encodedBase64(value.__symbol)}`;
  if (isObjectGraph(value)) return encodeObject(value);
  throw new Error(`RGSS oracle cases support only primitive, array, and known object parameters, received ${typeof value}`);
}

function writeCases(cases: readonly OracleCase[]): void {
  const rows = cases.flatMap((testCase) => exportedPipeline(testCase.commands).map((command) => [
    testCase.id,
    testCase.context ?? 'map',
    testCase.pumps === undefined || testCase.pumps.length === 0 ? 'none' : testCase.pumps.join(','),
    String(command.code),
    String(command.indent),
    ...command.parameters.map(encode)
  ].join('\t')));
  writeFileSync(casesPath, `${rows.join('\n')}\n`, 'utf8');
}

function provision(): void {
  const result = spawnSync('ruby', [provisioner], { cwd: process.cwd(), encoding: 'utf8', timeout: 30_000 });
  if (result.error !== undefined || result.status !== 0) {
    throw new Error(`RGSS oracle provisioning failed: ${result.error?.message ?? result.stderr}`);
  }
}

function runOracle(): OracleResponse {
  rmSync(resultsPath, { force: true });
  const result = spawnSync(gamePath, [], { cwd: testbed, encoding: 'utf8', timeout: 30_000, windowsHide: true });
  if (result.error !== undefined || result.status !== 0) {
    throw new Error(`RGSS oracle Game.exe failed or timed out: ${result.error?.message ?? result.stderr}`);
  }
  const payload: unknown = JSON.parse(readFileSync(resultsPath, 'utf8'));
  if (!isOracleResponse(payload)) throw new Error('RGSS oracle returned malformed JSON');
  return payload;
}

function isOracleResponse(value: unknown): value is OracleResponse {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function resultFor(response: OracleResponse, id: string): OracleResult {
  if (response.harnessError !== undefined) {
    throw new Error(`RGSS oracle harness error: ${response.harnessError.class}: ${response.harnessError.message}`);
  }
  const result = response.results?.find((entry) => entry.id === id);
  if (result === undefined) throw new Error(`RGSS oracle did not report case ${id}`);
  if (result.error !== null) throw new Error(`RGSS oracle case ${id} errored: ${result.error.class}: ${result.error.message}`);
  if (result.snapshot === null) throw new Error(`RGSS oracle case ${id} returned no snapshot`);
  return result;
}

function available(): boolean {
  return existsSync(sourceGamePath) && existsSync(provisioner);
}

function baseline(overrides: OracleSnapshotOverrides = {}): OracleSnapshot {
  const {
    system: systemOverrides,
    timer: timerOverrides,
    player: playerOverrides,
    actor: actorOverrides,
    map: mapOverrides,
    audio: audioOverrides,
    screen: screenOverrides,
    scene: sceneOverrides,
    ...topLevelOverrides
  } = overrides;
  const system = { saveDisabled: false, menuDisabled: false, encounterDisabled: false, formationDisabled: false };
  const timer = { working: false, seconds: 0 };
  const player = { transparent: false, followersVisible: true, direction: 2, x: 0, y: 0, mapId: 1 };
  const actor = {
    hp: 562,
    mp: 41,
    level: 1,
    exp: 0,
    name: '艾里克',
    nickname: '银之死神',
    classId: 1,
    states: Array(5).fill(false),
    skills: Array(5).fill(false),
    paramPlus: [0, 0, 15, 3, 0, 0, 0, 0],
    equips: [1, 46, null, 1, null],
    characterName: 'Actor4',
    characterIndex: 0,
    faceName: 'Actor4',
    faceIndex: 0
  };
  const map = { nameDisplay: true, tilesetId: 1, parallaxName: '', battleback1Name: null, battleback2Name: null };
  const audio = {
    bgm: { name: '', volume: 100, pitch: 100 },
    bgs: { name: '', volume: 100, pitch: 100 }
  };
  const screen = { tone: [0, 0, 0, 0], shake: 0, flashDuration: 0, weatherType: 'none', weatherPower: 0 };
  const scene = { className: '', stackDepth: 0, shopGoods: null, shopPurchaseOnly: null, nameInputActorId: null, nameInputMaxChar: null };
  return {
    switches: Array(20).fill(false),
    variables: Array(20).fill(0),
    gold: 0,
    selfSwitches: Array(4).fill(false),
    items: Array(5).fill(0),
    weapons: Array(5).fill(0),
    armors: Array(5).fill(0),
    partyMembers: [],
    troop: [],
    terminated: true,
    battleAborting: false,
    battleActionForced: false,
    ...topLevelOverrides,
    system: { ...system, ...(systemOverrides ?? {}) },
    timer: { ...timer, ...(timerOverrides ?? {}) },
    player: { ...player, ...(playerOverrides ?? {}) },
    actor: { ...actor, ...(actorOverrides ?? {}) },
    map: { ...map, ...(mapOverrides ?? {}) },
    audio: { ...audio, ...(audioOverrides ?? {}) },
    screen: { ...screen, ...(screenOverrides ?? {}) },
    scene: { ...scene, ...(sceneOverrides ?? {}) }
  };
}

function requireResponse(response: OracleResponse | null): OracleResponse {
  if (response === null) throw new Error('RGSS oracle batch did not run');
  return response;
}

function caseAt(cases: readonly OracleCase[], index: number): OracleCase {
  const testCase = cases[index];
  if (testCase === undefined) throw new Error(`RGSS oracle case index ${index} is missing`);
  return testCase;
}

function expectCases(response: OracleResponse | null, cases: readonly OracleCase[], indexes: readonly number[]): void {
  const oracleResponse = requireResponse(response);
  for (const index of indexes) {
    const testCase = caseAt(cases, index);
    expect(resultFor(oracleResponse, testCase.id).snapshot).toEqual(testCase.expected);
  }
}

describe('RGSS oracle event-command behavior', () => {
  const cases: readonly OracleCase[] = [
    {
      id: 'control-switches-and-variables',
      commands: [
        { code: 121, indent: 0, parameters: [3, 5, 0] },
        { code: 122, indent: 0, parameters: [1, 1, 0, 0, 7] },
        { code: 122, indent: 0, parameters: [2, 2, 0, 0, 5] },
        { code: 122, indent: 0, parameters: [1, 1, 1, 1, 2] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({
        switches: [false, false, true, true, true, ...Array(15).fill(false)],
        variables: [12, 5, ...Array(18).fill(0)]
      })
    },
    {
      id: 'self-switch-and-inventory',
      commands: [
        { code: 123, indent: 0, parameters: ['C', 0] },
        { code: 126, indent: 0, parameters: [2, 0, 0, 3] },
        { code: 127, indent: 0, parameters: [3, 0, 0, 2, false] },
        { code: 128, indent: 0, parameters: [4, 0, 0, 1, false] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({
        selfSwitches: [false, false, true, false],
        items: [0, 3, 0, 0, 0],
        weapons: [0, 0, 2, 0, 0],
        armors: [0, 0, 0, 1, 0]
      })
    },
    {
      id: 'change-gold-and-party-members',
      commands: [
        { code: 125, indent: 0, parameters: [0, 0, 50] },
        { code: 125, indent: 0, parameters: [1, 0, 20] },
        { code: 129, indent: 0, parameters: [1, 0, false] },
        { code: 129, indent: 0, parameters: [1, 1, false] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({ gold: 30 })
    },
    {
      id: 'control-timer-start',
      commands: [{ code: 124, indent: 0, parameters: [0, 12] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({ timer: { working: true, seconds: 12 } })
    },
    {
      id: 'control-timer-stop',
      commands: [{ code: 124, indent: 0, parameters: [1] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline()
    },
    {
      id: 'system-player-and-map-flags',
      commands: [
        { code: 134, indent: 0, parameters: [0] },
        { code: 135, indent: 0, parameters: [0] },
        { code: 136, indent: 0, parameters: [0] },
        { code: 137, indent: 0, parameters: [0] },
        { code: 211, indent: 0, parameters: [0] },
        { code: 216, indent: 0, parameters: [1] },
        { code: 281, indent: 0, parameters: [1] },
        { code: 282, indent: 0, parameters: [2] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({
        system: { saveDisabled: true, menuDisabled: true, encounterDisabled: true, formationDisabled: true },
        player: { transparent: true, followersVisible: false, direction: 2, x: 0, y: 0 },
        map: { nameDisplay: false, tilesetId: 2 }
      })
    },
    {
      id: 'if-then-branch',
      commands: [
        { code: 121, indent: 0, parameters: [1, 1, 0] },
        { code: 111, indent: 0, parameters: [0, 1, 0] },
        { code: 121, indent: 1, parameters: [2, 2, 0] },
        { code: 411, indent: 0, parameters: [] },
        { code: 121, indent: 1, parameters: [3, 3, 0] },
        { code: 412, indent: 0, parameters: [] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({ switches: [true, true, false, ...Array(17).fill(false)] })
    },
    {
      id: 'if-else-branch',
      commands: [
        { code: 111, indent: 0, parameters: [0, 1, 0] },
        { code: 121, indent: 1, parameters: [2, 2, 0] },
        { code: 411, indent: 0, parameters: [] },
        { code: 121, indent: 1, parameters: [3, 3, 0] },
        { code: 412, indent: 0, parameters: [] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({ switches: [false, false, true, ...Array(17).fill(false)] })
    },
    {
      id: 'loop-break',
      commands: [
        { code: 112, indent: 0, parameters: [] },
        { code: 121, indent: 1, parameters: [4, 4, 0] },
        { code: 113, indent: 1, parameters: [] },
        { code: 413, indent: 0, parameters: [] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({ switches: [false, false, false, true, ...Array(16).fill(false)] })
    },
    {
      id: 'choice-1',
      pumps: ['choice:1'],
      commands: [
        { code: 102, indent: 0, parameters: [['First', 'Second'], 0] },
        { code: 402, indent: 0, parameters: [0, 'First'] },
        { code: 121, indent: 1, parameters: [5, 5, 0] },
        { code: 402, indent: 0, parameters: [1, 'Second'] },
        { code: 121, indent: 1, parameters: [6, 6, 0] },
        { code: 403, indent: 0, parameters: [] },
        { code: 121, indent: 1, parameters: [7, 7, 0] },
        { code: 404, indent: 0, parameters: [] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({ switches: [false, false, false, false, false, true, ...Array(14).fill(false)] })
    },
    {
      id: 'bare-battle-processing',
      commands: [{ code: 301, indent: 0, parameters: [0, 1, false, false] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({
        // Battle Processing pushes Scene_Battle, so the scene snapshot is not
        // the default empty one. The engine confirms className/stackDepth here.
        scene: { className: 'Scene_Battle', stackDepth: 1 },
        troop: [
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 },
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 }
        ]
      })
    },
    {
      id: 'scene-shop-processing',
      commands: [
        { code: 302, indent: 0, parameters: [0, 1, 0, 0, false] },
        { code: 605, indent: 0, parameters: [0, 2, 0, 0] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({
        scene: {
          className: 'Scene_Shop',
          stackDepth: 1,
          shopGoods: [[0, 1, 0, 0, false], [0, 2, 0, 0]],
          shopPurchaseOnly: false
        }
      })
    },
    {
      id: 'scene-name-input',
      commands: [{ code: 303, indent: 0, parameters: [1, 8] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({ scene: { className: 'Scene_Name', stackDepth: 1, nameInputActorId: 1, nameInputMaxChar: 8 } })
    },
    // Scene-opening commands share one shape, so drive them from a table. The
    // tuple type must be explicit: a bare array literal widens `code` to
    // `string | number`, which is not assignable to `RmvaEventCommand['code']`.
    ...([
      [351, 'Scene_Menu', 1],
      [352, 'Scene_Save', 1],
      [353, 'Scene_Gameover', 0],
      [354, 'Scene_Title', 0]
    ] as readonly (readonly [number, string, number])[]).map(([code, className, stackDepth]) => ({
      id: `scene-${code}`,
      commands: [{ code, indent: 0, parameters: [] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({ scene: { className, stackDepth } })
    })),
    {
      id: 'non-scene-isolation-after-scene',
      commands: [{ code: 0, indent: 0, parameters: [] }],
      expected: baseline()
    },
    {
      id: 'play-bgm-object',
      commands: [{ code: 241, indent: 0, parameters: [audioGraph('RPG::BGM', 'Battle1', 90, 100)] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({ audio: { bgm: { name: 'Battle1', volume: 90, pitch: 100 }, bgs: { name: '', volume: 100, pitch: 100 } } })
    },
    {
      id: 'play-bgs-object',
      commands: [{ code: 245, indent: 0, parameters: [audioGraph('RPG::BGS', 'Wind', 75, 110)] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({ audio: { bgm: { name: '', volume: 100, pitch: 100 }, bgs: { name: 'Wind', volume: 75, pitch: 110 } } })
    },
    {
      id: 'tint-screen-object',
      commands: [{ code: 223, indent: 0, parameters: [toneGraph(34, -34, 68, 0), 0, false] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({ screen: { tone: [34, -34, 68, 0], shake: 0, flashDuration: 0 } })
    },
    {
      id: 'move-route-player-object',
      pumps: ['move-route'],
      commands: [{ code: 205, indent: 0, parameters: [-1, moveRouteGraph()] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({ player: { transparent: false, followersVisible: true, direction: 6, x: 0, y: 0 } })
    },
    {
      id: 'screen-flash-and-shake',
      pumps: ['screen'],
      commands: [
        { code: 224, indent: 0, parameters: [{ __class: 'Color', ivars: { '@red': 1, '@green': 2, '@blue': 3, '@alpha': 4 } }, 12, false] },
        { code: 225, indent: 0, parameters: [6, 7, 8] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({ screen: { tone: [0, 0, 0, 0], shake: 4.2, flashDuration: 11 } })
    },
    {
      id: 'actor-stat-and-parameter-changes',
      commands: [
        { code: 311, indent: 0, parameters: [0, 1, 1, 0, 50, false] },
        { code: 312, indent: 0, parameters: [0, 1, 1, 0, 20] },
        { code: 315, indent: 0, parameters: [0, 1, 0, 0, 100, false] },
        { code: 316, indent: 0, parameters: [0, 1, 0, 0, 2, false] },
        { code: 317, indent: 0, parameters: [0, 1, 2, 0, 0, 10] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({
        actor: {
          ...baseline().actor,
          hp: 512,
          mp: 21,
          level: 4,
          exp: 366,
          paramPlus: [0, 0, 25, 3, 0, 0, 0, 0]
        }
      })
    },
    {
      id: 'actor-recovery-state-and-skill-changes',
      commands: [
        { code: 311, indent: 0, parameters: [0, 1, 1, 0, 50, false] },
        { code: 312, indent: 0, parameters: [0, 1, 1, 0, 10] },
        { code: 314, indent: 0, parameters: [0, 1] },
        { code: 313, indent: 0, parameters: [0, 1, 0, 1] },
        { code: 318, indent: 0, parameters: [0, 1, 0, 1] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({
        actor: {
          ...baseline().actor,
          hp: 0,
          states: [true, false, false, false, false],
          skills: [true, false, false, false, false]
        }
      })
    },
    {
      id: 'actor-equipment-and-identity-changes',
      commands: [
        { code: 319, indent: 0, parameters: [1, 0, 0] },
        { code: 320, indent: 0, parameters: [1, 'NewName'] },
        { code: 322, indent: 0, parameters: [1, 'ActorX', 3, 'FaceX', 4] },
        { code: 324, indent: 0, parameters: [1, 'NickX'] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({
        weapons: [1, 0, 0, 0, 0],
        actor: {
          ...baseline().actor,
          name: 'NewName',
          nickname: 'NickX',
          equips: [null, 46, null, 1, null],
          paramPlus: [0, 0, 0, 3, 0, 0, 0, 0],
          characterName: 'ActorX',
          characterIndex: 3,
          faceName: 'FaceX',
          faceIndex: 4
        }
      })
    },
    {
      id: 'actor-class-change',
      commands: [{ code: 321, indent: 0, parameters: [1, 2] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({
        weapons: [1, 0, 0, 0, 0],
        actor: {
          ...baseline().actor,
          classId: 2,
          equips: [null, null, null, 1, null],
          paramPlus: [0, 0, 0, 1, 0, 0, 0, 0]
        }
      })
    },
    {
      id: 'map-screen-and-location-changes',
      commands: [
        { code: 236, indent: 0, parameters: [{ __symbol: 'rain' }, 5, 0, false] },
        { code: 283, indent: 0, parameters: ['BackOne', 'BackTwo'] },
        { code: 284, indent: 0, parameters: ['Mountains', true, false, 0, 0] },
        { code: 285, indent: 0, parameters: [7, 2, 0, 0, 0] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({
        variables: [0, 0, 0, 0, 0, 0, 2048, ...Array(13).fill(0)],
        map: { nameDisplay: true, tilesetId: 1, parallaxName: 'Mountains', battleback1Name: 'BackOne', battleback2Name: 'BackTwo' },
        screen: { tone: [0, 0, 0, 0], shake: 0, flashDuration: 0, weatherType: 'rain', weatherPower: 5 }
      })
    },
    {
      id: 'transfer-player-applied',
      pumps: ['transfer'],
      commands: [{ code: 201, indent: 0, parameters: [0, 1, 5, 7, 6, 0] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({ player: { transparent: false, followersVisible: true, direction: 6, x: 5, y: 7, mapId: 1 } })
    },
    {
      id: 'battle-enemy-hp-increase-and-decrease',
      context: 'battle:1',
      commands: [
        { code: 331, indent: 0, parameters: [0, 1, 0, 50, false] },
        { code: 331, indent: 0, parameters: [0, 0, 0, 25, false] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({
        troop: [
          { enemyId: 1, hp: 75, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 },
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 }
        ]
      })
    },
    {
      id: 'battle-enemy-hp-knockout-flags',
      context: 'battle:1',
      commands: [
        { code: 331, indent: 0, parameters: [0, 1, 0, 200, false] },
        { code: 331, indent: 0, parameters: [1, 1, 0, 200, true] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({
        troop: [
          { enemyId: 1, hp: 1, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 },
          { enemyId: 1, hp: 0, mp: 0, alive: false, hidden: false, states: [true, false, false, false, false], animationId: 0 }
        ]
      })
    },
    {
      id: 'battle-enemy-mp',
      context: 'battle:1',
      commands: [
        { code: 336, indent: 0, parameters: [0, 6] },
        { code: 334, indent: 0, parameters: [0] },
        { code: 332, indent: 0, parameters: [0, 1, 0, 10] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({
        troop: [
          { enemyId: 6, hp: 350, mp: 50, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 },
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 }
        ]
      })
    },
    {
      id: 'battle-enemy-state-add-and-remove',
      context: 'battle:1',
      commands: [
        { code: 333, indent: 0, parameters: [0, 0, 1] },
        { code: 333, indent: 0, parameters: [1, 0, 2] },
        { code: 333, indent: 0, parameters: [1, 1, 2] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({
        troop: [
          { enemyId: 1, hp: 0, mp: 0, alive: false, hidden: false, states: [true, false, false, false, false], animationId: 0 },
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 }
        ]
      })
    },
    {
      id: 'battle-enemy-recover-all',
      context: 'battle:1',
      commands: [
        { code: 331, indent: 0, parameters: [0, 1, 0, 50, false] },
        { code: 333, indent: 0, parameters: [0, 0, 2] },
        { code: 334, indent: 0, parameters: [0] },
        { code: 0, indent: 0, parameters: [] }
      ],
      expected: baseline({
        troop: [
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 },
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 }
        ]
      })
    },
    {
      id: 'battle-enemy-appear',
      context: 'battle:1:hide0',
      commands: [{ code: 335, indent: 0, parameters: [0] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({
        troop: [
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 },
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 }
        ]
      })
    },
    {
      id: 'battle-enemy-transform',
      context: 'battle:1',
      commands: [{ code: 336, indent: 0, parameters: [0, 2] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({
        troop: [
          { enemyId: 2, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 },
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 }
        ]
      })
    },
    {
      id: 'battle-show-animation',
      context: 'battle:1',
      commands: [{ code: 337, indent: 0, parameters: [0, 1] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({
        troop: [
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 1 },
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 }
        ]
      })
    },
    {
      id: 'battle-abort',
      context: 'battle:1',
      commands: [{ code: 340, indent: 0, parameters: [] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({
        troop: [
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 },
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 }
        ],
        battleAborting: true
      })
    },
    {
      id: 'battle-force-action',
      context: 'battle:1:force',
      commands: [{ code: 339, indent: 0, parameters: [0, 0, 1, -1] }, { code: 0, indent: 0, parameters: [] }],
      expected: baseline({
        troop: [
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 },
          { enemyId: 1, hp: 100, mp: 0, alive: true, hidden: false, states: Array(5).fill(false), animationId: 0 }
        ],
        // Force Action only takes effect while the party is in battle, so this
        // case sets @in_battle. The interpreter then waits for the battle to
        // consume the forced action instead of running to completion.
        terminated: false,
        battleActionForced: true
      })
    },
    {
      id: 'non-battle-isolation-after-battle',
      commands: [{ code: 0, indent: 0, parameters: [] }],
      expected: baseline()
    }
  ];

  let response: OracleResponse | null = null;

  it.skipIf(!available())('executes all pipeline-exported command lists in one official-interpreter batch', () => {
    provision();
    expect(existsSync(gamePath), 'provisioning must create a runnable testbed').toBe(true);
    writeCases(cases);
    response = runOracle();
  });

  it.skipIf(!available())('observes switch and variable command behavior', () => {
    expectCases(response, cases, [0]);
  });

  it.skipIf(!available())('observes self-switch and party inventory behavior', () => {
    expectCases(response, cases, [1]);
  });

  it.skipIf(!available())('observes gold, party member, and timer behavior', () => {
    expectCases(response, cases, [2, 3, 4]);
  });

  it.skipIf(!available())('observes system, player, follower, and map flags', () => {
    expectCases(response, cases, [5]);
  });

  it.skipIf(!available())('executes both conditional branches and a broken loop', () => {
    expectCases(response, cases, [6, 7, 8]);
  });

  it.skipIf(!available())('drives Show Choices and accepts bare Battle Processing', () => {
    expectCases(response, cases, [9, 10]);
  });

  it.skipIf(!available())('opens scenes and clears scene state before the following non-scene case', () => {
    expectCases(response, cases, [11, 12, 13, 14, 15, 16, 17]);
  });

  it.skipIf(!available())('observes audio and screen object parameters through the real pipeline', () => {
    expectCases(response, cases, [18, 19, 20, 22]);
  });

  it.skipIf(!available())('pumps a player move route reconstructed from nested RGSS objects', () => {
    expectCases(response, cases, [21]);
  });

  it.skipIf(!available())('observes actor stat, recovery, state, skill, equipment, and identity behavior', () => {
    expectCases(response, cases, [23, 24, 25, 26]);
  });

  it.skipIf(!available())('observes map, screen, location, and applied transfer behavior', () => {
    expectCases(response, cases, [27, 28]);
  });

  it.skipIf(!available())('observes battle-only commands through isolated battle context', () => {
    expectCases(response, cases, [29, 30, 31, 32, 33, 34, 35, 36, 37, 38]);
  });

  it.skipIf(available())('explains how to enable the local RGSS oracle', () => {
    console.info('SKIP RGSS oracle: set RMVA_TEST_PROJECT to a complete RMVA project containing Game.exe. The testbed is provisioned automatically and is never committed.');
  });
});
