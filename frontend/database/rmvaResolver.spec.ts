import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useDatabaseStore } from '../../../store/useDatabaseStore';
import { createRmvaResolver } from './rmvaResolver';

beforeEach(() => {
  setActivePinia(createPinia());
});

describe('createRmvaResolver', () => {
  it('resolves a row name by table + id', () => {
    const store = useDatabaseStore();
    store.setRow('skills', '3', { id: 3, name: 'Heal' });
    const resolver = createRmvaResolver();

    expect(resolver.name('skills', 3)).toBe('Heal');
  });

  it('falls back to a "#id" token when the row is missing', () => {
    const resolver = createRmvaResolver();
    expect(resolver.name('skills', 99)).toBe('skills #99');
  });

  it('treats id 0 as "None" (RMVA no-reference sentinel)', () => {
    const resolver = createRmvaResolver();
    expect(resolver.name('animations', 0)).toBe('None');
  });

  it('treats id -1 as "None"', () => {
    const resolver = createRmvaResolver();
    expect(resolver.name('items', -1)).toBe('None');
  });

  it('resolves a system one-based name array (leading null) by 1-based index', () => {
    const store = useDatabaseStore();
    // RGSS element/skillType arrays are 1-based: index 0 is null.
    store.setRow('system', '1', { id: '1', elements: [null, 'Physical', 'Fire', 'Ice'] });
    const resolver = createRmvaResolver();

    expect(resolver.systemName('elements', 1)).toBe('Physical');
    expect(resolver.systemName('elements', 2)).toBe('Fire');
  });

  it('returns a "#index" token for an out-of-range system name', () => {
    const store = useDatabaseStore();
    store.setRow('system', '1', { id: '1', elements: [null, 'Physical'] });
    const resolver = createRmvaResolver();

    expect(resolver.systemName('elements', 9)).toBe('elements #9');
  });

  it('handles a missing system table gracefully', () => {
    const resolver = createRmvaResolver();
    expect(resolver.systemName('elements', 1)).toBe('elements #1');
  });

  it('accepts string ids and resolves them', () => {
    const store = useDatabaseStore();
    store.setRow('items', '5', { id: 5, name: 'Potion' });
    const resolver = createRmvaResolver();

    expect(resolver.name('items', '5')).toBe('Potion');
  });

  it('reflects live store updates (not a one-time snapshot)', () => {
    const store = useDatabaseStore();
    const resolver = createRmvaResolver();

    expect(resolver.name('skills', 1)).toBe('skills #1');
    store.setRow('skills', '1', { id: 1, name: 'Attack' });
    expect(resolver.name('skills', 1)).toBe('Attack');
  });
});
