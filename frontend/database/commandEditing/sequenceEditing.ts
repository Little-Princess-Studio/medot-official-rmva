import type { RmvaEventCommand } from '../../eventCommands';
import { parseCommandTree, flattenCommandTree, type CommandTreeNode } from '../eventTree';

export function editCommand(command: RmvaEventCommand, parameters: unknown[]): RmvaEventCommand {
  return { ...command, parameters, ...(command.opaque !== undefined ? { opaque: JSON.stringify(parameters) } : {}) };
}

/** Changes only the selected command run. Other origin commands remain intact. */
export function replaceCommandRun(
  commands: readonly RmvaEventCommand[], index: number, parameters: unknown[],
  multiline?: string, choices?: readonly { text: string; originalIndex: number | null }[], goods?: readonly unknown[][]
): RmvaEventCommand[] {
  const result = [...commands];
  const original = commands[index];
  if (choices && original.code === 102) {
    const tree = parseCommandTree(commands);
    const visit = (siblings: CommandTreeNode[]): boolean => {
      const location = siblings.findIndex(node => node.command === original);
      if (location === -1) return siblings.some(node => visit(node.children));
      let end = location + 1;
      while (end < siblings.length && siblings[end].command.code !== 404) end++;
      if (end === siblings.length) throw new Error('Choice branch has no end marker');
      const previous = siblings.slice(location + 1, end);
      const branches = previous.filter(node => node.command.code === 402);
      const cancel = previous.find(node => node.command.code === 403);
      const updated: CommandTreeNode[] = [{ command: editCommand(original, [choices.map(choice => choice.text), parameters[1]]), children: [] }];
      choices.forEach((choice, choiceIndex) => {
        const old = choice.originalIndex === null ? undefined : branches[choice.originalIndex];
        updated.push({ command: editCommand(old?.command ?? { code: 402, indent: original.indent, parameters: [] }, [choiceIndex, choice.text]), children: old?.children ?? [] });
      });
      if (parameters[1] === 5) updated.push(cancel ?? { command: { code: 403, indent: original.indent, parameters: [] }, children: [] });
      updated.push(siblings[end]);
      siblings.splice(location, end - location + 1, ...updated);
      return true;
    };
    visit(tree);
    return flattenCommandTree(tree);
  }
  result[index] = editCommand(original, parameters);
  if (original.code === 301 && (parameters[2] !== original.parameters[2] || parameters[3] !== original.parameters[3])) {
    let end = index + 1;
    while (end < result.length && !(result[end].code === 604 && result[end].indent === original.indent)) end++;
    if (end === result.length) throw new Error('Battle branch has no end marker');
    for (const [parameter, marker] of [[2,602],[3,603]]) {
      const position = result.findIndex((entry,i) => i > index && i < end && entry.indent === original.indent && entry.code === marker);
      if (parameters[parameter] === true && position === -1) {
        result.splice(end,0,{code:marker,indent:original.indent,parameters:[]});end++;
      } else if (parameters[parameter] === false && position !== -1) {
        let stop = position + 1;while(stop < end && result[stop].indent > original.indent)stop++;
        end -= stop-position;result.splice(position,stop-position);
      }
    }
  }
  if (multiline !== undefined && [101, 105, 108].includes(original.code)) {
    const code = original.code === 101 ? 401 : original.code === 105 ? 405 : 408;
    let end = index + 1;
    while (commands[end]?.code === code && commands[end]?.indent === original.indent) end++;
    const lines = multiline.split('\n');
    if (original.code === 108) {
      result[index] = editCommand(original, [lines.shift() ?? '']);
    }
    result.splice(index + 1, end - index - 1, ...lines.map((line, lineIndex) => editCommand(commands[index + 1 + lineIndex] ?? { code, indent: original.indent, parameters: [] }, [line])));
  }
  if (original.code === 205 && parameters[1] !== original.parameters[1]) {
    const route = parameters[1];
    if (route && typeof route === 'object' && 'ivars' in route && route.ivars && typeof route.ivars === 'object' && '@list' in route.ivars) {
      const list = route.ivars['@list'];
      const items = list && typeof list === 'object' && 'items' in list && Array.isArray(list.items) ? list.items : [];
      let end = index + 1;
      while (commands[end]?.code === 505 && commands[end]?.indent === original.indent) end++;
      result.splice(index + 1, end - index - 1, ...items.filter(item => item && typeof item === 'object' && 'ivars' in item && item.ivars && typeof item.ivars === 'object' && '@code' in item.ivars && item.ivars['@code'] !== 0).map((item, lineIndex) => editCommand(commands[index + 1 + lineIndex] ?? { code: 505, indent: original.indent, parameters: [] }, [item])));
    }
  }
  if (goods && original.code === 302) {
    if (!goods.length) throw new Error('The shop needs at least one item');
    let end = index + 1;
    while (commands[end]?.code === 605 && commands[end]?.indent === original.indent) end++;
    result[index] = editCommand(original, [...goods[0], parameters[4]]);
    result.splice(index + 1, end - index - 1, ...goods.slice(1).map((good, lineIndex) => editCommand(commands[index + 1 + lineIndex] ?? { code: 605, indent: original.indent, parameters: [] }, [...good])));
  }
  return result;
}

