<script setup>
/* Accounts: who may come in, and as what */
import { ref, shallowRef } from 'vue';
import { get, me, say, send, t } from '../base.js';
import { useLive } from '../live.js';
import { vCards } from '../parts/cards.js';
import { sure } from '../parts/dialogs.js';
import { useSettings } from '../parts/form.js';
import Panel from '../parts/Panel.vue';
import Failed from './Failed.vue';
import PasswordForm from './PasswordForm.vue';
import UserForm from './UserForm.vue';
import { ROLES, stamp } from './values.js';

const users = shallowRef(null), adding = ref(false), renewing = shallowRef(null), working = ref(new Set());
const state = useLive(['accounts'], async how => { users.value = await get('/admin/users', how); }, { every: 30000 });
const locked = u => u.locked_until && new Date(u.locked_until) > new Date();

/** One change to one account; the others can go on meanwhile */
async function change(u, work, done = t('saved')) {
  if (working.value.has(u.id)) return false;
  working.value.add(u.id);
  try { await work(); say(done); return true; } catch (e) { say(e.message, 'error'); return false; } finally {
    working.value.delete(u.id);
    state.refresh();
  }
}
/** Refused (the last administrator, or yourself)? Then the field shows what is still so. */
async function setRole(u, field) {
  const role = field.value;
  if (!await change(u, () => send('PUT', `/admin/users/${u.id}`, { role }))) field.value = u.role;
}
async function setActive(u, box) {
  const is_active = box.checked;
  if (!await change(u, () => send('PUT', `/admin/users/${u.id}`, { is_active }))) box.checked = u.is_active;
}
const logOut = u => change(u, () => send('POST', `/admin/users/${u.id}/logout`));
async function remove(u) {
  if (await sure(t('confirmDelete', { name: u.username }), { title: t('deleteAccount'), ok: t('deleteAccount'), danger: true })) change(u, () => send('DELETE', `/admin/users/${u.id}`));
}

const { form, loaded, busy, save } = useSettings(['system'], { idle_minutes: 480, absolute_hours: 168, lockout_failures: 5, lockout_minutes: 15 },
  async how => (await get('/admin/settings/auth', how)).value, values => send('PUT', '/admin/settings/auth', values));
</script>

<template>
  <Failed :state="state" />
  <Panel id="accounts" :title="t('accounts')">
    <template #actions><button id="user-add" type="button" class="btn-primary" @click="adding = true">{{ t('addAccount') }}</button></template>
    <p class="admin-hint">{{ t('rolesHint') }}</p>
    <div v-if="users" class="admin-table-wrap">
      <table id="users-table" v-cards class="admin-table cards">
        <thead><tr><th>{{ t('username') }}</th><th>{{ t('displayName') }}</th><th>{{ t('source') }}</th><th>{{ t('role') }}</th><th>{{ t('accountActive') }}</th><th>{{ t('lastLogin') }}</th><th>{{ t('sessions') }}</th><th>{{ t('actions') }}</th></tr></thead>
        <tbody>
          <tr v-for="u in users" :key="u.id" :class="{ inactive: !u.is_active }">
            <td class="mono">{{ u.username }} <span v-if="u.id === me?.id" class="badge accent">{{ t('thisIsYou') }}</span></td>
            <td>{{ u.display_name }}<div v-if="u.email" class="admin-hint">{{ u.email }}</div></td>
            <td><span class="badge">{{ t(u.source === 'ldap' ? 'sourceLdap' : 'sourceLocal') }}</span></td>
            <td><select class="field" :value="u.role" :disabled="working.has(u.id)" :aria-label="t('role')" @change="setRole(u, $event.target)"><option v-for="[role, name] in ROLES" :key="role" :value="role">{{ t(name) }}</option></select></td>
            <td><input type="checkbox" :checked="u.is_active" :disabled="working.has(u.id)" :aria-label="t('accountActive')" @change="setActive(u, $event.target)"></td>
            <td class="mono">{{ u.last_login_at ? stamp(u.last_login_at) : t('never') }} <span v-if="locked(u)" class="badge fail">{{ t('locked') }}</span> <span v-if="u.must_change_password" class="badge warn">{{ t('mustChange') }}</span></td>
            <td class="num">{{ u.sessions }}</td>
            <td>
              <div class="row-actions">
                <button v-if="u.source === 'local'" type="button" class="btn-link" @click="renewing = u">{{ t('resetPassword') }}</button>
                <button type="button" class="btn-link" :disabled="working.has(u.id)" @click="logOut(u)">{{ t('logoutEverywhere') }}</button>
                <button type="button" class="btn-link danger" :disabled="working.has(u.id)" @click="remove(u)">{{ t('deleteAccount') }}</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else-if="!state.error" class="admin-hint">{{ t('loading') }}</p>
  </Panel>
  <Panel id="login-policy" :title="t('loginSettings')">
    <form @submit.prevent="save">
      <fieldset :disabled="!loaded">
        <div class="form-grid">
          <label>{{ t('idleMinutes') }}<input v-model.number="form.idle_minutes" name="idle_minutes" class="field" type="number" min="5" max="10080" required></label>
          <label>{{ t('absoluteHours') }}<input v-model.number="form.absolute_hours" name="absolute_hours" class="field" type="number" min="1" max="2160" required></label>
          <label>{{ t('lockoutFailures') }}<input v-model.number="form.lockout_failures" name="lockout_failures" class="field" type="number" min="3" max="50" required></label>
          <label>{{ t('lockoutMinutes') }}<input v-model.number="form.lockout_minutes" name="lockout_minutes" class="field" type="number" min="1" max="1440" required></label>
        </div>
        <div class="btn-row"><button type="submit" class="btn-primary" :disabled="busy">{{ t('save') }}</button></div>
      </fieldset>
    </form>
  </Panel>
  <UserForm v-if="adding" @close="adding = false" @done="adding = false; state.refresh()" />
  <PasswordForm v-if="renewing" :user="renewing" @close="renewing = null" @done="renewing = null; state.refresh()" />
</template>
