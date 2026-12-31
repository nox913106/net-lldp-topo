<script setup>
import { ref, shallowRef } from 'vue'
import AppModal from '../../components/AppModal.vue'
import { API_BASE, apiJson, apiRequest, quiet } from '../../core/api.js'
import { askConfirm } from '../../core/dialogs.js'
import { useDraft } from '../../core/draft.js'
import { parseTime } from '../../core/format.js'
import { t } from '../../core/i18n.js'
import { useLive } from '../../core/live.js'
import { ROLE_KEY, me } from '../../core/session.js'
import AdminCheck from './AdminCheck.vue'
import AdminField from './AdminField.vue'
import AdminSection from './AdminSection.vue'
import TabLoading from './TabLoading.vue'
import { ROLES, stamp, useAction, useTab } from './admin.js'

const users = shallowRef(null)
const { run } = useAction()

// The number of sessions is not announced (every request touches that
// table), hence the shorter timer
const { error, refresh } = useTab(['accounts'], async ctx => {
  const list = await apiRequest(`${API_BASE}/admin/users`, quiet(ctx))
  if (ctx.current()) users.value = list
}, { every: 30, everyLive: 60 })

const auth = useDraft({ idle_minutes: null, absolute_hours: null, lockout_failures: null, lockout_minutes: null })
useLive(['settings'], async ctx => {
  const data = await apiRequest(`${API_BASE}/admin/settings/auth`, quiet(ctx))
  if (ctx.current()) auth.sync(data.value)
})
const saveAuth = () => run(async () => {
  await apiRequest(`${API_BASE}/admin/settings/auth`, apiJson('PUT', auth.form))
  auth.set(auth.form)
}, t('saved'))

const locked = u => u.locked_until && parseTime(u.locked_until) > new Date()

async function change(user, body, input) {
  await run(() => apiRequest(`${API_BASE}/admin/users/${user.id}`, apiJson('PUT', body)), t('saved'))
  await refresh()
  // A refused change leaves the data as it was, so nothing would redraw the
  // box the browser has already ticked
  const now = users.value.find(u => u.id === user.id)
  if (input && now) {
    if (input.type === 'checkbox') input.checked = now.is_active
    else input.value = now.role
  }
}

async function logoutUser(user) {
  await run(() => apiRequest(`${API_BASE}/admin/users/${user.id}/logout`, { method: 'POST' }), t('saved'))
  refresh()
}

async function remove(user) {
  if (!await askConfirm(t('confirmDelete', { name: user.username }), t('deleteAccount'), { danger: true })) return
  await run(() => apiRequest(`${API_BASE}/admin/users/${user.id}`, { method: 'DELETE' }), t('saved'))
  refresh()
}

// The dialogs stay open when the server refuses: a password that is too
// short should not cost the rest of the form
const resetting = ref(null)
async function resetPassword() {
  const { user, password, must_change_password } = resetting.value
  if (await run(() => apiRequest(`${API_BASE}/admin/users/${user.id}/password`,
    apiJson('POST', { password, must_change_password })), t('passwordChanged'))) resetting.value = null
  refresh()
}

const adding = ref(null)
const startAdding = () => {
  adding.value = { username: '', display_name: '', email: '', role: 'viewer', source: 'local', password: '', must_change_password: true }
}
async function add() {
  if (await run(() => apiRequest(`${API_BASE}/admin/users`, apiJson('POST', adding.value)), t('saved'))) adding.value = null
  refresh()
}
</script>

