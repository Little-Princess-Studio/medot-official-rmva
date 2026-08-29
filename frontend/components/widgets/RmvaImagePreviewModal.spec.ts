import { afterEach, describe, expect, it } from 'vitest';
import { createApp, h, type App } from 'vue';
import RmvaImagePreviewModal from './RmvaImagePreviewModal.vue';
import { useImagePreview } from './useImagePreview';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
});

const mount = (component: ReturnType<typeof h> | (() => ReturnType<typeof h>)) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const app = createApp({ render: typeof component === 'function' ? component : () => component });
  app.mount(root);
  mountedApps.push(app);
  mountedRoots.push(root);
  return root;
};

describe('useImagePreview', () => {
  it('opens with a src and closes', () => {
    const ctrl = useImagePreview();
    expect(ctrl.isOpen.value).toBe(false);
    ctrl.open('asset://x.png', 'X');
    expect(ctrl.isOpen.value).toBe(true);
    expect(ctrl.src.value).toBe('asset://x.png');
    expect(ctrl.alt.value).toBe('X');
    ctrl.close();
    expect(ctrl.isOpen.value).toBe(false);
  });

  it('refuses to open with an empty src', () => {
    const ctrl = useImagePreview();
    ctrl.open('');
    expect(ctrl.isOpen.value).toBe(false);
  });
});

describe('RmvaImagePreviewModal', () => {
  it('renders the image when open and not when closed', () => {
    const closedRoot = mount(h(RmvaImagePreviewModal, { open: false, src: 'asset://a.png', alt: 'A' }));
    expect(closedRoot.querySelector('.rmva-image-preview-modal')).toBeNull();

    const openRoot = mount(h(RmvaImagePreviewModal, { open: true, src: 'asset://a.png', alt: 'A' }));
    const img = openRoot.querySelector<HTMLImageElement>('.rmva-image-preview-modal__image');
    expect(img).not.toBeNull();
    expect(img?.src).toContain('a.png');
  });

  it('does not render when open but src is empty', () => {
    const root = mount(h(RmvaImagePreviewModal, { open: true, src: '', alt: '' }));
    expect(root.querySelector('.rmva-image-preview-modal')).toBeNull();
  });

  it('emits close on the close button and on backdrop click', async () => {
    let closed = 0;
    const root = mount(() =>
      h(RmvaImagePreviewModal, { open: true, src: 'asset://a.png', onClose: () => { closed += 1; } })
    );
    root.querySelector<HTMLButtonElement>('.rmva-image-preview-modal__close')?.click();
    expect(closed).toBe(1);

    const backdrop = root.querySelector<HTMLElement>('.rmva-image-preview-modal');
    backdrop?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    // backdrop click only closes when the target IS the backdrop (.self); a click
    // dispatched on the element itself satisfies that.
    expect(closed).toBe(2);
  });
});
