// Fidelity manifest for RMVA -> Medot round-trip verification.
//
// The manifest records, per Ruby class name, the instance variables (ivars)
// that the importer/exporter intentionally maps. Any ivar present in an
// original object graph that is NOT listed here is "unowned" by the mapping
// pipeline; if such an ivar disappears from the exported graph it represents a
// silent fidelity loss, which `assertNoUnlistedDrop` turns into a hard error.
//
// This is a semantic-equality companion to `marshalEqual` (QM2 decision:
// semantic fidelity, not byte-identical output).

/** Maps a Ruby class name to the ivar names the mapping pipeline owns. */
export type FidelityManifest = Record<string, string[]>;

/**
 * Sample manifest. Intentionally small: only the classes whose mapping is
 * already specified. Additional classes are appended as their mappings land
 * (see `mapper.ts`). Classes absent here own no ivars, so every ivar they
 * carry must survive export untouched.
 */
export const FIDELITY_MANIFEST: FidelityManifest = {
  'RPG::Map': ['@display_name', '@width', '@height', '@data'],
  'RPG::MapInfo': ['@name', '@parent_id', '@order']
};

interface RubyObjectView {
  className: string;
  ivars: Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Narrows a JSON object-graph node to a Ruby object view, i.e. a node carrying
 * a string `__class` and a record of `ivars`. Returns `undefined` for any other
 * shape (primitives, arrays, symbols, refs, hashes, ...).
 */
function toRubyObject(value: unknown): RubyObjectView | undefined {
  if (!isRecord(value)) return undefined;
  const className = value['__class'];
  const ivars = value['ivars'];
  if (typeof className !== 'string') return undefined;
  if (!isRecord(ivars)) return undefined;
  return { className, ivars };
}

/**
 * Asserts that the export did not silently drop any ivar that the manifest does
 * not own.
 *
 * For the top-level Ruby object in `original`, every ivar that is (a) present in
 * the original and (b) NOT listed in `manifest[__class]` MUST still be present
 * in `exported`. If such an ivar is missing from the export, this throws.
 *
 * Listed ivars are owned by the mapping pipeline and may legitimately be
 * transformed or relocated, so their absence is not a fidelity drop here.
 *
 * Only the top-level object is inspected (one level deep); recursion is not
 * required for the current acceptance oracle.
 *
 * @throws Error when an unlisted, originally-present ivar is missing from export.
 */
export function assertNoUnlistedDrop(
  original: unknown,
  exported: unknown,
  manifest: FidelityManifest
): void {
  const originalObject = toRubyObject(original);
  if (originalObject === undefined) return;

  const { className, ivars: originalIvars } = originalObject;
  const exportedObject = toRubyObject(exported);
  const exportedIvars = exportedObject?.ivars ?? {};
  const ownedIvars = manifest[className] ?? [];

  for (const ivar of Object.keys(originalIvars)) {
    if (ownedIvars.includes(ivar)) continue;
    if (!Object.prototype.hasOwnProperty.call(exportedIvars, ivar)) {
      throw new Error(
        `Fidelity drop: ${className}.${ivar} present in original but missing in exported (not in manifest)`
      );
    }
  }
}
