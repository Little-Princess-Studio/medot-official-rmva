/**
 * Shared DOM helper: editable database-reference inputs with native `<datalist>`
 * suggestions. Nodes render with raw DOM, so this keeps database IDs editable
 * while presenting readable `"id: name"` options when data is available.
 */

import { useDatabaseStore } from '../../../store/useDatabaseStore';

let datalistSeq = 0;

type ValueKind = 'number' | 'string';

interface DbReference {
  id: string | number;
  name: string;
}

export interface DbRefSelectConfig {
  tableId: string;
  value: unknown;
  onChange: (value: string | number) => void;
  valueKind: ValueKind;
  placeholder?: string;
}

export interface SwitchVarSelectConfig {
  kind: 'switches' | 'variables';
  value: unknown;
  onChange: (value: string | number) => void;
  valueKind?: ValueKind;
  placeholder?: string;
}

function listRows(tableId: string): DbReference[] {
  try {
    const table = useDatabaseStore().database[tableId];
    if (!table || typeof table !== 'object' || Array.isArray(table)) return [];

    return Object.entries(table).flatMap(([rowKey, row]) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return [];
      const fields = row as Record<string, unknown>;
      return [{ id: String(fields.id ?? rowKey), name: String(fields.name ?? '') }];
    });
  } catch {
    return [];
  }
}

function listSwitchesOrVariables(kind: 'switches' | 'variables'): DbReference[] {
  try {
    const names = useDatabaseStore().database.system?.['1']?.[kind];
    if (!Array.isArray(names)) return [];
    return names.map((name, index) => ({ id: index + 1, name: String(name ?? '') }));
  } catch {
    return [];
  }
}

function optionLabel(reference: DbReference, emptyNameLabel?: string): string {
  if (reference.name.length > 0) return `${reference.id}: ${reference.name}`;
  return `${reference.id}: ${emptyNameLabel ?? ''}`;
}

function createReferenceSelect(
  references: DbReference[],
  value: unknown,
  valueKind: ValueKind,
  onChange: (value: string | number) => void,
  placeholder: string | undefined,
  emptyNameLabel?: string
): HTMLElement {
  const wrapper = document.createElement('div');
  const input = document.createElement('input');
  input.type = 'text';
  // Reuse the host's SDK input theme (see PluginNodeHost's `:deep(.sdk-input)`)
  // so this raw-DOM control matches every `editor.ui.createInput` field instead
  // of falling back to the browser's default white background.
  input.className = 'sdk-input';
  if (placeholder !== undefined) input.placeholder = placeholder;

  const currentId = value === undefined || value === null ? '' : String(value);
  const currentReference = references.find((reference) => String(reference.id) === currentId);
  input.value = currentReference ? optionLabel(currentReference, emptyNameLabel) : currentId;

  const listId = `rmva-db-ref-list-${datalistSeq}`;
  datalistSeq += 1;
  input.setAttribute('list', listId);

  const datalist = document.createElement('datalist');
  datalist.id = listId;
  for (const reference of references) {
    const option = document.createElement('option');
    option.value = optionLabel(reference, emptyNameLabel);
    datalist.appendChild(option);
  }

  input.addEventListener('input', () => {
    const match = /^\s*(\d+)/.exec(input.value);
    if (!match) return;
    const id = valueKind === 'number' ? Number(match[1]) : match[1];
    onChange(id);
  });

  wrapper.appendChild(input);
  wrapper.appendChild(datalist);
  return wrapper;
}

export function createDbRefSelect(config: DbRefSelectConfig): HTMLElement {
  return createReferenceSelect(
    listRows(config.tableId),
    config.value,
    config.valueKind,
    config.onChange,
    config.placeholder
  );
}

export function createSwitchVarSelect(config: SwitchVarSelectConfig): HTMLElement {
  return createReferenceSelect(
    listSwitchesOrVariables(config.kind),
    config.value,
    config.valueKind ?? 'number',
    config.onChange,
    config.placeholder,
    '(未命名)'
  );
}
