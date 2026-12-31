<script setup>
/* Backups: when they are made, which there are, and putting one back */
import { computed, shallowRef } from 'vue';
import { ask, get, lang, send, t } from '../base.js';
import { useLive } from '../live.js';
import { vCards } from '../parts/cards.js';
import { sure } from '../parts/dialogs.js';
import { useSettings, useWork } from '../parts/form.js';
import Panel from '../parts/Panel.vue';
import Confirm from './Confirm.vue';
import Failed from './Failed.vue';
import JobBadge from './JobBadge.vue';
import Runner from './Runner.vue';
import { bytes, saveFile, stamp, watchJob } from './values.js';

const data = shallowRef(null), picked = shallowRef(null);        // picked: { name, what: download | restore }
const state = useLive(['jobs', 'system'], async how => { data.value = await get('/admin/backups', how); });
const ready = computed(() => !!data.value?.runner.available && !data.value.busy);
const { form, loaded, busy, save } = useSettings(['system'], { enabled: true, frequency: 'daily', weekday: 0, time: '02:30', keep: 14 },
  async how => (await get('/admin/settings/backup', how)).value, body => send('PUT', '/admin/settings/backup', body));
// 0 is Monday, and 1 January 2024 was one
const days = computed(() => Array.from({ length: 7 }, (_, n) => new Date(2024, 0, 1 + n).toLocaleDateString(lang.value, { weekday: 'long' })));

const { busy: asking, run } = useWork();
const backUp = () => run(async () => watchJob((await send('POST', '/admin/backups')).job, 'backup'));
async function remove({ name }) {
  if (!await sure(t('confirmDeleteBackup', { name }), { title: t('deleteAccount'), ok: t('deleteAccount'), danger: true })) return;
  run(async () => watchJob((await send('DELETE', `/admin/backups/${encodeURIComponent(name)}`)).job, 'delete-backup'));
}
async function restore(answers) { watchJob((await send('POST', `/admin/backups/${encodeURIComponent(picked.value.name)}/restore`, answers)).job, 'restore'); }
async function download({ password }) {
  const { name } = picked.value, answer = await ask(`/admin/backups/${encodeURIComponent(name)}/download`, { method: 'POST', body: { password } });
  saveFile(await answer.blob(), name);
}
</script>

<template>
  <Failed :state="state" />
  <Runner :runner="data?.runner" />
  <Panel id="schedule" :title="t('backupSchedule')">
    <form @submit.prevent="save">
      <fieldset :disabled="!loaded">
        <div class="form-grid">
          <label class="tick wide"><input v-model="form.enabled" name="enabled" type="checkbox"> {{ t('backupEnabled') }}</label>
          <label>{{ t('frequency') }}<select v-model="form.frequency" name="frequency" class="field"><option value="daily">{{ t('daily') }}</option><option value="weekly">{{ t('weekly') }}</option></select></label>
          <label v-if="form.frequency === 'weekly'">{{ t('weekday') }}<select v-model="form.weekday" name="weekday" class="field"><option v-for="(name, n) in days" :key="n" :value="n">{{ name }}</option></select></label>
          <label>{{ t('at') }}<input v-model="form.time" name="time" class="field" type="time" required></label>
          <label>{{ t('keep') }}<input v-model.number="form.keep" name="keep" class="field" type="number" min="1" max="365" required></label>
          <p class="form-help wide">{{ t('backupHint') }} <template v-if="data?.next_run">{{ t('nextRun') }}：{{ stamp(data.next_run) }}</template></p>
        </div>
        <div class="btn-row"><button type="submit" class="btn-primary" :disabled="busy">{{ t('save') }}</button></div>
      </fieldset>
    </form>
  </Panel>
  <Panel id="backups" :title="data ? `${t('backups')}（${data.items.length}）` : t('backups')">
    <template #actions><button id="backup-now" type="button" class="btn-primary" :disabled="!ready || asking" @click="backUp">{{ t('backupNow') }}</button></template>
    <p v-if="data?.busy" id="backup-busy" class="admin-banner"><JobBadge :state="data.busy.state" /> {{ t('kind_' + data.busy.kind) }}（{{ data.busy.by }}） <button type="button" class="btn-link" @click="watchJob(data.busy.id, data.busy.kind)">{{ t('jobLog') }}</button></p>
    <p v-if="data?.disk" class="admin-hint"><code>{{ data.dir }}</code> · {{ bytes(data.total_size) }} · {{ t('diskFree', { free: bytes(data.disk.free), total: bytes(data.disk.total) }) }}</p>
    <div v-if="data?.items.length" class="admin-table-wrap">
      <table id="backup-table" v-cards class="admin-table cards">
        <thead><tr><th>{{ t('time') }}</th><th>{{ t('trigger') }}</th><th>{{ t('size') }}</th><th>{{ t('actions') }}</th></tr></thead>
        <tbody>
          <tr v-for="b in data.items" :key="b.name">
            <td class="mono">{{ stamp(b.time) }}<div class="admin-hint">{{ b.name }}</div></td><td>{{ t('trig_' + (b.trigger || 'cli')) }}<span v-if="b.by" class="mono"> · {{ b.by }}</span></td><td class="num nw">{{ bytes(b.size) }}</td>
            <td>
              <div class="row-actions">
                <button type="button" class="btn-link" :disabled="!b.readable" @click="picked = { name: b.name, what: 'download' }">{{ t('download') }}</button>
                <button type="button" class="btn-link" :disabled="!ready" @click="picked = { name: b.name, what: 'restore' }">{{ t('restore') }}</button>
                <button type="button" class="btn-link danger" :disabled="!ready || asking" @click="remove(b)">{{ t('deleteAccount') }}</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="admin-empty">{{ t(state.loading ? 'loading' : 'none') }}</p>
  </Panel>
  <Confirm v-if="picked?.what === 'download'" :title="`${t('download')} ${picked.name}`" :ok="t('download')" password :work="download" @close="picked = null"><p class="admin-hint">{{ t('reauthHint') }}</p></Confirm>
  <Confirm v-if="picked?.what === 'restore'" :title="`${t('restore')} ${picked.name}`" :ok="t('restore')" word="RESTORE" password danger :work="restore" @close="picked = null"><p class="admin-banner fail">{{ t('restoreWarn') }}</p></Confirm>
</template>
