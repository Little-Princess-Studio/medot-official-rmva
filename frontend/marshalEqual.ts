// Semantic comparison for JSON object-graphs emitted by `parse_rvdata2`.
// Object ivar order and graph IDs are insignificant; hashes are unordered and
// floating-point values use a configurable absolute tolerance.

export interface MarshalEqualOptions {
  readonly floatTol?: number;
}

const DEFAULT_FLOAT_TOL = 1e-9;

type GraphRecord = Record<string, unknown>;
type GraphContainer = GraphRecord & { readonly __id?: number };
type CompareContext = {
  readonly idsA: ReadonlyMap<number, GraphContainer>;
  readonly idsB: ReadonlyMap<number, GraphContainer>;
  readonly floatTol: number;
  readonly visited: Set<string>;
};

function isRecord(value: unknown): value is GraphRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRef(value: unknown): value is GraphRecord & { readonly __ref: number } {
  return isRecord(value) && typeof value['__ref'] === 'number';
}

function isArrayNode(value: unknown): value is GraphRecord & { readonly items: readonly unknown[] } {
  return isRecord(value) && value['__class'] === 'Array' && Array.isArray(value['items']);
}

function isHashNode(value: unknown): value is GraphRecord & { readonly entries: readonly unknown[] } {
  return isRecord(value) && value['__class'] === 'Hash' && Array.isArray(value['entries']);
}

function isObjectNode(value: unknown): value is GraphRecord & { readonly __class: string; readonly ivars: GraphRecord } {
  return isRecord(value) && typeof value['__class'] === 'string' && isRecord(value['ivars']);
}

function buildIdMap(root: unknown): ReadonlyMap<number, GraphContainer> {
  const result = new Map<number, GraphContainer>();
  const pending: unknown[] = [root];
  while (pending.length > 0) {
    const node = pending.pop();
    if (!isRecord(node)) continue;
    const id = node['__id'];
    if (typeof id === 'number') {
      if (result.has(id)) continue;
      result.set(id, node);
    }
    if (isArrayNode(node)) pending.push(...node.items);
    else if (isHashNode(node)) {
      for (const entry of node.entries) {
        const pair = entryPair(entry);
        if (pair !== undefined) pending.push(...pair);
      }
    } else if (isObjectNode(node)) pending.push(...Object.values(node.ivars));
  }
  return result;
}

function dereference(value: unknown, ids: ReadonlyMap<number, GraphContainer>): unknown {
  let current = value;
  const seen = new Set<number>();
  while (isRef(current)) {
    if (seen.has(current.__ref)) return current;
    seen.add(current.__ref);
    const resolved = ids.get(current.__ref);
    if (resolved === undefined) return current;
    current = resolved;
  }
  return current;
}

function numbersEqual(left: number, right: number, tolerance: number): boolean {
  if (Number.isInteger(left) && Number.isInteger(right)) return left === right;
  if (Number.isNaN(left) || Number.isNaN(right)) return Number.isNaN(left) && Number.isNaN(right);
  return Math.abs(left - right) <= tolerance;
}

function childPath(path: string, child: string): string {
  return path.length === 0 ? child : `${path}.${child}`;
}

function entryPair(value: unknown): readonly [unknown, unknown] | undefined {
  return Array.isArray(value) && value.length === 2 ? [value[0], value[1]] : undefined;
}

function hashKeyPath(key: unknown, index: number): string {
  if (typeof key === 'string' || typeof key === 'number') return `[${JSON.stringify(key)}]`;
  if (isRecord(key) && typeof key['__symbol'] === 'string') return `[:${key['__symbol']}]`;
  return `[${index}]`;
}

function compareRecords(left: GraphRecord, right: GraphRecord, path: string, context: CompareContext): string[] {
  const keys = new Set([
    ...Object.keys(left).filter((key) => key !== '__id'),
    ...Object.keys(right).filter((key) => key !== '__id')
  ]);
  return [...keys].sort().flatMap((key) => {
    const nextPath = childPath(path, key);
    if (!(key in left) || !(key in right)) return [nextPath];
    return compareValue(left[key], right[key], nextPath, context);
  });
}

