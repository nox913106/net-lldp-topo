<script setup>
import { computed, ref, shallowRef } from 'vue'
import AppModal from '../../components/AppModal.vue'
import { API_BASE, apiJson, apiRequest, quiet } from '../../core/api.js'
import { askConfirm } from '../../core/dialogs.js'
import { useDraft } from '../../core/draft.js'
import { lang, t } from '../../core/i18n.js'
import AdminCheck from './AdminCheck.vue'
import AdminField from './AdminField.vue'
import AdminSection from './AdminSection.vue'
import RunnerBanner from './RunnerBanner.vue'
import TabLoading from './TabLoading.vue'
import { bytes, stamp, useAction, useTab, watchJob } from './admin.js'

const data = shallowRef(null)
const { form, set, sync } = useDraft({ enabled: false, frequency: 'daily', weekday: 0, time: '02:00', keep: null })
const { busy, run } = useAction()
const available = computed(() => data.value.runner.available)

const { error, refresh } = useTab(['settings'], async ctx => {
  const answer = await apiRequest(`${API_BASE}/admin/backups`, quiet(ctx))
  if (!ctx.current()) return
  sync(answer.settings)
  data.value = answer
}, { every: 30, everyLive: 30 }) // backups are files: nothing announces them

// 0 is Monday, as in Python; 2024-01-01 was one
const weekdays = computed(() => [0, 1, 2, 3, 4, 5, 6].map(d =>
  new Date(2024, 0, 1 + d).toLocaleDateString(lang.value, { weekday: 'long' })))

const save = () => run(async () => {
  await apiRequest(`${API_BASE}/admin/settings/backup`, apiJson('PUT', form))
  set(form)
  refresh() // the next run follows from it
}, t('saved'))

const backUp = () => run(async () => {
  const { job } = await apiRequest(`${API_BASE}/admin/backups`, { method: 'POST' })
  watchJob(job, 'backup', () => refresh())
})

// Downloading and restoring ask for the operator's own password again
const asking = ref(null) // { act: 'download' | 'restore', name, password, confirm }
const ask = (act, name) => { asking.value = { act, name, password: '', confirm: '' } }

async function answerAsked() {
  const { act, name, password, confirm } = asking.value
  if (act === 'download') {
    if (await run(() => download(name, password))) asking.value = null
    return
  }
  const result = await run(() => apiRequest(`${API_BASE}/admin/backups/${encodeURIComponent(name)}/restore`,
    apiJson('POST', { password, confirm })))
  if (!result) return
  asking.value = null
  watchJob(result.job, 'restore', () => refresh())
}

async function download(name, password) {
  const response = await fetch(`${API_BASE}/admin/backups/${encodeURIComponent(name)}/download`, apiJson('POST', { password }))
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).detail || `HTTP ${response.status}`)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(await response.blob())
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}

async function remove(name) {
  if (!await askConfirm(t('confirmDeleteBackup', { name }), t('deleteAccount'), { danger: true })) return
  const result = await run(() => apiRequest(`${API_BASE}/admin/backups/${encodeURIComponent(name)}`, { method: 'DELETE' }))
  if (result) watchJob(result.job, 'delete-backup', () => refresh())
}
</script>

<template>
  <TabLoading v-if="!data" :error="error" />
  <template v-else>
    <RunnerBanner :runner="data.runner" />
    <AdminSection :title="t('backupSchedule')">
      <form id="backup-form" class="admin-form" @submit.prevent="save">
        <div class="wide"><AdminCheck v-model="form.enabled" :label="t('backupEnabled')" /></div>
        <AdminField :label="t('frequency')"><select v-model="form.frequency" name="frequency">
          <option value="daily">{{ t('daily') }}</option><option value="weekly">{{ t('weekly') }}</option>
        </select></AdminField>
        <AdminField v-if="form.frequency === 'weekly'" :label="t('weekday')"><select v-model="form.weekday" name="weekday">
          <option v-for="(name, d) in weekdays" :key="d" :value="d">{{ name }}</option>
        </select></AdminField>
        <AdminField :label="t('at')"><input v-model="form.time" type="time" name="time" required></AdminField>
        <AdminField :label="t('keep')"><input v-model.number="form.keep" type="number" name="keep" min="1" max="365" required></AdminField>
        <p class="admin-hint wide">{{ t('backupHint') }}<template v-if="data.next_run"> {{ t('nextRun') }}：{{ stamp(data.next_run) }}</template></p>
        <div class="admin-form-actions wide"><button type="submit" class="btn-save" :disabled="busy">{{ t('save') }}</button></div>
      </form>
    </AdminSection>

    <AdminSection :title="`${t('backups')}（${data.items.length}）`">
      <template #actions><button id="backup-now" type="button" class="btn-save" :disabled="!available || busy" @click="backUp">{{ t('backupNow') }}</button></template>
      <p v-if="data.disk" class="admin-hint spaced-below"><code>{{ data.dir }}</code> · {{ bytes(data.total_size) }} · {{ t('diskFree', { free: bytes(data.disk.free), total: bytes(data.disk.total) }) }}</p>
      <div v-if="!data.items.length" class="admin-empty">{{ t('none') }}</div>
      <div v-else class="admin-table-wrap">
        <table id="backup-table" class="admin-table">
          <thead><tr><th>{{ t('time') }}</th><th>{{ t('trigger') }}</th><th>{{ t('size') }}</th><th>{{ t('actions') }}</th></tr></thead>
          <tbody>
            <tr v-for="b in data.items" :key="b.name">
              <td class="nw mono">{{ stamp(b.time) }}<div class="admin-hint">{{ b.name }}</div></td>
              <td>{{ t(`trig_${b.trigger || 'cli'}`) }}<template v-if="b.by"> · <span class="mono">{{ b.by }}</span></template></td>
              <td class="num">{{ bytes(b.size) }}</td>
              <td class="nw">
                <button type="button" class="btn-link" :disabled="!b.readable" @click="ask('download', b.name)">{{ t('download') }}</button> ·
                <button type="button" class="btn-link" :disabled="!available" @click="ask('restore', b.name)">{{ t('restore') }}</button> ·
                <button type="button" class="btn-link danger" :disabled="!available" @click="remove(b.name)">{{ t('deleteAccount') }}</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </AdminSection>
  </template>

  <AppModal v-if="asking" :title="`${t(asking.act)} ${asking.name}`" modal-class="admin-modal" overlay-class="admin-modal-overlay" @close="asking = null">
    <template v-if="asking.act === 'restore'">
      <div class="admin-banner fail">{{ t('restoreWarn') }}</div>
      <AdminField :label="t('typeToConfirm', { word: 'RESTORE' })"><input v-model="asking.confirm" type="text" name="confirm" autocomplete="off"></AdminField>
    </template>
    <p v-else class="admin-hint">{{ t('reauthHint') }}</p>
    <AdminField :label="t('yourPassword')"><input v-model="asking.password" type="password" name="password" autocomplete="current-password" @keydown.enter="answerAsked"></AdminField>
    <template #footer>
      <button type="button" class="btn-secondary" @click="asking = null">{{ t('cancel') }}</button>
      <button type="button" :class="asking.act === 'restore' ? 'btn-danger' : 'btn-save'" :disabled="busy" @click="answerAsked">{{ t(asking.act) }}</button>
    </template>
  </AppModal>
</template>