<template>
  <TabLoading v-if="!users" :error="error" />
  <template v-else>
    <AdminSection :title="t('accounts')">
      <template #actions><button id="user-add" type="button" class="btn-save" @click="startAdding">{{ t('addAccount') }}</button></template>
      <p class="admin-hint spaced-below">{{ t('rolesHint') }}</p>
      <div class="admin-table-wrap">
        <table id="users-table" class="admin-table">
          <thead><tr>
            <th>{{ t('username') }}</th><th>{{ t('displayName') }}</th><th>{{ t('source') }}</th><th>{{ t('role') }}</th>
            <th>{{ t('active') }}</th><th>{{ t('lastLogin') }}</th><th>{{ t('sessions') }}</th><th>{{ t('actions') }}</th>
          </tr></thead>
          <tbody>
            <tr v-for="u in users" :key="u.id" :data-id="u.id">
              <td class="mono">{{ u.username }} <span v-if="u.id === me?.id" class="badge accent">me</span></td>
              <td>{{ u.display_name }}<div v-if="u.email" class="admin-hint">{{ u.email }}</div></td>
              <td><span class="badge">{{ t(u.source === 'ldap' ? 'sourceLdap' : 'sourceLocal') }}</span></td>
              <td><select name="role" :value="u.role" :aria-label="t('role')" @change="change(u, { role: $event.target.value }, $event.target)">
                <option v-for="r in ROLES" :key="r" :value="r">{{ t(ROLE_KEY[r]) }}</option>
              </select></td>
              <td><input type="checkbox" name="is_active" :checked="u.is_active" :aria-label="t('active')"
                @change="change(u, { is_active: $event.target.checked }, $event.target)"></td>
              <td class="nw mono">{{ u.last_login_at ? stamp(u.last_login_at) : t('never') }}
                <span v-if="locked(u)" class="badge fail">{{ t('locked') }}</span>
                <span v-if="u.must_change_password" class="badge warn">{{ t('mustChange') }}</span></td>
              <td class="num">{{ u.sessions }}</td>
              <td class="nw">
                <template v-if="u.source === 'local'"><button type="button" class="btn-link" data-act="password"
                  @click="resetting = { user: u, password: '', must_change_password: true }">{{ t('resetPassword') }}</button> · </template>
                <button type="button" class="btn-link" data-act="logout" @click="logoutUser(u)">{{ t('logoutEverywhere') }}</button> ·
                <button type="button" class="btn-link danger" data-act="delete" @click="remove(u)">{{ t('deleteAccount') }}</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </AdminSection>

    <AdminSection :title="t('loginSettings')">
      <form id="auth-form" class="admin-form" @submit.prevent="saveAuth">
        <AdminField :label="t('idleMinutes')"><input v-model.number="auth.form.idle_minutes" type="number" min="5" max="10080" required></AdminField>
        <AdminField :label="t('absoluteHours')"><input v-model.number="auth.form.absolute_hours" type="number" min="1" max="2160" required></AdminField>
        <AdminField :label="t('lockoutFailures')"><input v-model.number="auth.form.lockout_failures" type="number" min="3" max="50" required></AdminField>
        <AdminField :label="t('lockoutMinutes')"><input v-model.number="auth.form.lockout_minutes" type="number" min="1" max="1440" required></AdminField>
        <div class="admin-form-actions wide"><button type="submit" class="btn-save">{{ t('save') }}</button></div>
      </form>
    </AdminSection>
  </template>

  <AppModal v-if="resetting" :title="t('newPasswordFor', { name: resetting.user.username })" modal-class="admin-modal"
    overlay-class="admin-modal-overlay" @close="resetting = null">
    <AdminField :label="t('newPassword')"><input v-model="resetting.password" type="password" name="password" autocomplete="new-password" @keydown.enter="resetPassword"></AdminField>
    <p class="admin-hint">{{ t('passwordRules') }}</p>
    <AdminCheck v-model="resetting.must_change_password" :label="t('requireChange')" />
    <template #footer>
      <button type="button" class="btn-secondary" @click="resetting = null">{{ t('cancel') }}</button>
      <button type="button" class="btn-save" data-act="ok" @click="resetPassword">{{ t('resetPassword') }}</button>
    </template>
  </AppModal>

  <AppModal v-if="adding" :title="t('addAccount')" modal-class="admin-modal" overlay-class="admin-modal-overlay" @close="adding = null">
    <div class="admin-form">
      <AdminField :label="t('username')"><input v-model="adding.username" type="text" name="username" autocomplete="off" spellcheck="false"></AdminField>
      <AdminField :label="t('displayName')"><input v-model="adding.display_name" type="text" name="display_name"></AdminField>
      <AdminField :label="t('email')"><input v-model="adding.email" type="text" name="email"></AdminField>
      <AdminField :label="t('role')"><select v-model="adding.role" name="role">
        <option v-for="r in ROLES.slice(0, 3)" :key="r" :value="r">{{ t(ROLE_KEY[r]) }}</option>
      </select></AdminField>
      <AdminField :label="t('source')"><select v-model="adding.source" name="source">
        <option value="local">{{ t('sourceLocal') }}</option><option value="ldap">{{ t('sourceLdap') }}</option>
      </select></AdminField>
      <AdminField :label="t('password')"><input v-model="adding.password" type="password" name="password" autocomplete="new-password"></AdminField>
    </div>
    <p class="admin-hint">{{ t('passwordRules') }} {{ t('ldapPreRegister') }}</p>
    <AdminCheck v-model="adding.must_change_password" :label="t('requireChange')" />
    <template #footer>
      <button type="button" class="btn-secondary" @click="adding = null">{{ t('cancel') }}</button>
      <button type="button" class="btn-save" data-act="ok" @click="add">{{ t('addAccount') }}</button>
    </template>
  </AppModal>
</template>
