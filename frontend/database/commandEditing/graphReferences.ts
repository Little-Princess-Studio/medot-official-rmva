/** Resolve Marshal references for selected edit drafts without mutating origin data. */
export function resolveCommandReferences(value: unknown, root: unknown): unknown {
  const nodes = new Map<number, Record<string, unknown>>();
  const collect = (entry: unknown): void => {
    if (Array.isArray(entry)) { entry.forEach(collect); return; }
    if (!entry || typeof entry !== 'object') return;
    const record = Object.fromEntries(Object.entries(entry));
    if (typeof record.__id === 'number') nodes.set(record.__id, record);
    Object.values(record).forEach(collect);
  };
  collect(root);
  const resolve = (entry: unknown, seen = new Set<number>()): unknown => {
    if (Array.isArray(entry)) return entry.map(value => resolve(value, seen));
    if (!entry || typeof entry !== 'object') return entry;
    const record = Object.fromEntries(Object.entries(entry));
    if (typeof record.__ref === 'number') {
      const node = nodes.get(record.__ref);
      if (node && !seen.has(record.__ref)) return resolve(node, new Set(seen).add(record.__ref));
    }
    return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, resolve(value, seen)]));
  };
  return resolve(value);
}