export function commandOwner(commands: readonly RmvaEventCommand[], index: number): number {
  const code = commands[index].code;
  const owner = new Map([[401, 101], [405, 105], [408, 108], [505, 205], [605, 302], [655, 355], [402, 102], [403, 102], [404, 102], [411,111], [412,111], [413,112], [601,301], [602,301], [603,301], [604,301]]).get(code);
  if (owner === undefined) return index;
  const indent = commands[index].indent;
  for (let candidate = index - 1; candidate >= 0; candidate--) {
    if (commands[candidate].indent < indent) break;
    if (commands[candidate].indent === indent && commands[candidate].code === owner) return candidate;
  }
  return index;
}

/** Structural headers and their bodies/markers are one copy/delete unit. */
export function commandRange(commands: readonly RmvaEventCommand[], index: number): { start: number; end: number } {
  const start = commandOwner(commands, index);
  const command = commands[start];
  const terminator = new Map([[111,412],[112,413],[102,404],[301,604]]).get(command.code);
  let end = start + 1;
  if (terminator !== undefined) {
    while (end < commands.length) {
      if (commands[end].indent === command.indent && commands[end].code === terminator) return { start, end: end + 1 };
      end++;
    }
  } else {
    const continuation = new Map([[101,401],[105,405],[108,408],[205,505],[302,605],[355,655]]).get(command.code);
    while (end < commands.length && commands[end].indent === command.indent && commands[end].code === continuation) end++;
  }
  return { start, end };
}

/** Give the duplicated Marshal objects fresh ids while retaining external references. */
export function duplicateCommandRange(commands: readonly RmvaEventCommand[], index: number): RmvaEventCommand[] {
  const { start, end } = commandRange(commands, index);
  const copied: RmvaEventCommand[] = JSON.parse(JSON.stringify(commands.slice(start,end)));
  let maximum = 0;
  const ids = new Map<number,number>();
  const walk = (value: unknown, visit: (record: Record<string,unknown>) => void): void => {
    if (Array.isArray(value)) { value.forEach(entry => walk(entry,visit)); return; }
    if (!value || typeof value !== 'object') return;
    const record: Record<string,unknown> = Object.fromEntries(Object.entries(value));
    visit(record);
    Object.assign(value,record);
    Object.values(record).forEach(entry => walk(entry,visit));
  };
  walk(JSON.parse(JSON.stringify(commands)), record => { if (typeof record.__id === 'number') maximum = Math.max(maximum,record.__id); });
  walk(copied, record => { if (typeof record.__id === 'number' && !ids.has(record.__id)) ids.set(record.__id,++maximum); });
  walk(copied, record => {
    if (typeof record.__id === 'number') record.__id = ids.get(record.__id);
    if (typeof record.__ref === 'number' && ids.has(record.__ref)) record.__ref = ids.get(record.__ref);
  });
  for (const command of copied) if (command.opaque !== undefined) command.opaque = JSON.stringify(command.parameters);
  return [...commands.slice(0,end),...copied,...commands.slice(end)];
}
