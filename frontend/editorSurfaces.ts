/**
 * RMVA editor-surface components.
 *
 * The named exports below are the runtime-bundle surface for the T12 loader: a
 * `.mjs` built from this module exposes the exact component names the manifest
 * declares, which the loader resolves via `collectRuntimeComponents`.
 */

import { markRaw, type Component } from 'vue';
import RmvaCreationOptionsComponent from './components/RmvaCreationOptions.vue';
import RmvaGodotCreationOptionsComponent from './components/RmvaGodotCreationOptions.vue';
import RmvaMapEditorComponent from './components/RmvaMapEditor.vue';
import RmvaMapEventEditorComponent from './components/RmvaMapEventEditor.vue';
import RmvaTilesetPaletteComponent from './components/RmvaTilesetPalette.vue';
import RgssStageSyncCardComponent from './components/RgssStageSyncCard.vue';

/** Manifest component name for the project-creation RTP configuration surface. */
export const RMVA_CREATION_OPTIONS_COMPONENT = 'RmvaCreationOptions';
/** Manifest component name for the map-editor surface. */
export const RMVA_MAP_EDITOR_COMPONENT = 'RmvaMapEditor';
/** Manifest component name for the map-event page editor surface. */
export const RMVA_EVENT_EDITOR_COMPONENT = 'RmvaMapEventEditor';
/** Manifest component name for the tileset-palette surface. */
export const RMVA_PALETTE_COMPONENT = 'RmvaTilesetPalette';
export const RGSS_STAGE_SYNC_CARD_COMPONENT = 'RgssStageSyncCard';

/** Plugin-provided project-creation RTP configuration component. */
export const RmvaCreationOptions: Component = markRaw(RmvaCreationOptionsComponent);
export const RmvaGodotCreationOptions: Component = markRaw(RmvaGodotCreationOptionsComponent);

/** Plugin-provided map-editor replacement backed by the editor API facade. */
export const RmvaMapEditor: Component = markRaw(RmvaMapEditorComponent);
/** Plugin wrapper that adds RMVA page navigation around the native flow editor. */
export const RmvaMapEventEditor: Component = markRaw(RmvaMapEventEditorComponent);
/** Plugin-provided tileset-palette replacement (left panel) with RMVA A1-E tabs. */
export const RmvaTilesetPalette: Component = markRaw(RmvaTilesetPaletteComponent);
export const RgssStageSyncCard: Component = markRaw(RgssStageSyncCardComponent);

/**
 * Build the component map that {@link registerRmvaSupportPlugin} hands to the
 * PluginRegistry. Components are `markRaw`'d to keep them out of Vue's reactivity
 * graph, mirroring how the runtime PluginLoader stores bundle components.
 */
export function createRmvaEditorComponents(): Map<string, Component> {
  const components = new Map<string, Component>();
  components.set(RMVA_CREATION_OPTIONS_COMPONENT, markRaw(RmvaCreationOptions));
  components.set('RmvaGodotCreationOptions', RmvaGodotCreationOptions);
  components.set(RMVA_MAP_EDITOR_COMPONENT, markRaw(RmvaMapEditor));
  components.set(RMVA_EVENT_EDITOR_COMPONENT, markRaw(RmvaMapEventEditor));
  components.set(RMVA_PALETTE_COMPONENT, markRaw(RmvaTilesetPalette));
  components.set(RGSS_STAGE_SYNC_CARD_COMPONENT, markRaw(RgssStageSyncCard));
  return components;
}
