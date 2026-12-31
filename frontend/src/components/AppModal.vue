<script setup>
import { onMounted, onUnmounted, useTemplateRef } from 'vue'
import { openDialogs } from '../core/dialogs.js'
import { t } from '../core/i18n.js'

defineProps({
  title: { type: String, required: true },
  width: { type: String, default: null },
  // A click beside it closes it. Not for a form: what was typed is gone.
  dismissable: Boolean,
  overlayClass: { type: String, default: '' },
  modalClass: { type: String, default: '' },
})
const emit = defineEmits(['close'])

const box = useTemplateRef('box')

function onKey(event) {
  // Only the one on top: a question can be asked over an open form
  const all = document.querySelectorAll('.modal-overlay')
  if (event.key === 'Escape' && all[all.length - 1]?.contains(box.value)) {
    event.stopImmediatePropagation()
    emit('close')
  }
}

onMounted(() => {
  openDialogs.value += 1
  document.addEventListener('keydown', onKey, true)
  box.value.querySelector('.modal-body input, .modal-body textarea')?.focus()
})
onUnmounted(() => {
  openDialogs.value -= 1
  document.removeEventListener('keydown', onKey, true)
})
</script>

<template>
  <Teleport to="body">
    <div class="modal-overlay active" :class="overlayClass" @click.self="dismissable && emit('close')">
      <div ref="box" class="modal" :class="modalClass" :style="width ? { width } : null"
        role="dialog" aria-modal="true" :aria-label="title">
        <div class="modal-header">
          <h3>{{ title }}</h3>
          <button type="button" class="modal-close" :aria-label="t('close')" @click="emit('close')">×</button>
        </div>
        <div class="modal-body"><slot /></div>
        <div v-if="$slots.footer" class="modal-footer"><slot name="footer" /></div>
      </div>
    </div>
  </Teleport>
</template>
