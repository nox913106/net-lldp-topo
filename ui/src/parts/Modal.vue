<script setup>
/* A window over the page. Esc, the ✕ and a press beside it close it, the uppermost one only.
     stay   something is written in it: a press beside it does not close it */
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { t } from '../base.js';

defineOptions({ inheritAttrs: false });       // they go on the overlay, which is not where Vue would look: it is at the end of <body>
defineProps({ label: String, width: Number, stay: Boolean });
const emit = defineEmits(['close']);
const all = ref(null), before = document.activeElement;
const key = e => {
  if (e.key !== 'Escape' || e.isComposing) return;
  const open = document.querySelectorAll('[data-modal]');
  if (open[open.length - 1] === all.value) { e.stopImmediatePropagation(); emit('close'); }
};
onMounted(() => { document.addEventListener('keydown', key, true); all.value.querySelector('[autofocus], .btn-close')?.focus(); });
onBeforeUnmount(() => { document.removeEventListener('keydown', key, true); if (before?.isConnected) before.focus({ preventScroll: true }); });
</script>

<template>
  <Teleport to="body">
    <div ref="all" v-bind="$attrs" class="hierarchy-modal-overlay" data-modal @mousedown.self="stay || emit('close')">
      <div class="hierarchy-modal" :style="width && { maxWidth: width + 'px' }" role="dialog" aria-modal="true" :aria-label="label">
        <div class="hierarchy-modal-header"><h2><slot name="title">{{ label }}</slot></h2><button type="button" class="btn-close" :aria-label="t('close')" @click="emit('close')">×</button></div>
        <div class="hierarchy-modal-body"><slot /></div>
        <div class="hierarchy-modal-footer"><slot name="foot"><button type="button" class="btn-secondary" @click="emit('close')">{{ t('close') }}</button></slot></div>
      </div>
    </div>
  </Teleport>
</template>
