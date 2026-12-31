<script setup>
/* Is everything well? What the last check found, the check on the host, and what root was asked to do. */
import { computed, shallowRef } from 'vue';
import { get, send, t } from '../base.js';
import { useLive } from '../live.js';
import { useSettings, useWork } from '../parts/form.js';
import Panel from '../parts/Panel.vue';
import Failed from './Failed.vue';
import HealthItem from './HealthItem.vue';
import JobBadge from './JobBadge.vue';
import Jobs from './Jobs.vue';
import Runner from './Runner.vue';
import { jobTime, stamp, watchJob } from './values.js';

const data = shallowRef(null), jobs = shallowRef([]);
const state = useLive(['system', 'jobs'], async how => {
  const [health, recent] = await Promise.all([get('/admin/health', how), get('/admin/jobs?limit=15', how)]);
  data.value = health;
  jobs.value = recent.items;
});
const last = computed(() => data.value?.last), doctor = computed(() => data.value?.doctor);
const abnormal = computed(() => last.value?.items.filter(i => ['warn', 'fail'].includes(i.level)) || []);
const groups = computed(() => {
  const all = new Map();
  for (const i of last.value?.items || []) all.set(i.group, [...(all.get(i.group) || []), i]);
  return all;
});
const LEVELS = [['ok', 'levelOk'], ['info', 'levelInfo'], ['warn', 'levelWarn'], ['fail', 'levelFail']];

const checking = useWork(), asking = useWork();
const check = () => checking.run(async () => { await send('POST', '/admin/health/run'); await state.refresh(); });
const askDoctor = () => asking.run(async () => watchJob((await send('POST', '/admin/doctor')).job, 'doctor'));
const { form, loaded, busy, save } = useSettings(['system'],
  { enabled: true, interval_hours: 6, cert_warn_days: 30, disk_warn_percent: 85, backup_max_age_hours: 48, notify_ok: false },
  async how => (await get('/admin/settings/health', how)).value, values => send('PUT', '/admin/settings/health', values));
</script>

<template>
  <Failed :state="state" />
  <Panel id="health" :title="t('healthCheck')">
    <template #actions><button id="health-run" type="button" class="btn-primary" :disabled="checking.busy.value" @click="check">{{ t('runNow') }}</button></template>
    <template v-if="last">
      <p class="admin-hint health-line">{{ t('lastChecked') }}：{{ stamp(last.at) }}（{{ t(last.trigger === 'manual' ? 'manual' : 'scheduled') }}）
        <template v-for="[level, name] in LEVELS" :key="level"><span v-if="last.counts[level]" class="health-count"><span class="badge" :class="level">{{ t(name) }}</span> {{ last.counts[level] }}</span></template>
      </p>
      <div v-if="abnormal.length" id="health-abnormal" class="admin-banner" :class="last.counts.fail ? 'fail' : 'warn'">
        <strong>{{ t('needsAttention') }}（{{ abnormal.length }}）</strong>
        <table class="admin-table"><tbody><HealthItem v-for="(i, n) in abnormal" :key="n" :item="i" /></tbody></table>
      </div>
      <p v-else class="admin-banner ok">{{ t('allOk') }}</p>
      <h3 class="sub-title">{{ t('allItems') }}</h3>
      <div class="admin-table-wrap">
        <table id="health-items" class="admin-table">
          <tbody v-for="[group, items] in groups" :key="group"><tr class="group-row"><th colspan="3" scope="rowgroup">{{ group }}</th></tr><HealthItem v-for="(i, n) in items" :key="n" :item="i" /></tbody>
        </table>
      </div>
    </template>
    <p v-else class="admin-hint">{{ t(data ? 'noHealthYet' : 'loading') }}</p>
  </Panel>
  <Panel id="doctor" :title="t('doctorTitle')">
    <template #actions><button id="doctor-run" type="button" class="btn-secondary" :disabled="!data?.runner.available || asking.busy.value" @click="askDoctor">{{ t('runDoctor') }}</button></template>
    <Runner :runner="data?.runner" />
    <p class="admin-hint">{{ t('doctorHint') }}</p>
    <p v-if="doctor" class="admin-hint job-state">{{ jobTime(doctor) }} <JobBadge :state="doctor.state" /> <button type="button" class="btn-link" @click="watchJob(doctor.id, 'doctor')">{{ t('jobLog') }}</button></p>
  </Panel>
  <Panel id="health-settings" :title="t('healthSettings')">
    <form @submit.prevent="save">
      <fieldset :disabled="!loaded">
        <div class="form-grid">
          <label class="tick wide"><input v-model="form.enabled" name="enabled" type="checkbox"> {{ t('switchedOn') }}</label>
          <label>{{ t('healthEnabled') }}<input v-model.number="form.interval_hours" name="interval_hours" class="field" type="number" min="1" max="168" required></label>
          <label>{{ t('certWarnDays') }}<input v-model.number="form.cert_warn_days" name="cert_warn_days" class="field" type="number" min="1" max="365" required></label>
          <label>{{ t('diskWarn') }}<input v-model.number="form.disk_warn_percent" name="disk_warn_percent" class="field" type="number" min="50" max="99" required></label>
          <label>{{ t('backupMaxAge') }}<input v-model.number="form.backup_max_age_hours" name="backup_max_age_hours" class="field" type="number" min="1" max="2160" required></label>
          <label class="tick wide"><input v-model="form.notify_ok" name="notify_ok" type="checkbox"> {{ t('healthNotifyOk') }}</label>
          <p class="form-help wide">{{ t('healthHint') }}</p>
        </div>
        <div class="btn-row"><button type="submit" class="btn-primary" :disabled="busy">{{ t('save') }}</button></div>
      </fieldset>
    </form>
  </Panel>
  <Panel id="jobs" :title="t('jobs')"><Jobs :items="jobs" /></Panel>
</template>
