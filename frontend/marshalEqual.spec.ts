import { describe, expect, it } from 'vitest';
import { marshalDiff, marshalEqual } from './marshalEqual';
import { FIDELITY_MANIFEST, assertNoUnlistedDrop } from './fidelityManifest';

describe('marshalEqual', () => {
  it('treats objects with reordered ivars as equal (ivar order ignored)', () => {
    expect(
      marshalEqual(
        { __class: 'RPG::Map', ivars: { a: 1, b: 2 } },
        { __class: 'RPG::Map', ivars: { b: 2, a: 1 } }
      )
    ).toBe(true);
  });

  it('treats objects with a differing ivar value as unequal', () => {
    expect(
      marshalEqual(
        { __class: 'RPG::Map', ivars: { a: 1 } },
        { __class: 'RPG::Map', ivars: { a: 2 } }
      )
    ).toBe(false);
  });

  it('treats floats within the supplied tolerance as equal', () => {
    expect(marshalEqual(1.10000001, 1.1, { floatTol: 1e-6 })).toBe(true);
  });

  it('treats floats whose difference exceeds the default tolerance as unequal', () => {
    expect(marshalEqual(1.2, 1.1)).toBe(false);
  });

  it('ignores object-link index numbering by dereferencing __ref', () => {
    // Same shared-object structure, but the two graphs assign different __id/__ref indices.
    const left = {
      __id: 1,
      __class: 'Array',
      items: [
        { __id: 2, __class: 'RPG::Event', ivars: { name: 'shared' } },
        { __ref: 2 }
      ]
    };
    const right = {
      __id: 7,
      __class: 'Array',
      items: [
        { __id: 8, __class: 'RPG::Event', ivars: { name: 'shared' } },
        { __ref: 8 }
      ]
    };
    expect(marshalEqual(left, right)).toBe(true);
  });

  it('compares Ruby symbols by their symbol name', () => {
    expect(marshalEqual({ __symbol: 'normal' }, { __symbol: 'normal' })).toBe(true);
    expect(marshalEqual({ __symbol: 'normal' }, { __symbol: 'attack' })).toBe(false);
  });

  it('compares Ruby hashes regardless of entry order', () => {
    const left = {
      __class: 'Hash',
      entries: [
        [{ __symbol: 'x' }, 1],
        [{ __symbol: 'y' }, 2]
      ]
    };
    const right = {
      __class: 'Hash',
      entries: [
        [{ __symbol: 'y' }, 2],
        [{ __symbol: 'x' }, 1]
      ]
    };
    expect(marshalEqual(left, right)).toBe(true);
  });

  it('treats hashes with a differing value as unequal', () => {
    const left = { __class: 'Hash', entries: [[{ __symbol: 'x' }, 1]] };
    const right = { __class: 'Hash', entries: [[{ __symbol: 'x' }, 2]] };
    expect(marshalEqual(left, right)).toBe(false);
  });

  it('dereferences an array id nested inside a Hash value', () => {
    const value = {
      __class: 'RPG::Event',
      ivars: {
        '@parameters': { __id: 21, __class: 'Array', items: [] },
        '@shared_parameters': { __ref: 21 }
      }
    };
    const reference = {
      __class: 'RPG::Event',
      ivars: {
        '@parameters': { __id: 16, __class: 'Array', items: [] },
        '@shared_parameters': { __id: 17, __class: 'Array', items: [] }
      }
    };
    const left = { __class: 'Hash', entries: [[1, value]] };
    const right = { __class: 'Hash', entries: [[1, reference]] };

    expect(marshalDiff(left, right)).toEqual([]);
  });

  it('reports a genuine value difference nested inside a Hash despite dereferencing', () => {
    const value = {
      __class: 'RPG::Event',
      ivars: {
        '@parameters': { __id: 21, __class: 'Array', items: [] },
        '@shared_parameters': { __ref: 21 }
      }
    };
    const reference = {
      __class: 'RPG::Event',
      ivars: {
        '@parameters': { __id: 16, __class: 'Array', items: [] },
        '@shared_parameters': { __id: 17, __class: 'Array', items: [1] }
      }
    };

    expect(marshalEqual(
      { __class: 'Hash', entries: [[1, value]] },
      { __class: 'Hash', entries: [[1, reference]] }
    )).toBe(false);
  });

  it('treats a reference with no target id as unequal', () => {
    expect(marshalEqual(
      { __class: 'Hash', entries: [[1, { __ref: 404 }]] },
      { __class: 'Hash', entries: [[1, { __id: 16, __class: 'Array', items: [] }]] }
    )).toBe(false);
  });

  it('dereferences an object id used as a Hash key', () => {
    const key = { __id: 31, __class: 'RPG::Key', ivars: { '@name': 'event' } };
    const left = {
      __class: 'Hash',
      entries: [
        [key, 'first'],
        ['shared', { __ref: 31 }]
      ]
    };
    const right = {
      __class: 'Hash',
      entries: [
        [{ __class: 'RPG::Key', ivars: { '@name': 'event' } }, 'first'],
        ['shared', { __class: 'RPG::Key', ivars: { '@name': 'event' } }]
      ]
    };

    expect(marshalEqual(left, right)).toBe(true);
  });

  it('compares array items positionally and reports length differences', () => {
    expect(marshalEqual({ __class: 'Array', items: [1, 2, 3] }, { __class: 'Array', items: [1, 2, 3] })).toBe(true);
    expect(marshalEqual({ __class: 'Array', items: [1, 2] }, { __class: 'Array', items: [1, 2, 3] })).toBe(false);
  });

  it('distinguishes objects of differing classes', () => {
    expect(
      marshalEqual(
        { __class: 'RPG::Map', ivars: { a: 1 } },
        { __class: 'RPG::Actor', ivars: { a: 1 } }
      )
    ).toBe(false);
  });

  it('treats integers and tolerance-equal floats distinctly from value diffs', () => {
    expect(marshalEqual(5, 5)).toBe(true);
    expect(marshalEqual(5, 6)).toBe(false);
    expect(marshalEqual(0, 0)).toBe(true);
  });

  it('handles nil, true and false primitives', () => {
    expect(marshalEqual(null, null)).toBe(true);
    expect(marshalEqual(true, true)).toBe(true);
    expect(marshalEqual(true, false)).toBe(false);
    expect(marshalEqual(null, false)).toBe(false);
  });

  it('compares strings by exact value', () => {
    expect(marshalEqual('hero', 'hero')).toBe(true);
    expect(marshalEqual('hero', 'guard')).toBe(false);
  });

  it('treats non-finite floats encoded as __float markers by their token', () => {
    expect(marshalEqual({ __float: 'NaN' }, { __float: 'NaN' })).toBe(true);
    expect(marshalEqual({ __float: 'Infinity' }, { __float: '-Infinity' })).toBe(false);
  });

  it('treats a missing ivar as unequal to a present ivar', () => {
    expect(
      marshalEqual(
        { __class: 'RPG::Map', ivars: { a: 1, b: 2 } },
        { __class: 'RPG::Map', ivars: { a: 1 } }
      )
    ).toBe(false);
  });

  it('recurses into nested ivar object graphs', () => {
    const left = {
      __class: 'RPG::Map',
      ivars: {
        '@data': { __class: 'Array', items: [{ __class: 'RPG::Event', ivars: { '@x': 3 } }] }
      }
    };
    const right = {
      __class: 'RPG::Map',
      ivars: {
        '@data': { __class: 'Array', items: [{ __class: 'RPG::Event', ivars: { '@x': 3 } }] }
      }
    };
    expect(marshalEqual(left, right)).toBe(true);
  });
});

