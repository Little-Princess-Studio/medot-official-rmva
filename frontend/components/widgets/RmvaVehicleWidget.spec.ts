import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { i18n } from '@core/i18n';
import { useProjectStore } from '@core/store/useProjectStore';
import RmvaVehicleWidget from './RmvaVehicleWidget.vue';

const cleanup: (() => void)[] = [];
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open',''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null);
});
afterEach(() => { cleanup.splice(0).forEach(fn => fn()); });
function mountVehicle() {
  const value = {characterName:'Vehicle',characterIndex:0,bgm:{name:'Airship',volume:90,pitch:100,fade:5},startMapId:2,startX:12,startY:8,note:'keep'};
  const pinia = createPinia(); setActivePinia(pinia); i18n.global.locale.value = 'en';
  useProjectStore().project.maps['2'] = {width:30,height:30,tileSize:32,name:'Map 2',layers:[],events:{}};
  const root = document.createElement('div'); document.body.append(root);
  const emitted: unknown[] = [];
  const app = createApp({render: () => h(RmvaVehicleWidget,{field:{name:'boat',label:'Boat',type:'json'},modelValue:value,'onUpdate:modelValue':(next:unknown)=>{emitted.push(next);}})});
  app.use(pinia); app.use(i18n); app.mount(root); cleanup.push(()=>{app.unmount();root.remove();});
  return {root,value,emitted};
}
describe('vehicle semantic editor',()=>{
  it('renders character, audio and map summaries without rewriting its model',async()=>{
    const {root,emitted}=mountVehicle();await nextTick();
    expect(root.textContent).toContain('Vehicle');expect(root.textContent).toContain('Airship');expect(root.textContent).toContain('Map 2');
    expect(root.querySelector('input[data-vehicle-field]')).toBeNull();expect(emitted).toEqual([]);
  });
  it('applies an immutable numeric audio change and preserves unknown nested fields',async()=>{
    const {root,value,emitted}=mountVehicle();await nextTick();
    const trigger=root.querySelector<HTMLButtonElement>('.command-object > button');if(!trigger)throw new Error('Missing audio trigger');
    trigger.click();await nextTick();
    const dialog=root.querySelector<HTMLDialogElement>('.command-object > dialog[open]');if(!dialog)throw new Error('Missing audio dialog');
    const slider=dialog.querySelector<HTMLInputElement>('.object-dialog__body > .command-object > label input[type=range]');if(!slider)throw new Error('Missing audio volume');
    slider.value='75';slider.dispatchEvent(new Event('input',{bubbles:true}));
    const apply=[...dialog.querySelectorAll<HTMLButtonElement>(':scope > footer button')].find(button=>button.textContent==='Apply');if(!apply)throw new Error('Missing apply');apply.click();await nextTick();
    expect(emitted).toEqual([{...value,bgm:{...value.bgm,volume:75}}]);expect(value.bgm.volume).toBe(90);
  });
  it('cancels an audio draft without emitting or changing coordinates',async()=>{
    const {root,value,emitted}=mountVehicle();await nextTick();
    root.querySelector<HTMLButtonElement>('.command-object > button')?.click();await nextTick();
    [...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(button=>button.textContent==='Cancel')?.click();await nextTick();
    expect(emitted).toEqual([]);expect(value.startX).toBe(12);expect(value.startY).toBe(8);
  });
});
