import { readDir } from '@tauri-apps/plugin-fs';
import { joinPaths } from '@core/utils/path';

/** Reference installed sheets in a new game's first tileset without copying assets. */
export async function configureRtpSeed(seed: Record<string, Record<string, unknown>>, rtpPath: string): Promise<void> {
  const graph = seed['Tilesets.rvdata2'];
  if (!Array.isArray(graph?.items)) throw new Error('RMVA seed is missing its tileset table');
  const row: unknown = graph.items[1];
  if (typeof row !== 'object' || row === null || !('ivars' in row)
    || typeof row.ivars !== 'object' || row.ivars === null) throw new Error('RMVA seed is missing its first tileset');
  const files = (await readDir(joinPaths(rtpPath, 'Graphics', 'Tilesets')))
    .filter((entry) => entry.isFile && /\.png$/i.test(entry.name))
    .map((entry) => entry.name.replace(/\.png$/i, ''))
    .sort((left, right) => left.localeCompare(right));
  const names = ['A1', 'A2', 'A3', 'A4', 'A5', 'B', 'C', 'D', 'E'].map((slot) =>
    files.find((name) => name.toLowerCase() === `outside_${slot.toLowerCase()}`)
    ?? files.find((name) => name.toLowerCase().endsWith(`_${slot.toLowerCase()}`))
    ?? ''
  );
  if (!names.some(Boolean)) throw new Error('The RTP folder has no VX Ace tileset sheets named *_A1.png through *_E.png');
  Object.assign(row.ivars, { '@name': 'RTP', '@tileset_names': { __class: 'Array', items: names } });
}