describe('FIDELITY_MANIFEST', () => {
  it('ships the sample manifest entries for RPG::Map and RPG::MapInfo', () => {
    expect(FIDELITY_MANIFEST['RPG::Map']).toEqual(['@display_name', '@width', '@height', '@data']);
    expect(FIDELITY_MANIFEST['RPG::MapInfo']).toEqual(['@name', '@parent_id', '@order']);
  });
});

describe('assertNoUnlistedDrop', () => {
  it('throws when an unlisted ivar present in the original is missing from the export', () => {
    expect(() =>
      assertNoUnlistedDrop(
        { __class: 'RPG::X', ivars: { a: 1, extra: 2 } },
        { __class: 'RPG::X', ivars: { a: 1 } },
        { 'RPG::X': ['a'] }
      )
    ).toThrow('Fidelity drop: RPG::X.extra present in original but missing in exported (not in manifest)');
  });

  it('does not throw when the unlisted ivar is still present in the export', () => {
    expect(() =>
      assertNoUnlistedDrop(
        { __class: 'RPG::X', ivars: { a: 1, extra: 2 } },
        { __class: 'RPG::X', ivars: { a: 1, extra: 2 } },
        { 'RPG::X': ['a'] }
      )
    ).not.toThrow();
  });

  it('does not throw when the dropped ivar is listed in the manifest', () => {
    expect(() =>
      assertNoUnlistedDrop(
        { __class: 'RPG::X', ivars: { a: 1, extra: 2 } },
        { __class: 'RPG::X', ivars: { a: 1 } },
        { 'RPG::X': ['a', 'extra'] }
      )
    ).not.toThrow();
  });

  it('does not throw for a class with no manifest entry when nothing is dropped', () => {
    expect(() =>
      assertNoUnlistedDrop(
        { __class: 'RPG::Y', ivars: { a: 1 } },
        { __class: 'RPG::Y', ivars: { a: 1 } },
        {}
      )
    ).not.toThrow();
  });

  it('throws for a class with no manifest entry when an ivar is dropped', () => {
    expect(() =>
      assertNoUnlistedDrop(
        { __class: 'RPG::Y', ivars: { a: 1 } },
        { __class: 'RPG::Y', ivars: {} },
        {}
      )
    ).toThrow('Fidelity drop: RPG::Y.a present in original but missing in exported (not in manifest)');
  });

  it('ignores non-object inputs without throwing', () => {
    expect(() => assertNoUnlistedDrop(42, 42, {})).not.toThrow();
    expect(() => assertNoUnlistedDrop(null, null, {})).not.toThrow();
  });
});
