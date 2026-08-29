/**
 * RMVA rich node: Set Weather (RGSS 236).
 *
 * Carries `[type, power, duration, wait]` where type is a Ruby Symbol (:none,
 * :rain, :storm, :snow). The node edits type/power/duration/wait; the coalescer
 * preserves the original Symbol object unless the type is changed. See
 * eventCoalesce `weatherCoalescer`.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_WEATHER_NODE_TYPE } from '../database/eventCoalesce';

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const TYPE_OPTIONS = [
  { label: 'None', value: 'none' },
  { label: 'Rain', value: 'rain' },
  { label: 'Storm', value: 'storm' },
  { label: 'Snow', value: 'snow' }
];

const WAIT_OPTIONS = [
  { label: 'No', value: 0 },
  { label: 'Yes', value: 1 }
];

function currentType(value: unknown): string {
  return typeof value === 'string' && ['none', 'rain', 'storm', 'snow'].includes(value) ? value : 'rain';
}

export default function RmvaWeatherNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_WEATHER_NODE_TYPE,
      name: 'Set Weather',
      icon: '🌧️',
      category: 'rmva',
      description: 'RPG Maker "Set Weather Effect" (change weather type, power, and duration).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;
      const markDirty = (): void => {
        params.__rmvaDirty = true;
        editor.node.updateParam('__rmvaDirty', true);
      };

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '180px';

      main.appendChild(editor.ui.createLabel('Weather Type:'));
      main.appendChild(
        editor.ui.createSelect(TYPE_OPTIONS, currentType(params.weatherType), (val) => {
          const value = currentType(val);
          params.weatherType = value;
          editor.node.updateParam('weatherType', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Power (1-9):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.power, 5)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? Math.max(0, next) : 5;
          params.power = value;
          editor.node.updateParam('power', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Duration (frames):'));
      main.appendChild(
        editor.ui.createInput(String(asNumber(params.duration, 60)), (val) => {
          const next = Number.parseInt(val, 10);
          const value = Number.isFinite(next) ? Math.max(0, next) : 60;
          params.duration = value;
          editor.node.updateParam('duration', value);
          markDirty();
        })
      );

      main.appendChild(editor.ui.createLabel('Wait for Completion:'));
      main.appendChild(
        editor.ui.createSelect(WAIT_OPTIONS, params.wait === true ? 1 : 0, (val) => {
          const value = asNumber(val, 0) === 1;
          params.wait = value;
          editor.node.updateParam('wait', value);
          markDirty();
        })
      );

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_WEATHER_NODE_TYPE,
        params: {
          weatherType: currentType(params.weatherType),
          power: asNumber(params.power, 5),
          duration: asNumber(params.duration, 60),
          wait: params.wait === true
        }
      };
    }
  };
}
