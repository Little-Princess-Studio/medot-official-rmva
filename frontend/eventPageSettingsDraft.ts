import type { EventDefinition } from '@core/types/eventFile';
import type { JsonGraph } from './eventCommands';
import { newEventPage, pageGraph } from './database/eventPage';
import { RmvaPageViewError } from './eventPageView';

export function nativePageSettings(root: unknown, eventId: string, index: number): JsonGraph {
  const events = pageGraph(root)?.ivars?.['@events'];
  const pairs = events && typeof events === 'object' && 'entries' in events && Array.isArray(events.entries) ? events.entries : [];
  const pair = pairs.find(entry => Array.isArray(entry) && Number(entry[0]) === Number(eventId));
  const pages = (Array.isArray(pair) ? pageGraph(pair[1], root) : null)?.ivars?.['@pages'];
  const items = pages && typeof pages === 'object' && 'items' in pages && Array.isArray(pages.items) ? pages.items : [];
  return pageGraph(items[index], root) ?? newEventPage();
}

/** Stage native settings without publishing page summaries before save succeeds. */
export function withRmvaPageSettings(document: EventDefinition, settings: JsonGraph): EventDefinition {
  const values = settings.ivars ?? {};
  for (const [key, min, max] of [['@move_type', 0, 3], ['@move_speed', 1, 6], ['@move_frequency', 1, 5], ['@priority_type', 0, 2], ['@trigger', 0, 4]] as const) {
    const value = values[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new RmvaPageViewError(`Invalid event page setting: ${key}`);
  }
  return { ...document, templateData: { ...document.templateData, page: settings } };
}
