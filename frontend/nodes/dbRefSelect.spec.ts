import { afterEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useDatabaseStore } from '../../../store/useDatabaseStore';
import { createDbRefSelect, createSwitchVarSelect } from './dbRefSelect';

function seedActors(): void {
  setActivePinia(createPinia());
  const store = useDatabaseStore();
  store.setRow('actors', '1', { id: '1', name: 'Ralph' });
  store.setRow('actors', '2', { id: '2', name: 'Ulrika' });
}

function getInput(wrapper: HTMLElement): HTMLInputElement {
  const input = wrapper.querySelector('input');
  if (!(input instanceof HTMLInputElement)) throw new Error('expected an input');
  return input;
}

afterEach(() => {
  document.body.innerHTML = '';
  setActivePinia(undefined);
});

describe('database reference selects', () => {
  it('lists normal table rows and displays the matching initial value', () => {
    seedActors();
    const wrapper = createDbRefSelect({ tableId: 'actors', value: 1, valueKind: 'number', onChange: () => undefined });
    const options = [...wrapper.querySelectorAll('option')].map((option) => option.value);

    expect(options).toEqual(['1: Ralph', '2: Ulrika']);
    expect(getInput(wrapper).value).toBe('1: Ralph');
  });

  it('keeps a missing ID as a bare editable value', () => {
    seedActors();
    const wrapper = createDbRefSelect({ tableId: 'actors', value: 7, valueKind: 'number', onChange: () => undefined });

    expect(getInput(wrapper).value).toBe('7');
    expect([...wrapper.querySelectorAll('option')].map((option) => option.value)).toEqual(['1: Ralph', '2: Ulrika']);
  });

  it('degrades to an enabled plain input for an empty database', () => {
    setActivePinia(createPinia());
    const wrapper = createDbRefSelect({ tableId: 'actors', value: '', valueKind: 'string', onChange: () => undefined });

    expect(wrapper.querySelectorAll('option')).toHaveLength(0);
    expect(getInput(wrapper).disabled).toBe(false);
  });

  it('returns a selected ID using the requested number type', () => {
    seedActors();
    const changes: Array<string | number> = [];
    const input = getInput(createDbRefSelect({ tableId: 'actors', value: 1, valueKind: 'number', onChange: (value) => changes.push(value) }));
    input.value = '2: Ulrika';
    input.dispatchEvent(new Event('input'));

    expect(changes).toEqual([2]);
    expect(typeof changes[0]).toBe('number');
  });

  it('allows manually entered missing IDs', () => {
    seedActors();
    const changes: Array<string | number> = [];
    const input = getInput(createDbRefSelect({ tableId: 'actors', value: 1, valueKind: 'number', onChange: (value) => changes.push(value) }));
    input.value = '99';
    input.dispatchEvent(new Event('input'));

    expect(changes).toEqual([99]);
  });

  it('does not write garbage text', () => {
    seedActors();
    const changes: Array<string | number> = [];
    const input = getInput(createDbRefSelect({ tableId: 'actors', value: 1, valueKind: 'number', onChange: (value) => changes.push(value) }));
    input.value = 'abc';
    input.dispatchEvent(new Event('input'));

    expect(changes).toEqual([]);
  });

  it('maps zero-indexed switch names to one-indexed IDs', () => {
    setActivePinia(createPinia());
    useDatabaseStore().database.system = {
      '1': { gameTitle: '', versionId: 1, switches: ['', '剧情完成'] }
    };
    const wrapper = createSwitchVarSelect({ kind: 'switches', value: 2, onChange: () => undefined });

    expect([...wrapper.querySelectorAll('option')].map((option) => option.value)).toEqual(['1: (未命名)', '2: 剧情完成']);
  });

  it('does not throw without an active pinia and remains usable', () => {
    expect(() => createDbRefSelect({ tableId: 'actors', value: 7, valueKind: 'number', onChange: () => undefined })).not.toThrow();
    const wrapper = createDbRefSelect({ tableId: 'actors', value: 7, valueKind: 'number', onChange: () => undefined });

    expect(getInput(wrapper).value).toBe('7');
    expect(getInput(wrapper).disabled).toBe(false);
  });

  it('carries the sdk-input class so it inherits the host dark theme', () => {
    // Without this class the raw-DOM input falls back to the browser default
    // white background, clashing with every `editor.ui.createInput` field.
    seedActors();
    const refWrapper = createDbRefSelect({ tableId: 'actors', value: 1, valueKind: 'number', onChange: () => undefined });
    expect(getInput(refWrapper).className).toBe('sdk-input');

    const switchWrapper = createSwitchVarSelect({ kind: 'switches', value: 1, onChange: () => undefined });
    expect(getInput(switchWrapper).className).toBe('sdk-input');
  });
});
