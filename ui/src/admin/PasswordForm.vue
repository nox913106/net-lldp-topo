<script setup>
/* A new password for somebody else's local account. Everywhere the account is logged in, it is logged out. */
import { ref } from 'vue';
import { say, send, t } from '../base.js';
import Modal from '../parts/Modal.vue';

const props = defineProps({ user: Object });
const emit = defineEmits(['close', 'done']);
const password = ref(''), change = ref(true), busy = ref(false), wrong = ref('');
async function save() {
  if (busy.value) return;
  busy.value = true;
  wrong.value = '';
  try { await send('POST', `/admin/users/${props.user.id}/password`, { password: password.value, must_change_password: change.value }); say(t('passwordChanged')); emit('done'); } catch (e) { wrong.value = e.message; } finally { busy.value = false; }
}
</script>

<template>
  <Modal id="password-window" :label="t('newPasswordFor', { name: user.username })" :width="460" stay @close="emit('close')">
    <form id="password-form" class="form-grid one" @submit.prevent="save">
      <label>{{ t('newPassword') }}<input v-model="password" name="password" class="field" type="password" autocomplete="new-password" required autofocus><span class="form-help">{{ t('passwordRules') }}</span></label>
      <label class="tick"><input v-model="change" name="must_change_password" type="checkbox"> {{ t('requireChange') }}</label>
      <p v-if="wrong" class="form-error" role="alert">{{ wrong }}</p>
    </form>
    <template #foot>
      <button type="button" class="btn-secondary" @click="emit('close')">{{ t('cancel') }}</button>
      <button type="submit" form="password-form" class="btn-primary" :disabled="busy">{{ t('resetPassword') }}</button>
    </template>
  </Modal>
</template>
