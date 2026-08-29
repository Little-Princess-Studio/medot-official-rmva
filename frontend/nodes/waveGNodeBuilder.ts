import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { createAssetPickerInput } from './assetPickerInput';
import { createDbRefSelect } from './dbRefSelect';

type SelectOption = { label: string; value: number };

type WaveGNumberField = {
  kind: 'number';
  key: string;
  label: string;
  fallback: number;
};

type WaveGDbReferenceField = {
  kind: 'db-reference';
  key: string;
  label: string;
  fallback: number;
  tableId: string;
};

type WaveGTextField = {
  kind: 'text';
  key: string;
  label: string;
  fallback: string;
};

type WaveGAssetField = {
  kind: 'asset';
  key: string;
  label: string;
  fallback: string;
  subfolder: string;
};

type WaveGSelectField = {
  kind: 'select';
  key: string;
  label: string;
  fallback: number;
  options: readonly SelectOption[];
};

type WaveGBooleanSelectField = {
  kind: 'boolean-select';
  key: string;
  label: string;
  options: readonly SelectOption[];
};

type WaveGField = WaveGNumberField | WaveGDbReferenceField | WaveGTextField | WaveGAssetField | WaveGSelectField | WaveGBooleanSelectField;

export interface WaveGNodeConfig {
  type: string;
  name: string;
  description: string;
  fields: readonly WaveGField[];
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

export function createWaveGNode(config: WaveGNodeConfig): (editor: MedotEditor) => MedotPlugin {
  return (editor: MedotEditor): MedotPlugin => ({
    metadata: {
      type: config.type,
      name: config.name,
      icon: '?',
      category: 'rmva',
      description: config.description,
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

      for (const field of config.fields) {
        main.appendChild(editor.ui.createLabel(field.label));
        if (field.kind === 'number') {
          main.appendChild(editor.ui.createInput(String(asNumber(params[field.key], field.fallback)), (input) => {
            const parsed = Number.parseInt(input, 10);
            const value = Number.isFinite(parsed) ? parsed : field.fallback;
            params[field.key] = value;
            editor.node.updateParam(field.key, value);
            markDirty();
          }));
        } else if (field.kind === 'db-reference') {
          main.appendChild(createDbRefSelect({ tableId: field.tableId, value: asNumber(params[field.key], field.fallback), valueKind: 'number', onChange: (value) => {
            params[field.key] = value;
            editor.node.updateParam(field.key, value);
            markDirty();
          } }));
        } else if (field.kind === 'text') {
          main.appendChild(editor.ui.createInput(asString(params[field.key], field.fallback), (value) => {
            params[field.key] = value;
            editor.node.updateParam(field.key, value);
            markDirty();
          }));
        } else if (field.kind === 'asset') {
          main.appendChild(createAssetPickerInput({ subfolder: field.subfolder, value: asString(params[field.key], field.fallback), onChange: (value) => {
            params[field.key] = value;
            editor.node.updateParam(field.key, value);
            markDirty();
          } }));
        } else if (field.kind === 'select') {
          main.appendChild(editor.ui.createSelect([...field.options], asNumber(params[field.key], field.fallback), (input) => {
            const value = asNumber(input, field.fallback);
            params[field.key] = value;
            editor.node.updateParam(field.key, value);
            markDirty();
          }));
        } else {
          main.appendChild(editor.ui.createSelect([...field.options], params[field.key] === true ? 1 : 0, (input) => {
            const value = asNumber(input, 0) === 1;
            params[field.key] = value;
            editor.node.updateParam(field.key, value);
            markDirty();
          }));
        }
      }
      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      const serialized: Record<string, unknown> = {};
      for (const field of config.fields) {
        serialized[field.key] = field.kind === 'text' || field.kind === 'asset'
          ? asString(params[field.key], field.fallback)
          : field.kind === 'boolean-select'
            ? params[field.key] === true
            : asNumber(params[field.key], field.fallback);
      }
      return { opcode: config.type, params: serialized };
    }
  });
}
