<script setup>
/* Something that cannot be undone, or that hands out the data: type a word, or the password, or both. A wrong password is said here, and the window stays.
     work({ confirm, password }) does it */
import { reactive, ref } from 'vue';
import { t } from '../base.js';
import Modal from '../parts/Modal.vue';

const props = defineProps({ title: String, ok: String, word: String, password: Boolean, danger: Boolean, work: Function });
const emit = defineEmits(['close']);
const form = reactive({ confirm: '', password: '' }), busy = ref(false), wrong = ref('');
async function go() {
  if (busy.value) return;
  busy.value = true;
  wrong.value = '';
  try { await props.work({ ...form }); emit('close'); } catch (e) { wrong.value = e.message; } finally { busy.value = false; }
}
</script>

<template>
  <Modal :label="title" :width="520" stay @close="emit('close')">
    <form id="confirm-form" class="form-grid one" @submit.prevent="go">
      <slot />
      <label v-if="word">{{ t('typeToConfirm', { word }) }}<input v-model.trim="form.confirm" name="confirm" class="field" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" autofocus></label>
      <label v-if="password">{{ t('yourPassword') }}<input v-model="form.password" name="password" class="field" type="password" autocomplete="current-password" :autofocus="!word || null"></label>
      <p v-if="wrong" class="form-error" role="alert">{{ wrong }}</p>
    </form>
    <template #foot>
      <button type="button" class="btn-secondary" @click="emit('close')">{{ t('cancel') }}</button>
      <button type="submit" form="confirm-form" class="btn-primary" :class="{ danger }" :disabled="busy || (word && form.confirm !== word) || (password && !form.password)">{{ ok }}</button>
    </template>
  </Modal>
</template>
