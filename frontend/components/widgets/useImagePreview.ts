import { ref, type Ref } from 'vue';

/**
 * Shared full-size image preview state for RMVA asset widgets. Each image
 * widget calls `open(url, alt)` (typically from a right-click `@contextmenu`)
 * to show the source graphic at full size in {@link RmvaImagePreviewModal}.
 *
 * Kept tiny and per-widget (each widget owns its own instance) so there is no
 * cross-widget global state; the modal renders with `position: fixed` so it is
 * never clipped by the scrolling form.
 */
export interface ImagePreviewController {
  isOpen: Ref<boolean>;
  src: Ref<string>;
  alt: Ref<string>;
  open: (src: string, alt?: string) => void;
  close: () => void;
}

export function useImagePreview(): ImagePreviewController {
  const isOpen = ref(false);
  const src = ref('');
  const alt = ref('');

  const open = (nextSrc: string, nextAlt = ''): void => {
    if (!nextSrc) return; // never open an empty/missing image
    src.value = nextSrc;
    alt.value = nextAlt;
    isOpen.value = true;
  };

  const close = (): void => {
    isOpen.value = false;
  };

  return { isOpen, src, alt, open, close };
}
