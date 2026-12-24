import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { mount } from '@vue/test-utils';

import { manifest, registerRmvaSupportPlugin, resolveRmvaProjectTemplates } from './index';
import { RmvaCreationOptions, RmvaGodotCreationOptions, RmvaMapEditor, RmvaMapEventEditor, RmvaTilesetPalette } from './editorSurfaces';
import { RMVA_TABLE_IDS } from './mapper';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { PluginLoader } from '@core/plugins/core/PluginLoader';
import { schemaRegistry } from '@core/schema/SchemaRegistry';
import { loadSchemaCatalog } from '@core/schema/schemaCatalog';
import { usePluginStore } from '@core/store/usePluginStore';
import { i18n } from '@core/i18n';
import { exportRmvaProjectCommand } from './commands';
import { createProjectFromTemplate, listProjectEngines, listTemplates } from '@core/services/projectTemplate';
import { scaffoldRmva, scaffoldRmvaGodot } from './scaffold';
import { rmvaAssetLandingProvider } from './assetLanding';
import { insertWalkingWorkflow } from './templateCanvasWorkflows';
import { insertCanonicalWalkingWorkflow } from './workflows/rmvaWalkSheetNode';
import { insertRmvaH3WalkingE2EWorkflow } from './workflows/rmvaH3WalkingE2E';
import { insertTilemapWorkflow } from '@medot/asset-workflows/tilemap';
import { insertInteriorSceneLayeringWorkflow, insertOutdoorSceneLayeringWorkflow } from '@medot/asset-workflows/scene-layering';

const fsMocks = vi.hoisted(() => ({
  mkdirMock: vi.fn(),
  readTextFileMock: vi.fn(),
  readDirMock: vi.fn(),
  readFileMock: vi.fn(),
  existsMock: vi.fn()
}));

vi.mock('@tauri-apps/plugin-fs', () => ({
  mkdir: fsMocks.mkdirMock,
  readTextFile: fsMocks.readTextFileMock,
  readDir: fsMocks.readDirMock,
  readFile: fsMocks.readFileMock,
  exists: fsMocks.existsMock
}));

vi.mock('./scaffold', () => ({
  scaffoldRmva: vi.fn(),
  scaffoldRmvaGodot: vi.fn()
}));

vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: vi.fn()
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn()
}));

