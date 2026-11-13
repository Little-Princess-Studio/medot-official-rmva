import { describe,expect,it,vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { i18n } from '@core/i18n';
import RmvaTilesetFlagsWidget from './RmvaTilesetFlagsWidget.vue';
vi.mock('../../tilesetResolver',()=>({buildTilesetImageIndex:async()=>new Map(),resolveTilesetSheetUrls:()=>[]}));
describe('tileset flag edits',()=>{
  it('changes only selected bits while retaining unknown bits, dimensions and other tiles',async()=>{
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null);
    const data=Array(8192).fill(0);data[0]=0x800000;data[1]=0x48;
    const original={xsize:8192,ysize:1,zsize:1,data,custom:'keep'};
    const wrapper=mount(RmvaTilesetFlagsWidget,{props:{field:{name:'flags',label:'Flags',type:'json'},modelValue:original},global:{plugins:[createPinia(),i18n]}});
    await wrapper.find('input[type=checkbox]').setValue(false);
    const emitted=wrapper.emitted('update:modelValue')?.[0]?.[0] as typeof original;
    expect(emitted).toEqual({...original,data:[0x800001,...data.slice(1)]});expect(original.data[0]).toBe(0x800000);
    wrapper.unmount();vi.restoreAllMocks();
  });
});
