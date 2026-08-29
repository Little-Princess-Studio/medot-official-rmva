import { computed, ref, shallowRef, watch, type Ref, type ComputedRef } from 'vue';
import { useProjectStore } from '../../store/useProjectStore';
import { useDatabaseStore } from '../../store/useDatabaseStore';
import { buildTilesetImageIndex, resolveTilesetSheetUrls } from './tilesetResolver';

// Stable empty-result reference for the tilesetNames computed. Returning the SAME
// frozen array from every early-exit branch keeps the watch source reference
// stable, so a re-evaluation that still yields "no names" cannot spuriously fire
// the sheet reload (which scans directories + decodes 9 PNGs).
const EMPTY_NAMES: readonly unknown[] = Object.freeze([]);

/**
 * Shared loader for a map's 9 RMVA tileset sheets [A1,A2,A3,A4,A5,B,C,D,E],
 * resolved from the active map's `@tileset_id` -> `@tileset_names` over the
 * project Graphics and the read-only RTP. Both the unified palette and the map
 * renderer consume this so they can never disagree about which images back the
 * current map (Oracle: one source of truth; future-cache the basename index here).
 */
export interface RmvaSheets {
  /** 9-slot sheet images; a slot is undefined when its name is empty/unresolved. */
  sheetImages: Ref<(HTMLImageElement | undefined)[]>;
  /** The active map's tileset @tileset_names (up to 9 basenames). */
  tilesetNames: ComputedRef<readonly unknown[]>;
  /** Effective tile size in px (RMVA = 32). */
  tileSize: ComputedRef<number>;
  /** Active map's @tileset_id, or undefined for non-RMVA maps. */
  tilesetId: ComputedRef<number | undefined>;
  /** Increments after each successful (re)load so consumers can redraw. */
  generation: Ref<number>;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(image);
    image.src = url;
  });
}

export function useRmvaSheets(): RmvaSheets {
  const store = useProjectStore();
  const databaseStore = useDatabaseStore();

  const sheetImages = shallowRef<(HTMLImageElement | undefined)[]>(new Array(9).fill(undefined));
  const generation = ref(0);
  let loadToken = 0;

  const currentMap = computed(() => store.project.maps[store.currentMapId] ?? null);
  const tilesetId = computed(() => currentMap.value?.tilesetId);
  const tileSize = computed(
    () => currentMap.value?.tileSize || store.project.assetConfig?.globalTileSize || 32
  );

  const tilesetNames = computed<readonly unknown[]>(() => {
    const id = tilesetId.value;
    if (id === undefined || id === null) return EMPTY_NAMES;
    const tilesets = databaseStore.database.tilesets;
    if (!tilesets || typeof tilesets !== 'object') return EMPTY_NAMES;
    const row = (tilesets as Record<string, unknown>)[String(id)];
    if (!row || typeof row !== 'object') return EMPTY_NAMES;
    const names = (row as Record<string, unknown>).tilesetNames;
    return Array.isArray(names) ? names : EMPTY_NAMES;
  });

  async function reload(): Promise<void> {
    const token = ++loadToken;
    const dir = store.project.assetConfig?.tilesetsDir ?? '';
    const rtpPath = store.project.rtpPath;
    const names = tilesetNames.value;

    const index = await buildTilesetImageIndex(dir, rtpPath);
    const urls = resolveTilesetSheetUrls(names, index);

    const sheets: (HTMLImageElement | undefined)[] = new Array(9).fill(undefined);
    for (let slot = 0; slot < 9; slot++) {
      const url = urls[slot];
      if (!url) continue;
      const image = await loadImage(url);
      if (image.width > 0 && image.height > 0) sheets[slot] = image;
    }

    if (token !== loadToken) return; // a newer load superseded this one
    sheetImages.value = sheets;
    generation.value += 1;
  }

  watch(
    () => [
      store.currentMapId,
      tilesetId.value,
      store.project.rtpPath,
      store.project.assetConfig?.tilesetsDir,
      tilesetNames.value,
      store.resourceVersion
    ],
    () => {
      void reload();
    },
    { immediate: true }
  );

  return { sheetImages, tilesetNames, tileSize, tilesetId, generation };
}
