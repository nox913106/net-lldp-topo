<script setup>
import AppModal from './AppModal.vue'
import { answer, dialog, toastState } from '../core/dialogs.js'
import { t } from '../core/i18n.js'
</script>

<template>
  <AppModal v-if="dialog" :key="dialog.title + dialog.message" :title="dialog.title" width="400px"
    overlay-class="app-question" @close="answer(dialog.kind === 'confirm' ? false : null)">
    <p>{{ dialog.message }}</p>
    <input v-if="dialog.kind === 'prompt'" v-model="dialog.input" type="text" class="app-question-input"
      :aria-label="dialog.message" @keydown.enter="answer(dialog.input)">
    <template #footer>
      <button type="button" class="btn-secondary" @click="answer(dialog.kind === 'confirm' ? false : null)">{{ t('cancel') }}</button>
      <button type="button" :class="dialog.danger ? 'btn-danger' : 'btn-primary'" data-answer="yes"
        @click="answer(dialog.kind === 'confirm' ? true : dialog.input)">{{ t('confirm') }}</button>
    </template>
  </AppModal>
  <div v-show="toastState.shown" class="admin-toast" :class="{ error: toastState.error }" role="status">{{ toastState.message }}</div>
</template>
