import { describe, expect, it } from 'vitest';
import { allocateEventId, eventIdMappingForMap, resolveEventIdentities, type RmvaEventIdentityState } from './eventIdentity';

function state(eventIds: RmvaEventIdentityState['eventIds'], mapIds: RmvaEventIdentityState['mapIds'] = {}): RmvaEventIdentityState {
  return { eventIds, mapIds };
}

describe('allocateEventId', () => {
  it('keeps an existing native allocation', () => {
    const mapping = { '1': 1, rmva_event_001: 4 };
    expect(allocateEventId(mapping, '1')).toBe(1);
    expect(allocateEventId(mapping, 'rmva_event_001')).toBe(4);
    expect(mapping).toEqual({ '1': 1, rmva_event_001: 4 });
  });

  it('claims a free numeric key so imported identities round-trip', () => {
    const mapping: Record<string, number> = {};
    expect(allocateEventId(mapping, '7')).toBe(7);
    expect(mapping).toEqual({ '7': 7 });
  });

  it('falls back to the lowest free id when a numeric key is already used', () => {
    const mapping = { occupied: 7 };
    expect(allocateEventId(mapping, '7')).toBe(1);
    expect(mapping).toEqual({ occupied: 7, '7': 1 });
  });

  it('skips retained reservations for editor string keys', () => {
    const mapping = { '1': 1, deleted: 2, kept: 4 };
    expect(allocateEventId(mapping, 'rmva_event_001')).toBe(3);
    expect(mapping).toEqual({ '1': 1, deleted: 2, kept: 4, rmva_event_001: 3 });
  });
});

describe('eventIdMappingForMap', () => {
  it('uses saved allocations when the map key already matches its native map', () => {
    expect(eventIdMappingForMap(state({ '1': { '1': 1, rmva_event_001: 2 } }, { '1': 1 }), '1', 1))
      .toEqual({ '1': 1, rmva_event_001: 2 });
  });

  it('follows the save path when an editor map was renamed', () => {
    const value = state(
      { '1': { '1': 1, rmva_event_001: 2 }, renamed: { stale: 9 } },
      { '1': 1 }
    );
    expect(eventIdMappingForMap(value, 'renamed', 1)).toEqual({ '1': 1, rmva_event_001: 2 });
  });

  it('uses the editor key when the map has no saved identity yet', () => {
    expect(eventIdMappingForMap(state({}, {}), 'rmva_map_001', undefined)).toEqual({});
  });
});

describe('resolveEventIdentities', () => {
  const value = state({ '1': { '1': 1, deleted: 3 } }, { '1': 1 });
  const events = {
    '1': { x: 4, y: 5, name: 'Door' },
    '2': { x: 8, y: 9 },
    rmva_event_001: { x: 6, y: 7 }
  };

  it('lists imported and editor-created events with numeric values', () => {
    expect(resolveEventIdentities(value, '1', 1, events)).toEqual([
      { key: '1', eventId: 1, x: 4, y: 5, name: 'Door', imported: true },
      { key: '2', eventId: 2, x: 8, y: 9, name: undefined, imported: true },
      { key: 'rmva_event_001', eventId: 4, x: 6, y: 7, name: undefined, imported: false }
    ]);
  });

  it('matches the save path allocation for the same event order', () => {
    const rows = resolveEventIdentities(value, '1', 1, events);
    const mapping = { ...eventIdMappingForMap(value, '1', 1) };
    const saved = new Map(Object.keys(events).map((key): [string, number] => [key, allocateEventId(mapping, key)]));
    for (const row of rows) expect(row.eventId).toBe(saved.get(row.key));
  });

  it('keeps a saved editor-created allocation even when lower ids are free', () => {
    const saved = state({ '1': { '1': 1, rmva_event_001: 4 } }, { '1': 1 });
    expect(resolveEventIdentities(saved, '1', 1, { '1': { x: 0, y: 0 }, rmva_event_001: { x: 1, y: 1 } }))
      .toEqual([
        { key: '1', eventId: 1, x: 0, y: 0, name: undefined, imported: true },
        { key: 'rmva_event_001', eventId: 4, x: 1, y: 1, name: undefined, imported: false }
      ]);
  });

  it('predicts the same ids on repeated resolution without persisting them', () => {
    const snapshot = JSON.stringify(value);
    const first = resolveEventIdentities(value, '1', 1, events);
    const second = resolveEventIdentities(value, '1', 1, events);
    expect(second).toEqual(first);
    expect(JSON.stringify(value)).toBe(snapshot);
  });
});
