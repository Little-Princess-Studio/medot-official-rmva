import { lstat } from '@tauri-apps/plugin-fs';
import type { ToolDefinition, ToolInvocationContext } from '@core/agent/ToolRegistry';
import { contentRevision } from '@core/agent/editOperations';
import { canonicalProjectIdentity } from '@core/agent/projectDiscovery';
import { useProjectStore } from '@core/store/useProjectStore';
import { assertProjectWritable } from '@core/workspace/projectExecution';
import { collectRmvaExportSnapshot, exportPreparedRmvaProject } from './commands';
import { databaseCommandFieldMatches, databaseDraftValuesEqual as equal } from './database/eventDatabaseDrafts';
import { hasRmvaDatabaseRowSeed, rmvaSeedFieldMatches } from './database/databaseRowSeed';
import { RMVA_DATABASE_FILES } from './importer';
import { mapRmvaTable } from './mapper';
import { prepareRmvaProject, type PreparedRmvaProject } from './projectWorkflow';

const namespace = 'rmva-support.project.export';
const metadata = { owner: 'rmva-support', scope: 'project', majorVersion: 1 } as const;
const outputDirSchema = { type: 'string', minLength: 1, maxLength: 4096 };
const revisionPattern = '^[a-f0-9]{64}$';

function parseOutputDir(value: unknown): string {
  if (typeof value !== 'string' || value.length > 4096 || value !== value.trim() || [...value].some(char => char.charCodeAt(0) < 32)) {
    throw new Error('Provide an explicit absolute outputDir.');
  }
  const path = value.replace(/\\/g, '/').replace(/\/+$/, '');
  if (!/^(?:[a-z]:\/[^/]|\/\/[^/]+\/[^/]+|\/[^/])/i.test(path) || path.split('/').slice(1).some(part =>
    part === '.' || part === '..' || /[:*?"<>|]/.test(part)
    || (/^[a-z]:|^\/\//i.test(path) && /[ .]$/.test(part)))) {
    throw new Error('Provide an absolute outputDir without path traversal or ambiguous components.');
  }
  return path;
}

async function assertExportDestination(outputDir: string, nativeRoot: string): Promise<void> {
  const output = canonicalProjectIdentity(outputDir).toLowerCase();
  const native = canonicalProjectIdentity(nativeRoot).toLowerCase();
  if (output === native || output.startsWith(`${native}/`)) {
    throw new Error('Export cannot target the native RMVA project. Choose a separate folder.');
  }
  // The host batch requires an existing parent and canonicalizes each write.
  // Reject directory aliases here, including aliases into the native source tree.
  for (const raw of [nativeRoot, `${outputDir}/Data`]) {
    const path = raw.replace(/\\/g, '/');
    const root = /^(?:[a-z]:\/|\/\/[^/]+\/[^/]+\/?|\/)/i.exec(path)?.[0] ?? '';
    let prefix = root.replace(/\/$/, '');
    for (const component of path.slice(root.length).split('/').filter(Boolean)) {
      prefix += `/${component}`;
      const info = await lstat(prefix);
      if (info.isSymlink || !info.isDirectory) throw new Error(`Export requires a real directory, not an alias: ${prefix}`);
    }
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Detect draft data the real preparation kept out of its translated graphs. */
function inspectDatabase(prepared: PreparedRmvaProject) {
  const unsupportedFields = Object.keys(prepared.database).filter(id => !RMVA_DATABASE_FILES.some(file => file.tableId === id));
  const retainedOpaqueFields: string[] = [];
  const droppedFields: string[] = [];
  for (const { tableId, path } of RMVA_DATABASE_FILES) {
    const filename = path.slice('Data/'.length);
    const result = mapRmvaTable(tableId, prepared.state.graphs[filename]);
    const baseline = mapRmvaTable(tableId, prepared.originalGraphs[filename]);
    retainedOpaqueFields.push(...result.unmapped);
    const table = prepared.database[tableId];
    if (!record(table)) continue;
    for (const [id, row] of Object.entries(table)) {
      if (!record(row)) { droppedFields.push(`${tableId}.${id}`); continue; }
      const actual = result.rows[id];
      if (row.__deleted === true ? actual : !actual) {
        droppedFields.push(`${tableId}.${id}`);
        continue;
      }
      if (row.__deleted === true) continue;
      const seedOrigin = prepared.databaseSeedOrigins[tableId]?.[id];
      // For a newly materialized row, compare command edits against the exact
      // unpatched object supplied by the constructor (or its retained copy).
      const seedGraph = seedOrigin && { __class: 'Array', items: [null, seedOrigin] };
      const previous = seedGraph ? mapRmvaTable(tableId, seedGraph).rows[id]
        : baseline.rows[id] ?? (typeof row.__copySourceId === 'string' ? baseline.rows[row.__copySourceId] : undefined);
      const seeded = hasRmvaDatabaseRowSeed(row);
      for (const [field, value] of Object.entries(row)) {
        if (field === '__copySourceId' || field === '__deleted' || (field === '__nativeSeed' && seeded)) continue;
        const matches = databaseCommandFieldMatches(tableId, id, field, row, seedGraph ?? prepared.originalGraphs[filename],
          prepared.state.graphs[filename], previous?.[field], actual?.[field]);
        // Legacy fields may be changed by translated event documents. A DB
        // value unchanged from its retained baseline is not a conflicting edit.
        if (!(matches ?? (equal(value, actual?.[field]) || (seeded && rmvaSeedFieldMatches(field, value, actual?.[field]))
          || equal(value, previous?.[field])))) droppedFields.push(`${tableId}.${id}.${field}`);
      }
    }
  }
  return { droppedFields: droppedFields.sort(), unsupportedFields: unsupportedFields.sort(), retainedOpaqueFields: retainedOpaqueFields.sort() };
}

export function createRmvaExportTools(projectPath: string): ToolDefinition[] {
  const store = useProjectStore();
  const project = store.project;
  const projectId = canonicalProjectIdentity(projectPath);
  const assertCurrent = (context?: ToolInvocationContext): void => {
    context?.signal?.throwIfAborted();
    if (!projectId || store.project !== project || project.templateId !== 'rmva'
      || canonicalProjectIdentity(project.projectPath) !== projectId || context?.isCurrentProject?.() === false) {
      throw new Error('RMVA export project is no longer current.');
    }
  };

  async function prepare(outputDir: string, context?: ToolInvocationContext) {
    const { snapshot, assertUnchanged } = await collectRmvaExportSnapshot(() => assertCurrent(context));
    // collectSerializedEntries may include generated instruction files with a
    // timestamp. RMVA consumes only the native event definitions.
    const eventEntries = snapshot.eventEntries.filter(file => file.path.endsWith('.event.json')).sort((a, b) => a.path.localeCompare(b.path));
    const prepared = await prepareRmvaProject({ ...snapshot, project: structuredClone(snapshot.project), eventEntries });
    const revision = await contentRevision({ project: snapshot.project, database: snapshot.databaseEntries, eventEntries,
      stateHash: prepared.stateHash, nativeRoot: prepared.nativeRoot });
    await assertExportDestination(outputDir, prepared.nativeRoot);
    const report = inspectDatabase(prepared);
    assertUnchanged();
    return { prepared, revision, report, assertUnchanged };
  }

  return [
    { ...metadata, name: `${namespace}.preflight`, audience: 'readers', effect: 'read', persistence: 'none',
      description: 'Check the current VX Ace draft and an existing separate output directory containing Data/. Read the exact project revision and any unsupported or untranslatable database edits. No files are written; native serialization and file verification happen only on export.',
      inputSchema: { type: 'object', additionalProperties: false, properties: { outputDir: outputDirSchema }, required: ['outputDir'] },
      async invoke(args, context) {
        assertCurrent(context);
        const outputDir = parseOutputDir(args.outputDir);
        const { prepared, revision, report } = await prepare(outputDir, context);
        const blocking = report.droppedFields.length > 0 || report.unsupportedFields.length > 0;
        return { status: blocking ? 'blocked' : 'ready', outputDir, revision, ...report,
          maps: prepared.maps.length, nativeSerializationVerified: false };
      } },
    { ...metadata, name: `${namespace}.export`, audience: 'specialist', effect: 'persist', audited: true, persistence: 'nativeExported',
      description: 'Export the exact VX Ace draft revision from preflight to an explicit separate output directory. Writes one atomic native data batch and reports file and Marshal read-back fidelity. Does not verify gameplay or package engine, assets, or runtime.',
      inputSchema: { type: 'object', additionalProperties: false, properties: { outputDir: outputDirSchema, expectedRevision: { type: 'string', pattern: revisionPattern } },
        required: ['outputDir', 'expectedRevision'] },
      async invoke(args, context) {
        assertCurrent(context);
        if (!context?.authorization?.materialWrites || !context.authorization.projectSave) throw new Error('RMVA export requires project persistence authorization.');
        const authority = context.nativeAuthority;
        if (!authority) throw new Error('RMVA export requires native persistence authority.');
        assertProjectWritable();
        const outputDir = parseOutputDir(args.outputDir);
        if (typeof args.expectedRevision !== 'string' || !new RegExp(revisionPattern).test(args.expectedRevision)) throw new Error('Provide the expectedRevision from RMVA export preflight.');
        const { prepared, revision, report, assertUnchanged } = await prepare(outputDir, context);
        if (revision !== args.expectedRevision) throw new Error('RMVA export revision changed. Run preflight again.');
        if (report.droppedFields.length || report.unsupportedFields.length) return { ok: false, status: 'blocked', outputDir, revision, ...report };
        assertProjectWritable();
        assertUnchanged();
        const fidelity = await exportPreparedRmvaProject(prepared, outputDir, { authority, projectRoot: projectPath });
        return { ok: fidelity.roundTripEqual, status: fidelity.roundTripEqual ? 'exported' : 'failed', outputDir, revision, fidelity };
      } }
  ];
}