function compareHashes(
  leftEntries: readonly unknown[],
  rightEntries: readonly unknown[],
  path: string,
  context: CompareContext
): string[] {
  const used = new Set<number>();
  const differences: string[] = [];
  leftEntries.forEach((leftEntry, leftIndex) => {
    const leftPair = entryPair(leftEntry);
    if (leftPair === undefined) {
      differences.push(`${path}[${leftIndex}]`);
      return;
    }
    const matchIndex = rightEntries.findIndex((rightEntry, rightIndex) => {
      if (used.has(rightIndex)) return false;
      const rightPair = entryPair(rightEntry);
      if (rightPair === undefined) return false;
      return compareValue(leftPair[0], rightPair[0], '', { ...context, visited: new Set(context.visited) }).length === 0;
    });
    const entryPath = `${path}${hashKeyPath(leftPair[0], leftIndex)}`;
    if (matchIndex < 0) {
      differences.push(entryPath);
      return;
    }
    used.add(matchIndex);
    const rightPair = entryPair(rightEntries[matchIndex]);
    if (rightPair === undefined) {
      differences.push(entryPath);
      return;
    }
    differences.push(...compareValue(leftPair[1], rightPair[1], entryPath, context));
  });
  rightEntries.forEach((entry, index) => {
    if (used.has(index)) return;
    const pair = entryPair(entry);
    differences.push(`${path}${pair === undefined ? `[${index}]` : hashKeyPath(pair[0], index)}`);
  });
  return differences;
}

function compareValue(leftValue: unknown, rightValue: unknown, path: string, context: CompareContext): string[] {
  const left = dereference(leftValue, context.idsA);
  const right = dereference(rightValue, context.idsB);
  if (left === null || left === undefined || right === null || right === undefined) {
    return left === right || ((left === null || left === undefined) && (right === null || right === undefined)) ? [] : [path];
  }
  if (typeof left === 'number' || typeof right === 'number') {
    return typeof left === 'number' && typeof right === 'number' && numbersEqual(left, right, context.floatTol) ? [] : [path];
  }
  if (typeof left !== 'object' || typeof right !== 'object') return left === right ? [] : [path];
  if (!isRecord(left) || !isRecord(right)) return [path];

  const idA = left['__id'];
  const idB = right['__id'];
  if (typeof idA === 'number' && typeof idB === 'number') {
    const pair = `${idA}:${idB}`;
    if (context.visited.has(pair)) return [];
    context.visited.add(pair);
  }

  if ('__symbol' in left || '__symbol' in right) {
    return left['__symbol'] === right['__symbol'] ? [] : [path];
  }
  if ('__float' in left || '__float' in right) {
    return left['__float'] === right['__float'] ? [] : [path];
  }
  if (isArrayNode(left) || isArrayNode(right)) {
    if (!isArrayNode(left) || !isArrayNode(right)) return [path];
    const differences = left.items.flatMap((item, index) =>
      index < right.items.length ? compareValue(item, right.items[index], `${path}[${index}]`, context) : [`${path}[${index}]`]
    );
    for (let index = left.items.length; index < right.items.length; index += 1) differences.push(`${path}[${index}]`);
    return differences;
  }
  if (isHashNode(left) || isHashNode(right)) {
    if (!isHashNode(left) || !isHashNode(right)) return [path];
    return compareHashes(left.entries, right.entries, path, context);
  }
  if (isObjectNode(left) || isObjectNode(right)) {
    if (!isObjectNode(left) || !isObjectNode(right) || left.__class !== right.__class) return [path];
    const objectPath = path.length === 0 ? left.__class : path;
    return compareRecords(left.ivars, right.ivars, objectPath, context);
  }
  return compareRecords(left, right, path, context);
}

export function marshalDiff(left: unknown, right: unknown, options?: MarshalEqualOptions): string[] {
  const context: CompareContext = {
    idsA: buildIdMap(left),
    idsB: buildIdMap(right),
    floatTol: options?.floatTol ?? DEFAULT_FLOAT_TOL,
    visited: new Set<string>()
  };
  return [...new Set(compareValue(left, right, '', context))].sort();
}

export function marshalEqual(left: unknown, right: unknown, options?: MarshalEqualOptions): boolean {
  return marshalDiff(left, right, options).length === 0;
}
