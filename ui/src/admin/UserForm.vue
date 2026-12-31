<script setup>
/* A new account: one with a password of its own, or one of the directory that gets its role before its first login */
import { reactive, ref } from 'vue';
import { say, send, t } from '../base.js';
import Modal from '../parts/Modal.vue';
import { ROLES } from './values.js';

const emit = defineEmits(['close', 'done']);
const form = reactive({ username: '', display_name: '', email: '', role: 'viewer', source: 'local', password: '', must_change_password: true });
const busy = ref(false), wrong = ref('');
async function save() {
  if (busy.value) return;
  busy.value = true;
  wrong.value = '';
  try { await send('POST', '/admin/users', { ...form, password: form.source === 'local' ? form.password : '' }); say(t('saved')); emit('done'); } catch (e) { wrong.value = e.message; } finally { busy.value = false; }
}
</script>

<template>
  <Modal id="user-window" :label="t('addAccount')" :width="620" stay @close="emit('close')">
    <form id="user-form" class="form-grid" @submit.prevent="save">
      <label>{{ t('source') }}<select v-model="form.source" name="source" class="field"><option value="local">{{ t('sourceLocal') }}</option><option value="ldap">{{ t('sourceLdap') }}</option></select></label>
      <label>{{ t('role') }}<select v-model="form.role" name="role" class="field"><option v-for="[role, name] in ROLES.slice(0, 3)" :key="role" :value="role">{{ t(name) }}</option></select></label>
      <label>{{ t('username') }}<input v-model.trim="form.username" name="username" class="field" type="text" maxlength="128" pattern="[A-Za-z0-9._\-]+" autocomplete="off" autocapitalize="off" spellcheck="false" required autofocus></label>
      <label>{{ t('displayName') }}<input v-model.trim="form.display_name" name="display_name" class="field" type="text" maxlength="200" autocomplete="off"></label>
      <label class="wide">{{ t('email') }}<input v-model.trim="form.email" name="email" class="field" type="email" maxlength="320" autocomplete="off"></label>
      <template v-if="form.source === 'local'">
        <label class="wide">{{ t('password') }}<input v-model="form.password" name="password" class="field" type="password" autocomplete="new-password" required><span class="form-help">{{ t('passwordRules') }}</span></label>
        <label class="tick wide"><input v-model="form.must_change_password" name="must_change_password" type="checkbox"> {{ t('requireChange') }}</label>
      </template>
      <p v-else class="form-help wide">{{ t('ldapPreRegister') }}</p>
      <p v-if="wrong" class="form-error wide" role="alert">{{ wrong }}</p>
    </form>
    <template #foot>
      <button type="button" class="btn-secondary" @click="emit('close')">{{ t('cancel') }}</button>
      <button type="submit" form="user-form" class="btn-primary" :disabled="busy">{{ t('addAccount') }}</button>
    </template>
  </Modal>
</template>
