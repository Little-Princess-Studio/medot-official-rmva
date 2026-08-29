/**
 * RMVA rich node: Shop Processing (RGSS 302 + 605 rows).
 *
 * Existing goods can be edited in place, but rows cannot be added or removed:
 * their count determines the retained 302/605 command-run shape.
 */

import type { MedotPlugin, MedotEditor, NodeContext } from '@core/plugins/types/sdk';
import { RMVA_SHOP_NODE_TYPE } from '../database/eventCoalesce';
import { createDbRefSelect } from './dbRefSelect';

const GOODS_TYPE_OPTIONS = [
  { label: 'Item', value: 0 },
  { label: 'Weapon', value: 1 },
  { label: 'Armor', value: 2 }
];

const PRICE_TYPE_OPTIONS = [
  { label: 'Standard price', value: 0 },
  { label: 'Specify price', value: 1 }
];

const PURCHASE_ONLY_OPTIONS = [
  { label: 'Buy and sell', value: 0 },
  { label: 'Purchase only', value: 1 }
];

interface ShopGood {
  readonly goodsType: number;
  readonly itemId: number;
  readonly priceType: number;
  readonly price: number;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function isShopGood(value: unknown): value is ShopGood {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return 'goodsType' in value
    && 'itemId' in value
    && 'priceType' in value
    && 'price' in value
    && typeof value.goodsType === 'number'
    && typeof value.itemId === 'number'
    && typeof value.priceType === 'number'
    && typeof value.price === 'number';
}

function readGoods(value: unknown): readonly ShopGood[] {
  return Array.isArray(value) ? value.filter(isShopGood) : [];
}

function goodsTableId(goodsType: number): string {
  if (goodsType === 1) return 'weapons';
  if (goodsType === 2) return 'armors';
  return 'items';
}

export default function RmvaShopNode(editor: MedotEditor): MedotPlugin {
  return {
    metadata: {
      type: RMVA_SHOP_NODE_TYPE,
      name: 'Shop Processing',
      icon: '?',
      category: 'rmva',
      description: 'RPG Maker "Shop Processing" (edits the existing goods rows and purchase-only setting).',
      inputs: [{ id: 'in', label: 'In', position: 'top' }],
      outputs: [{ id: 'out', label: 'Next', position: 'bottom' }]
    },

    render(container: HTMLElement, context: NodeContext) {
      const params = context.params;
      const markDirty = (): void => {
        params.__rmvaDirty = true;
        editor.node.updateParam('__rmvaDirty', true);
      };
      const updateGood = (index: number, update: Partial<ShopGood>): void => {
        const goods = readGoods(params.goods);
        const current = goods[index];
        if (current === undefined) return;
        const updatedGoods = goods.map((good, goodIndex) => goodIndex === index ? { ...good, ...update } : good);
        params.goods = updatedGoods;
        editor.node.updateParam('goods', updatedGoods);
        markDirty();
      };

      const main = document.createElement('div');
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.gap = '6px';
      main.style.minWidth = '220px';

      main.appendChild(editor.ui.createLabel('Shop mode:'));
      main.appendChild(
        editor.ui.createSelect(PURCHASE_ONLY_OPTIONS, params.purchaseOnly === true ? 1 : 0, (val) => {
          const purchaseOnly = asNumber(val, 0) === 1;
          params.purchaseOnly = purchaseOnly;
          editor.node.updateParam('purchaseOnly', purchaseOnly);
          markDirty();
        })
      );

      readGoods(params.goods).forEach((good, index) => {
        main.appendChild(editor.ui.createLabel(`Good ${index + 1}:`));
        main.appendChild(editor.ui.createLabel('Type:'));
        main.appendChild(
          editor.ui.createSelect(GOODS_TYPE_OPTIONS, good.goodsType, (val) => {
            updateGood(index, { goodsType: asNumber(val, 0) });
            editor.node.refresh();
          })
        );
        main.appendChild(editor.ui.createLabel('Item:'));
        main.appendChild(
          createDbRefSelect({ tableId: goodsTableId(good.goodsType), value: good.itemId, valueKind: 'number', onChange: (value) => {
            updateGood(index, { itemId: Number(value) });
          } })
        );
        main.appendChild(editor.ui.createLabel('Price type:'));
        main.appendChild(
          editor.ui.createSelect(PRICE_TYPE_OPTIONS, good.priceType, (val) => {
            updateGood(index, { priceType: asNumber(val, 0) === 0 ? 0 : 1 });
          })
        );
        main.appendChild(editor.ui.createLabel('Price:'));
        main.appendChild(
          editor.ui.createInput(String(good.price), (val) => {
            const price = Number.parseInt(val, 10);
            updateGood(index, { price: Number.isFinite(price) ? price : 0 });
          })
        );
      });

      container.appendChild(main);
    },

    serialize(params: Record<string, unknown>) {
      return {
        opcode: RMVA_SHOP_NODE_TYPE,
        params: {
          goods: readGoods(params.goods),
          purchaseOnly: params.purchaseOnly === true
        }
      };
    }
  };
}
