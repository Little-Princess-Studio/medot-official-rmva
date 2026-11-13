export interface RmvaEventIdentityState {
  readonly eventIds: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly mapIds: Readonly<Record<string, number>>;
}

export interface RmvaEventIdentityEvent {
  readonly x?: unknown;
  readonly y?: unknown;
  readonly name?: unknown;
  readonly nativeEventId?: unknown;
}

export interface RmvaEventIdentity {
  readonly key: string;
  readonly eventId: number;
  readonly x: number;
  readonly y: number;
  readonly name: string | undefined;
  readonly imported: boolean;
}

const NUMERIC_KEY = /^\d+$/;

function finite(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function provenanceId(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;
}

export function allocateEventId(existing: Record<string, number>, key: string): number {
  if (existing[key] !== undefined) return existing[key];
  const numeric = NUMERIC_KEY.test(key) ? Number(key) : 0;
  const used = new Set(Object.values(existing));
  let id = numeric > 0 && !used.has(numeric) ? numeric : 1;
  while (used.has(id)) id += 1;
  existing[key] = id;
  return id;
}

export function eventIdMappingForMap(
  state: RmvaEventIdentityState,
  mapKey: string,
  nativeMapId?: unknown
): Readonly<Record<string, number>> {
  const provenance = provenanceId(nativeMapId);
  if (provenance !== undefined) {
    const previousKey = Object.keys(state.mapIds).find((candidate) => state.mapIds[candidate] === provenance);
    if (previousKey !== undefined && previousKey !== mapKey) {
      return state.eventIds[previousKey] ?? {};
    }
  }
  return state.eventIds[mapKey] ?? {};
}

export function resolveEventIdentities(
  state: RmvaEventIdentityState,
  mapKey: string,
  nativeMapId: unknown,
  events: Readonly<Record<string, RmvaEventIdentityEvent>>
): RmvaEventIdentity[] {
  const mapping = { ...eventIdMappingForMap(state, mapKey, nativeMapId) };
  for (const [key, event] of Object.entries(events)) {
    const id = provenanceId(event.nativeEventId);
    if (id !== undefined) mapping[key] = id;
  }
  return Object.entries(events)
    .map(([key, event]) => {
      const eventId = allocateEventId(mapping, key);
      return {
        key,
        eventId,
        x: finite(event.x),
        y: finite(event.y),
        name: typeof event.name === 'string' && event.name.length > 0 ? event.name : undefined,
        imported: NUMERIC_KEY.test(key) && Number(key) === eventId
      };
    })
    .sort((left, right) => left.eventId - right.eventId || left.key.localeCompare(right.key));
}
