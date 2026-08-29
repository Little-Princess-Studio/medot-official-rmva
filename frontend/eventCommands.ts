export interface JsonGraph {
  __class?: string;
  __id?: number;
  ivars?: Record<string, unknown>;
  items?: unknown[];
  [key: string]: unknown;
}

export interface RmvaEventCommand {
  code: number;
  indent: number;
  parameters: unknown[];
  opaque?: string;
  __rmvaGraph?: JsonGraph;
  __rmvaContinuations?: RmvaEventCommand[];
}

const EVENT_COMMAND_CLASS = 'RPG::EventCommand';
const ARRAY_CLASS = 'Array';
const SCRIPT_CODE = 355;
const SCRIPT_CONTINUATION_CODE = 655;
const OPAQUE_CODES = new Set([SCRIPT_CODE, 101, 401]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isJsonGraph(value: unknown): value is JsonGraph {
  return isRecord(value);
}

function graphItems(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isJsonGraph(value) && value.__class === ARRAY_CLASS && Array.isArray(value.items)) return value.items;
  return [];
}

function numberField(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function cloneParameters(parameters: unknown[]): unknown[] {
  return parameters.map((parameter) => parameter);
}

function firstParameter(command: RmvaEventCommand): unknown {
  return command.parameters[0] ?? '';
}

function commandFromGraph(graph: JsonGraph): RmvaEventCommand {
  const ivars = isRecord(graph.ivars) ? graph.ivars : {};
  const code = numberField(ivars['@code']);
  const indent = numberField(ivars['@indent']);
  const parameters = cloneParameters(graphItems(ivars['@parameters']));
  const command: RmvaEventCommand = {
    code,
    indent,
    parameters,
    __rmvaGraph: graph
  };

  if (!OPAQUE_CODES.has(code) && code !== SCRIPT_CONTINUATION_CODE) {
    command.opaque = JSON.stringify(parameters);
  }

  return command;
}

function groupScriptCommand(command: RmvaEventCommand, continuations: RmvaEventCommand[]): RmvaEventCommand {
  return {
    ...command,
    parameters: [[command, ...continuations].map((entry) => String(firstParameter(entry))).join('\n')],
    __rmvaContinuations: continuations
  };
}

function makeArrayGraph(items: unknown[]): JsonGraph {
  return {
    __class: ARRAY_CLASS,
    items
  };
}

function makeEventCommandGraph(command: RmvaEventCommand, code: number, parameters: unknown[]): JsonGraph {
  const base = command.__rmvaGraph;
  const next: JsonGraph = isJsonGraph(base) ? { ...base } : { __class: EVENT_COMMAND_CLASS };
  const ivars = isRecord(base?.ivars) ? { ...base.ivars } : {};
  const existingParameters = ivars['@parameters'];
  const parameterGraph = isJsonGraph(existingParameters) && existingParameters.__class === ARRAY_CLASS
    ? { ...existingParameters, items: cloneParameters(parameters) }
    : makeArrayGraph(cloneParameters(parameters));

  next.__class = EVENT_COMMAND_CLASS;
  next.ivars = {
    ...ivars,
    '@code': code,
    '@indent': command.indent,
    '@parameters': parameterGraph
  };
  return next;
}

function splitScriptCommand(command: RmvaEventCommand): JsonGraph[] {
  const script = typeof command.parameters[0] === 'string' ? command.parameters[0] : String(command.parameters[0] ?? '');
  const lines = script.split('\n');
  const continuations = command.__rmvaContinuations ?? [];
  const graphs = [makeEventCommandGraph(command, SCRIPT_CODE, [lines[0] ?? ''])];

  for (let index = 1; index < lines.length; index += 1) {
    const continuation = continuations[index - 1] ?? {
      code: SCRIPT_CONTINUATION_CODE,
      indent: command.indent,
      parameters: [lines[index] ?? '']
    };
    graphs.push(makeEventCommandGraph(continuation, SCRIPT_CONTINUATION_CODE, [lines[index] ?? '']));
  }

  return graphs;
}

function restoredOpaqueParameters(command: RmvaEventCommand): unknown[] {
  if (command.opaque === undefined) return cloneParameters(command.parameters);

  try {
    const parsed = JSON.parse(command.opaque) as unknown;
    if (Array.isArray(parsed)) return parsed;
  } catch {
    return cloneParameters(command.parameters);
  }

  return cloneParameters(command.parameters);
}

export function importEventCommands(pageListGraph: JsonGraph[]): RmvaEventCommand[] {
  const commands = pageListGraph.map((graph) => commandFromGraph(graph));
  const imported: RmvaEventCommand[] = [];
  let index = 0;

  while (index < commands.length) {
    const command = commands[index];
    if (command.code !== SCRIPT_CODE) {
      imported.push(command);
      index += 1;
      continue;
    }

    const continuations: RmvaEventCommand[] = [];
    let nextIndex = index + 1;
    while (nextIndex < commands.length) {
      const continuation = commands[nextIndex];
      if (continuation.code !== SCRIPT_CONTINUATION_CODE || continuation.indent !== command.indent) break;
      continuations.push(continuation);
      nextIndex += 1;
    }

    imported.push(groupScriptCommand(command, continuations));
    index = nextIndex;
  }

  return imported;
}

export function exportEventCommands(list: RmvaEventCommand[]): JsonGraph[] {
  return list.flatMap((command) => {
    if (command.code === SCRIPT_CODE) return splitScriptCommand(command);
    return [makeEventCommandGraph(command, command.code, restoredOpaqueParameters(command))];
  });
}