describe('rmva-support contributions', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    pluginRegistry.clear();
    schemaRegistry.clear();
    vi.clearAllMocks();
    // Default the fs mocks to safe empty results so any fire-and-forget reads
    // (e.g. a background loadDatabase) don't reject with "entries is not iterable".
    fsMocks.readDirMock.mockResolvedValue([]);
    fsMocks.readTextFileMock.mockResolvedValue('{}');
    fsMocks.existsMock.mockResolvedValue(true);
    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(makeCanvasContext());
  });

  afterEach(() => {
    pluginRegistry.clear();
    schemaRegistry.clear();
    vi.unstubAllGlobals();
  });

  describe('manifest', () => {
    it('keeps the single 13-table schema contribution and adds map, event, and palette editor surfaces', () => {
      expect(manifest.contributes?.schemas).toHaveLength(1);
      expect(manifest.contributes?.schemas?.[0]?.tables).toHaveLength(13);

      expect(manifest.contributes?.editorSurfaces ?? []).toEqual([
        { id: 'rmva-map-editor', target: 'map-editor', component: 'RmvaMapEditor' },
        { id: 'rmva-map-event-editor', target: 'event-editor', component: 'RmvaMapEventEditor' },
        { id: 'rmva-tileset-palette', target: 'palette', component: 'RmvaTilesetPalette' }
      ]);
      expect(manifest.contributes?.projectTemplates).toMatchObject([
        {
          id: 'rmva',
          name: 'RMVA (RPG Maker VX Ace)',
          description: 'RPG Maker VX Ace runtime scaffold (RGSS3 on Medot).',
          scaffold: 'scaffoldRmva',
          creationComponent: 'RmvaCreationOptions',
          capabilities: { lockedLayers: true, transactionalSave: true, mapLayerNames: ['z0', 'z1', 'z2', 'shadow'], walkingSpriteSample: true, characterArtSample: true }
        }
      ]);
      expect(manifest.contributes?.projectEngines).toEqual([
        {
          id: 'godot-rmva',
          name: 'Godot (RGSS-Godot)',
          description: "Includes the template's RGSS-Godot runtime. Select a Godot .NET executable to run the game.",
          templateIds: ['rmva'],
          scaffold: 'scaffoldRmvaGodot',
          creationComponent: 'RmvaGodotCreationOptions'
        }
      ]);
      expect(manifest.contributes?.templateCanvasWorkflows).toEqual([
        {
          id: 'rmva-tilemap', requiredModelCapabilities: ['image'], projectTemplateId: 'rmva',
          kind: 'tilemap', insertion: 'wrap', label: 'assetCanvas.tilemap.title', description: 'assetCanvas.tilemap.description',
          icon: 'mapStitch', factory: 'insertTilemapWorkflow'
        },
        {
          id: 'rmva-scene-outdoor', requiredModelCapabilities: ['image'], projectTemplateId: 'rmva',
          kind: 'scene-outdoor', insertion: 'wrap', label: 'assetCanvas.sceneLayering.outdoor.title', description: 'assetCanvas.sceneLayering.outdoor.description',
          icon: 'mapStitch', factory: 'insertOutdoorSceneLayeringWorkflow'
        },
        {
          id: 'rmva-scene-interior', requiredModelCapabilities: ['image'], projectTemplateId: 'rmva',
          kind: 'scene-interior', insertion: 'wrap', label: 'assetCanvas.sceneLayering.interior.title', description: 'assetCanvas.sceneLayering.interior.description',
          icon: 'mapStitch', factory: 'insertInteriorSceneLayeringWorkflow'
        },
        {
          id: 'rmva-walking-canonical',
          requiredModelCapabilities: [],
          projectTemplateId: 'rmva',
          kind: 'walking-canonical',
          insertion: 'wrap',
          label: 'RMVA 4-Dir Walk Sheet (Canonical 192x256)',
          description: 'Canonical 6-node RMVA 4-direction walk-sheet post-processing chain (chromaKey #00ff00 tol 60 -> frameAdjust cell 64x64 / resize 68x68 / offset -3,-3 / sampling box -> mirrorFrames [up middle frame, after adjust before align] -> frameAlign center/bottom pad 0 -> composeSpriteSheet 3 cols pad 0 powerOfTwo false -> outputImage 192x256). Row order: down, left, right, up; column order: [stepA, neutral, stepB] for 1-2-3-2 playback.',
          icon: 'walkingPreset',
          factory: 'insertCanonicalWalkingWorkflow'
        },
        {
          id: 'rmva-walking-h3-e2e',
          requiredModelCapabilities: ['image', 'walking-video'],
          projectTemplateId: 'rmva',
          kind: 'walking-h3-e2e',
          insertion: 'wrap',
          label: 'RMVA One-Click H3 4-Dir Walk Sheet (192x256, INT8)',
          description: 'End-to-end RMVA walking sprite workflow: Character reference -> Qwen template dressing -> 3x H3 INT8 (down/left/up, prefilled editable prompts + user framePick/h3FrameIndices) -> auto-corner chromaKey (gray-safe) -> per-frame bbox box-sampling normalization (64x64, h=63, y=1, unquantized) + exact right=mirror(left) -> 3x4 192x256 sheet + 4-beat preview GIFs -> $character-4dir-walk.png.',
          icon: 'walkingPreset',
          factory: 'insertRmvaH3WalkingE2EWorkflow'
        },
        {
          id: 'walking-preset',
          requiredModelCapabilities: ['image', 'walking-video'],
          projectTemplateId: 'rmva',
          kind: 'preset',
          insertion: 'factory',
          label: 'assetCanvas.walking.title',
          description: 'assetCanvas.palette.descriptions.walkingPreset',
          icon: 'walkingSubgraph',
          factory: 'insertWalkingWorkflow'
        }
      ]);
    });
    it('exposes only import creation source on non-Windows hosts while keeping new + import on Windows', () => {
      const macTemplates = resolveRmvaProjectTemplates(false);
      expect(macTemplates[0]?.creationSources?.map((source) => source.id)).toEqual(['import']);

      const winTemplates = resolveRmvaProjectTemplates(true);
      expect(winTemplates[0]?.creationSources?.map((source) => source.id)).toEqual(['new', 'import']);
    });
  });

  describe('registerRmvaSupportPlugin (built-in registration path)', () => {
    it('registers the RMVA template and dispatches creation to the plugin scaffold', async () => {
      vi.mocked(scaffoldRmva).mockResolvedValue({
        projectPath: '/tmp/rmva-project',
        templateId: 'rmva',
        assetConfig: {
          tilesetsDir: '/tmp/rmva-project/RMProject/Graphics',
          dataDir: '/tmp/rmva-project/RMProject/Data',
          pluginsDir: '/tmp/rmva-project/Plugins',
          globalTileSize: 32
        },
        maps: {}
      });

      await registerRmvaSupportPlugin();
      const project = await createProjectFromTemplate('/tmp/rmva-project', 'rmva');

      expect(listTemplates().map((template) => template.id)).toEqual(['rmva']);
      expect(listTemplates()[0]?.creationComponent).toBe(RmvaCreationOptions);
      expect(scaffoldRmva).toHaveBeenCalledWith('/tmp/rmva-project', { backendEngineId: null });
      expect(project.templateId).toBe('rmva');
    });

    it('installs the real RGSS-Godot runtime only when godot-rmva is selected', async () => {
      const baseProject = {
        projectPath: '/tmp/rmva-project',
        templateId: 'rmva',
        assetConfig: {
          tilesetsDir: '/tmp/rmva-project/RMProject/Graphics',
          dataDir: '/tmp/rmva-project/RMProject/Data',
          pluginsDir: '/tmp/rmva-project/Plugins',
          globalTileSize: 32
        },
        maps: {}
      };
      vi.mocked(scaffoldRmva).mockResolvedValue(baseProject);
      vi.mocked(scaffoldRmvaGodot).mockResolvedValue(undefined);

      await registerRmvaSupportPlugin();

      expect(listProjectEngines('rmva').map((engine) => engine.id)).toEqual(['godot-rmva']);

      const project = await createProjectFromTemplate('/tmp/rmva-project', 'rmva', 'godot-rmva');

      expect(scaffoldRmva).toHaveBeenCalledWith('/tmp/rmva-project', { backendEngineId: 'godot-rmva' });
      expect(scaffoldRmvaGodot).toHaveBeenCalledWith('/tmp/rmva-project', project, { backendEngineId: 'godot-rmva' });
      expect(project).toMatchObject({ settings: { backendEngineId: 'godot-rmva' } });
    });
    it('registers all editor surfaces while still registering all 13 schema tables', async () => {
      const ok = await registerRmvaSupportPlugin();
      expect(ok).toBe(true);

      expect(pluginRegistry.getEditorSurface('map-editor')).toEqual({
        id: 'rmva-map-editor',
        target: 'map-editor',
        component: 'RmvaMapEditor'
      });
      expect(pluginRegistry.getEditorSurface('event-editor')).toEqual({
        id: 'rmva-map-event-editor',
        target: 'event-editor',
        component: 'RmvaMapEventEditor'
      });
      expect(pluginRegistry.getEditorSurface('palette')).toEqual({
        id: 'rmva-tileset-palette',
        target: 'palette',
        component: 'RmvaTilesetPalette'
      });

      const tableIds = schemaRegistry.getAllTables().map((table) => table.id);
      expect(tableIds).toHaveLength(13);
      for (const id of RMVA_TABLE_IDS) {
        expect(tableIds).toContain(id);
      }
    });

    it('wires the real surface components so the plugin store resolves each target', async () => {
      await registerRmvaSupportPlugin();

      const store = usePluginStore();
      store.initializeFromRegistry();

      expect(store.getEditorSurface('map-editor')).toBe(RmvaMapEditor);
      expect(store.getEditorSurface('event-editor')).toBe(RmvaMapEventEditor);
      expect(store.getEditorSurface('palette')).toBe(RmvaTilesetPalette);
    });

    it('wires the asset landing provider so core can reach it by template', async () => {
      // The manifest names an export string; nothing verifies that it actually
      // resolves until a user tries to land assets. This is that check.
      await registerRmvaSupportPlugin();

      const resolved = pluginRegistry.getAssetLandingProvider('rmva');

      expect(resolved?.contribution.id).toBe('rmva-asset-landing');
      expect(resolved?.provider).toBe(rmvaAssetLandingProvider);
    });

    it('wires the standard walking palette workflows to the runtime factory', async () => {
      await registerRmvaSupportPlugin();

      expect(pluginRegistry.getTemplateCanvasWorkflows('rmva').map((workflow) => workflow.id))
        .toEqual(['rmva-tilemap', 'rmva-scene-outdoor', 'rmva-scene-interior', 'rmva-walking-canonical', 'rmva-walking-h3-e2e', 'walking-preset']);
      expect(pluginRegistry.getTemplateCanvasWorkflows('standard')).toEqual([]);
      expect(pluginRegistry.getTemplateCanvasWorkflows(undefined)).toEqual([]);

      expect(pluginRegistry.getTemplateCanvasWorkflow('rmva', 'rmva-walking-fast')).toBeUndefined();

      const preset = pluginRegistry.getTemplateCanvasWorkflow('rmva', 'walking-preset');
      expect(preset?.contribution.kind).toBe('preset');
      expect(preset?.factory).toBe(insertWalkingWorkflow);
    });

    it('drops the landing provider when the plugin is unregistered', async () => {
      await registerRmvaSupportPlugin();
      pluginRegistry.unregister('rmva-support');

      expect(pluginRegistry.getAssetLandingProvider('rmva')).toBeUndefined();
      expect(pluginRegistry.getTemplateCanvasWorkflows('rmva')).toEqual([]);
      expect(pluginRegistry.getTemplateCanvasWorkflow('rmva', 'walking-preset')).toBeUndefined();
    });
  });

  describe('schema survival across project reopen (loadSchemaCatalog wipe)', () => {
    it('keeps all 13 RMVA tables after loadSchemaCatalog clears the registry', async () => {
      // Mirror initializeProjectSession's ordering on project open:
      // 1. registerRmvaSupportPlugin registers the 13 schema tables in memory.
      await registerRmvaSupportPlugin();
      expect(schemaRegistry.getAllTables()).toHaveLength(13);

      // 2. loadSchemaCatalog runs next. The RMVA project has no on-disk
      //    Config/schema/*.schema.json for these tables, so it clears the
      //    registry and repopulates from disk only — wiping the 13 tables.
      //    (exists() -> true, readDir() -> [] from the default fs mocks.)
      await loadSchemaCatalog('/project/rmva');
      expect(schemaRegistry.getAllTables()).toHaveLength(0);

      // 3. reapplySchemas restores the plugin-contributed tables so the
      //    Database editor (schemaRegistry.getAllTables()) shows them again.
      pluginRegistry.reapplySchemas();

      const tableIds = schemaRegistry.getAllTables().map((table) => table.id);
      expect(tableIds).toHaveLength(13);
      for (const id of RMVA_TABLE_IDS) {
        expect(tableIds).toContain(id);
      }
    });
  });

  describe('placeholder editor surfaces', () => {
    it('RmvaMapEditor renders a map plugin-editor host', () => {
      const wrapper = mount(RmvaMapEditor, { global: { plugins: [i18n] } });
      expect(wrapper.find('[data-plugin-editor="map"]').exists()).toBe(true);
    });
  });

  describe('T12 runtime-loader compatibility', () => {
    it('loads the rmva-support bundle through PluginLoader, resolving surfaces + 13 schemas', async () => {
      const blobUrl = 'blob:rmva-support';
      const createObjectURLMock = vi.fn(() => blobUrl);
      const revokeObjectURLMock = vi.fn();
      vi.stubGlobal('URL', {
        createObjectURL: createObjectURLMock,
        revokeObjectURL: revokeObjectURLMock
      });

      const importRuntimeModuleMock = vi.fn(async () => ({
        RmvaCreationOptions,
        RmvaGodotCreationOptions,
        RmvaMapEditor,
        RmvaMapEventEditor,
        RmvaTilesetPalette,
        exportRmvaProjectCommand,
        scaffoldRmva,
        scaffoldRmvaGodot,
        rmvaAssetLandingProvider,
        insertWalkingWorkflow,
        insertCanonicalWalkingWorkflow,
        insertRmvaH3WalkingE2EWorkflow,
        insertTilemapWorkflow,
        insertOutdoorSceneLayeringWorkflow,
        insertInteriorSceneLayeringWorkflow,
        registerRmvaRuntime: vi.fn(),
        registerRmvaProjectWorkflow: vi.fn()
      }));
      const loader = new PluginLoader(importRuntimeModuleMock);

      const bundledManifest = JSON.stringify({ ...manifest, bundle: 'rmva-support.mjs' });
      const bundleSource =
        'export const RmvaCreationOptions = {}; export const RmvaMapEditor = {}; export const RmvaMapEventEditor = {}; export const RmvaTilesetPalette = {}; export async function importRmvaProjectCommand() {}; export async function exportRmvaProjectCommand() {}; export async function scaffoldRmva() {}; export async function scaffoldRmvaGodot() {}; export const rmvaAssetLandingProvider = { contributionId: "rmva-asset-landing", listTargets: async () => [], prepareLanding: async () => ({}), commitLanding: async () => ({ written: [] }) }; export const insertWalkingWorkflow = async () => ({ status: "refused" }); export const insertCanonicalWalkingWorkflow = async () => ({ status: "refused" }); export const insertRmvaH3WalkingE2EWorkflow = async () => ({ status: "refused" }); export const insertTilemapWorkflow = async () => ({ status: "refused" }); export const insertOutdoorSceneLayeringWorkflow = async () => ({ status: "refused" }); export const insertInteriorSceneLayeringWorkflow = async () => ({ status: "refused" });';
      fsMocks.readTextFileMock.mockImplementation((path: string) => {
        if (path.endsWith('.plugin.json')) {
          return Promise.resolve(bundledManifest);
        }
        if (path.endsWith('.mjs')) {
          return Promise.resolve(bundleSource);
        }
        return Promise.reject(new Error(`Unexpected readTextFile path: ${path}`));
      });

      const result = await loader.loadFromFile('/project/plugins/rmva-support.plugin.json');

      expect(result.errors).toEqual([]);
      expect(result.success).toBe(true);
      expect(importRuntimeModuleMock).toHaveBeenCalledWith(blobUrl);
      expect(createObjectURLMock).toHaveBeenCalledWith(expect.any(Blob));
      expect(revokeObjectURLMock).toHaveBeenCalledWith(blobUrl);

      expect(pluginRegistry.getEditorSurface('map-editor')?.component).toBe('RmvaMapEditor');
      expect(pluginRegistry.getEditorSurface('event-editor')?.component).toBe('RmvaMapEventEditor');
      expect(pluginRegistry.getEditorSurface('palette')?.component).toBe('RmvaTilesetPalette');
      expect(pluginRegistry.getTemplateCanvasWorkflows('rmva').map((workflow) => workflow.id))
        .toEqual(['rmva-tilemap', 'rmva-scene-outdoor', 'rmva-scene-interior', 'rmva-walking-canonical', 'rmva-walking-h3-e2e', 'walking-preset']);
      expect(pluginRegistry.getTemplateCanvasWorkflow('rmva', 'walking-preset')?.factory)
        .toBe(insertWalkingWorkflow);

      const loaded = pluginRegistry.getPlugin('rmva-support');
      expect(loaded?.components.get('RmvaCreationOptions')).toBe(RmvaCreationOptions);
      expect(loaded?.components.get('RmvaMapEditor')).toBe(RmvaMapEditor);
      expect(loaded?.components.get('RmvaMapEventEditor')).toBe(RmvaMapEventEditor);
      expect(loaded?.components.get('RmvaTilesetPalette')).toBe(RmvaTilesetPalette);

      const tableIds = schemaRegistry.getAllTables().map((table) => table.id);
      expect(tableIds).toHaveLength(13);
      for (const id of RMVA_TABLE_IDS) {
        expect(tableIds).toContain(id);
      }
    });
  });
});

class MockResizeObserver {
  observe(): void {
    // jsdom does not implement ResizeObserver; the contribution smoke test only needs mountability.
  }

  disconnect(): void {
    // jsdom does not implement ResizeObserver; the contribution smoke test only needs mountability.
  }
}

function makeCanvasContext(): CanvasRenderingContext2D {
  return {
    beginPath: vi.fn(),
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    lineTo: vi.fn(),
    moveTo: vi.fn(),
    stroke: vi.fn(),
    fillStyle: '',
    globalAlpha: 1,
    lineWidth: 1,
    strokeStyle: ''
  } as unknown as CanvasRenderingContext2D;
}
