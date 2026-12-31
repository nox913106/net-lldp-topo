<script setup>
import { computed, reactive, shallowRef } from 'vue'
import { API_BASE, apiJson, apiRequest, quiet } from '../../core/api.js'
import { useDraft } from '../../core/draft.js'
import { t } from '../../core/i18n.js'
import AdminCheck from './AdminCheck.vue'
import AdminField from './AdminField.vue'
import AdminSection from './AdminSection.vue'
import JobsTable from './JobsTable.vue'
import RunnerBanner from './RunnerBanner.vue'
import TabLoading from './TabLoading.vue'
import { jobState, stamp, useAction, useTab, watchJob } from './admin.js'

const LEVELS = { ok: 'levelOk', info: 'levelInfo', warn: 'levelWarn', fail: 'levelFail' }

const data = shallowRef(null)
const jobs = shallowRef([])
const { form, set, sync } = useDraft({
  enabled: false, interval_hours: null, cert_warn_days: null, disk_warn_percent: null, backup_max_age_hours: null, notify_ok: false,
})
const actions = reactive({ check: useAction(), doctor: useAction(), save: useAction() })

const { error, refresh } = useTab(['settings'], async ctx => {
  const [health, list] = await Promise.all([
    apiRequest(`${API_BASE}/admin/health`, quiet(ctx)),
    apiRequest(`${API_BASE}/admin/jobs?limit=15`, quiet(ctx)),
  ])
  if (!ctx.current()) return
  data.value = health
  jobs.value = list.items
  sync(health.settings)
}, { every: 30, everyLive: 30 }) // jobs are files: nothing announces them

const last = computed(() => data.value?.last)
const abnormal = computed(() => last.value.items.filter(i => i.level === 'warn' || i.level === 'fail'))
const groups = computed(() => {
  const found = new Map()
  for (const item of last.value.items) found.set(item.group, [...(found.get(item.group) || []), item])
  return [...found]
})

const check = () => actions.check.run(async () => {
  await apiRequest(`${API_BASE}/admin/health/run`, { method: 'POST' })
  await refresh()
})
const doctor = () => actions.doctor.run(async () => {
  const { job } = await apiRequest(`${API_BASE}/admin/doctor`, { method: 'POST' })
  watchJob(job, 'doctor', () => refresh())
})
const save = () => actions.save.run(async () => {
  await apiRequest(`${API_BASE}/admin/settings/health`, apiJson('PUT', form))
  set(form)
}, t('saved'))
</script>

<template>
  <TabLoading v-if="!data" :error="error" />
  <template v-else>
    <AdminSection :title="t('healthCheck')">
      <template #actions><button id="health-run" type="button" class="btn-save" :disabled="actions.check.busy" @click="check">{{ t('runNow') }}</button></template>
      <p v-if="!last" class="admin-hint">{{ t('noHealthYet') }}</p>
      <template v-else>
        <p class="admin-hint">{{ t('lastChecked') }}：{{ stamp(last.at) }}（{{ t(last.trigger === 'manual' ? 'manual' : 'scheduled') }}）
          <template v-for="(label, key) in LEVELS" :key="key"><template v-if="last.counts[key]"><span class="badge" :class="key">{{ t(label) }}</span> {{ last.counts[key] }}&nbsp;</template></template></p>
        <div v-if="abnormal.length" class="admin-banner spaced" :class="last.counts.fail ? 'fail' : 'warn'">
          <strong>{{ t('needsAttention') }}（{{ abnormal.length }}）</strong>
          <table class="admin-table"><tbody>
            <tr v-for="(i, n) in abnormal" :key="n">
              <td class="nw"><span class="badge" :class="i.level">{{ t(LEVELS[i.level]) }}</span></td><td class="nw">{{ i.name }}</td>
              <td>{{ i.detail }}<div v-if="i.hint" class="admin-hint"><code>{{ i.hint }}</code></div></td>
            </tr>
          </tbody></table>
        </div>
        <div v-else class="admin-banner spaced ok">{{ t('allOk') }}</div>
        <h3 class="admin-sub">{{ t('allItems') }}</h3>
        <div class="admin-table-wrap"><table class="admin-table"><tbody>
          <template v-for="[name, items] in groups" :key="name">
            <tr class="group-row"><th colspan="3">{{ name }}</th></tr>
            <tr v-for="(i, n) in items" :key="n">
              <td class="nw"><span class="badge" :class="i.level">{{ t(LEVELS[i.level]) }}</span></td><td class="nw">{{ i.name }}</td>
              <td>{{ i.detail }}<div v-if="i.hint" class="admin-hint"><code>{{ i.hint }}</code></div></td>
            </tr>
          </template>
        </tbody></table></div>
      </template>
    </AdminSection>

    <AdminSection :title="t('doctorTitle')">
      <template #actions><button id="doctor-run" type="button" class="btn-secondary" :disabled="!data.runner.available || actions.doctor.busy" @click="doctor">{{ t('runDoctor') }}</button></template>
      <RunnerBanner :runner="data.runner" />
      <p class="admin-hint">{{ t('doctorHint') }}</p>
      <p v-if="data.doctor" class="admin-hint spaced">{{ stamp(data.doctor.finished_at || data.doctor.requested_at) }}
        <span class="badge" :class="jobState(data.doctor.state).level">{{ jobState(data.doctor.state).text }}</span>
        <button type="button" class="btn-link" @click="watchJob(data.doctor.id, 'doctor')">{{ t('jobLog') }}</button></p>
    </AdminSection>

    <AdminSection :title="t('healthSettings')">
      <form id="health-form" class="admin-form" @submit.prevent="save">
        <AdminCheck v-model="form.enabled" :label="t('healthSettings')" />
        <AdminField :label="t('healthEnabled')"><input v-model.number="form.interval_hours" type="number" min="1" max="168" required></AdminField>
        <AdminField :label="t('certWarnDays')"><input v-model.number="form.cert_warn_days" type="number" min="1" max="365" required></AdminField>
        <AdminField :label="t('diskWarn')"><input v-model.number="form.disk_warn_percent" type="number" min="50" max="99" required></AdminField>
        <AdminField :label="t('backupMaxAge')"><input v-model.number="form.backup_max_age_hours" type="number" min="1" max="2160" required></AdminField>
        <AdminCheck v-model="form.notify_ok" :label="t('healthNotifyOk')" />
        <p class="admin-hint wide">{{ t('healthHint') }}</p>
        <div class="admin-form-actions wide"><button type="submit" class="btn-save" :disabled="actions.save.busy">{{ t('save') }}</button></div>
      </form>
    </AdminSection>

    <AdminSection :title="t('jobs')"><JobsTable :jobs="jobs" /></AdminSection>
  </template>
</template>
