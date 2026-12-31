<script setup>
/* One question of dialogs.js */
import { ref } from 'vue';
import { t } from '../base.js';
import Modal from './Modal.vue';

const props = defineProps({ q: Object });
const text = ref(props.q.value || ''), checked = ref(!!props.q.checked);
function answer() {
  if (!props.q.field) props.q.answer(true);
  else if (text.value.trim()) props.q.answer({ text: text.value.trim(), checked: checked.value });
}
</script>

<template>
  <Modal :label="q.title || t('confirm')" :width="420" :stay="q.field" @close="q.answer(q.none)">
    <form :id="'question-' + q.id" @submit.prevent="answer">
      <p class="question-text">{{ q.text }}</p>
      <input v-if="q.field" v-model="text" class="field" type="text" autofocus :aria-label="q.text">
      <label v-if="q.check" class="tick"><input v-model="checked" type="checkbox">{{ q.check }}</label>
    </form>
    <template #foot>
      <button type="button" class="btn-secondary" @click="q.answer(q.none)">{{ t('cancel') }}</button>
      <button type="submit" :form="'question-' + q.id" class="btn-primary" :class="{ danger: q.danger }" :disabled="q.field && !text.trim()" :autofocus="!q.field || null">{{ q.ok || t('confirm') }}</button>
    </template>
  </Modal>
</template>
