import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createAssetPickerInput } from './assetPickerInput';

describe('createAssetPickerInput', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('builds a wrapper containing one input bound to a datalist', () => {
    const wrapper = createAssetPickerInput({ subfolder: 'Characters', value: 'Actor1', onChange: () => undefined });
    const input = wrapper.querySelector('input');
    const datalist = wrapper.querySelector('datalist');
    const preview = wrapper.querySelector('img');
    expect(input).not.toBeNull();
    expect(datalist).not.toBeNull();
    expect(preview).not.toBeNull();
    expect(input?.getAttribute('list')).toBe(datalist?.id);
    expect(input?.value).toBe('Actor1');
  });

  it('hides the preview for an empty asset name', () => {
    const wrapper = createAssetPickerInput({ subfolder: 'Characters', value: '', onChange: () => undefined });
    expect(wrapper.querySelector('img')?.style.display).toBe('none');
  });

  it('does not create a preview when disabled', () => {
    const wrapper = createAssetPickerInput({ subfolder: 'Characters', value: 'Actor1', onChange: () => undefined, showPreview: false });
    expect(wrapper.querySelector('img')).toBeNull();
  });

  it('constrains the preview so large sheets cannot expand a node', () => {
    const wrapper = createAssetPickerInput({ subfolder: 'Characters', value: '', onChange: () => undefined });
    const preview = wrapper.querySelector('img');
    expect(preview?.style.objectFit).toBe('contain');
    expect(preview?.style.maxHeight).toBe('96px');
  });

  it('carries the sdk-input class so it inherits the host dark theme', () => {
    // Without this class the raw-DOM input falls back to the browser default
    // white background, clashing with every `editor.ui.createInput` field.
    const wrapper = createAssetPickerInput({ subfolder: 'Characters', value: '', onChange: () => undefined });
    expect(wrapper.querySelector('input')?.className).toBe('sdk-input');
  });

  it('fires onChange with the free-text value on input', () => {
    const changes: string[] = [];
    const wrapper = createAssetPickerInput({ subfolder: 'Faces', value: '', onChange: (v) => changes.push(v) });
    const input = wrapper.querySelector('input');
    if (!(input instanceof HTMLInputElement)) throw new Error('expected an input');
    input.value = 'Custom$Name';
    input.dispatchEvent(new Event('input'));
    expect(changes).toEqual(['Custom$Name']);
  });

  it('applies the placeholder', () => {
    const wrapper = createAssetPickerInput({ subfolder: 'Characters', value: '', onChange: () => undefined, placeholder: 'e.g. Actor1' });
    expect(wrapper.querySelector('input')?.placeholder).toBe('e.g. Actor1');
  });

  it('assigns a unique datalist id per instance', () => {
    const a = createAssetPickerInput({ subfolder: 'Characters', value: '', onChange: () => undefined });
    const b = createAssetPickerInput({ subfolder: 'Characters', value: '', onChange: () => undefined });
    const idA = a.querySelector('datalist')?.id;
    const idB = b.querySelector('datalist')?.id;
    expect(idA).toBeTruthy();
    expect(idA).not.toBe(idB);
  });

  it('degrades to a plain input when no project graphics dir is set', () => {
    // Default project store has an empty graphics dir → no listing, no throw.
    const wrapper = createAssetPickerInput({ subfolder: 'Characters', value: 'X', onChange: () => undefined });
    expect(wrapper.querySelector('input')?.value).toBe('X');
    // The datalist exists but stays empty (populate is best-effort).
    expect(wrapper.querySelector('datalist')?.querySelectorAll('option').length).toBe(0);
  });

  it('does not throw without an active pinia and leaves the input usable', () => {
    setActivePinia(undefined);
    const changes: string[] = [];
    const wrapper = createAssetPickerInput({ subfolder: 'Characters', value: 'Actor1', onChange: (value) => changes.push(value) });
    const input = wrapper.querySelector('input');
    if (!(input instanceof HTMLInputElement)) throw new Error('expected an input');

    input.value = 'Actor2';
    input.dispatchEvent(new Event('input'));

    expect(changes).toEqual(['Actor2']);
  });
});
