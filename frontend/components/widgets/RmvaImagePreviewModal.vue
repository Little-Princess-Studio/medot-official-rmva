<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { i18n } from '@core/i18n';

/**
 * Shared full-size image preview modal for RMVA asset widgets. Renders a
 * fixed-position dark overlay centering the image at natural size (clamped to
 * the viewport). Closes on backdrop click, the × button, or Esc. Pairs with
 * {@link useImagePreview}. No Teleport (app convention is `position: fixed`,
 * which already escapes the scrolling form's clipping).
 */
const props = defineProps<{ open: boolean; src: string; alt?: string }>();

const emit = defineEmits<{ (e: 'close'): void }>();

const $t = i18n.global.t;
const backdrop = ref<HTMLElement | null>(null);

const close = (): void => {
  emit('close');
};

watch(
  () => props.open,
  async (isOpen) => {
    if (!isOpen) return;
    await nextTick();
    backdrop.value?.focus();
  }
);
</script>

<template>
  <div
    v-if="open && src"
    ref="backdrop"
    class="rmva-image-preview-modal"
    tabindex="-1"
    role="dialog"
    :aria-label="$t('schemaWidgets.assets.viewFullSize')"
    @click.self="close"
    @keydown.esc.stop.prevent="close"
  >
    <div class="rmva-image-preview-modal__box">
      <button
        type="button"
        class="rmva-image-preview-modal__close"
        :aria-label="$t('common.close')"
        @click="close"
      >
        ×
      </button>
      <img
        :src="src"
        :alt="alt ?? ''"
        class="rmva-image-preview-modal__image"
      >
    </div>
  </div>
</template>

<style scoped>
.rmva-image-preview-modal {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.82);
  backdrop-filter: blur(4px);
  padding: 24px;
}

.rmva-image-preview-modal__box {
  position: relative;
  max-width: 90vw;
  max-height: 90vh;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-canvas, #0d1117);
  box-shadow: none;
  padding: 14px;
}

.rmva-image-preview-modal__close {
  position: absolute;
  top: -14px;
  right: -14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--medot-border, #30363d);
  border-radius: var(--ui-radius, 0px);
  background: var(--medot-raised, #21262d);
  color: var(--medot-text-strong, #e6edf3);
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
  outline: none;
}

.rmva-image-preview-modal__close:hover,
.rmva-image-preview-modal__close:focus-visible {
  border-color: var(--medot-accent, #58a6ff);
  box-shadow: 0 0 0 2px rgb(var(--medot-accent-rgb, 88 166 255) / 0.18);
}

.rmva-image-preview-modal__image {
  display: block;
  max-width: calc(90vw - 28px);
  max-height: calc(90vh - 28px);
  object-fit: contain;
  image-rendering: pixelated;
}
</style>
