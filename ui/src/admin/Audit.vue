<script setup>
/* Who changed what. The newest first; what happens while the page is open appears at the top. */
import { computed, reactive, ref, shallowRef } from 'vue';
import { get, query, send, t } from '../base.js';
import { useLive } from '../live.js';
import { vCards } from '../parts/cards.js';
import { useSettings, useWork } from '../parts/form.js';
import Panel from '../parts/Panel.vue';
import Failed from './Failed.vue';
import { day, stamp } from './values.js';

const PAGE = 200;
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return day(d); };
const form = reactive({ date_from: daysAgo(6), date_to: daysAgo(0), action: '', username: '', q: '' });
const asked = ref({ ...form }), data = shallowRef(null), want = ref(PAGE), more = useWork();
const values = () => ({ ...asked.value, tz_offset: -new Date().getTimezoneOffset() });
// What is on the page is asked for again as a whole: the entries move down when a new one comes
const state = useLive(['audit'], async how => { data.value = await get(`/admin/audit${query({ ...values(), limit: want.value })}`, how); });
const csv = computed(() => `/api/v1/admin/audit/export${query(values())}`);

function search() {
  asked.value = { ...form };
  want.value = PAGE;
  state.refresh();
}
function range(days) {
  Object.assign(form, { date_from: daysAgo(days), date_to: daysAgo(0) });
  search();
}
/** The first thousand stay up to date; beyond them, the rest is only added */
const load = () => more.run(async () => {
  if (want.value < 1000) { want.value = Math.min(1000, want.value + PAGE); await state.refresh(); return; }
  const next = await get(`/admin/audit${query({ ...values(), limit: PAGE, offset: data.value.items.length })}`), had = new Set(data.value.items.map(r => r.id));
  data.value = { ...data.value, total: next.total, items: [...data.value.items, ...next.items.filter(r => !had.has(r.id))] };
});

const { form: keep, loaded, busy, save } = useSettings(['system'], { retention_days: 365 },
  async how => (await get('/admin/settings/audit', how)).value, body => send('PUT', '/admin/settings/audit', body));
</script>

<template>
  <Failed :state="state" />
  <Panel id="audit" :title="t('tabAudit')">
    <template #actions><a id="audit-csv" class="btn-secondary" :href="csv">{{ t('exportCsv') }}</a></template>
    <p class="admin-hint">{{ t('auditExplain') }}</p>
    <form id="audit-form" @submit.prevent="search">
      <div class="form-grid narrow">
        <label>{{ t('dateFrom') }}<input v-model="form.date_from" name="date_from" class="field" type="date" required></label>
        <label>{{ t('dateTo') }}<input v-model="form.date_to" name="date_to" class="field" type="date" required></label>
        <label>{{ t('action') }}<select v-model="form.action" name="action" class="field"><option value="">{{ t('anyOf') }}</option><option v-for="a in data?.actions" :key="a">{{ a }}</option></select></label>
        <label>{{ t('user') }}<select v-model="form.username" name="username" class="field"><option value="">{{ t('anyOf') }}</option><option v-for="u in data?.usernames" :key="u">{{ u }}</option></select></label>
        <label>{{ t('keyword') }}<input v-model.trim="form.q" name="q" class="field" type="search"></label>
      </div>
      <div class="btn-row between">
        <span class="row-actions">
          <button type="button" class="btn-link" @click="range(0)">{{ t('today') }}</button>
          <button type="button" class="btn-link" @click="range(6)">{{ t('last7') }}</button>
          <button type="button" class="btn-link" @click="range(29)">{{ t('last30') }}</button>
        </span>
        <button type="submit" class="btn-primary">{{ t('search') }}</button>
      </div>
    </form>
    <template v-if="data">
      <p id="audit-total" class="admin-hint">{{ t('auditTotal', { n: data.total }) }}</p>
      <div v-if="data.items.length" class="admin-table-wrap">
        <table id="audit-table" v-cards class="admin-table cards">
          <thead><tr><th>{{ t('time') }}</th><th>{{ t('user') }}</th><th>{{ t('action') }}</th><th>{{ t('target') }}</th><th>{{ t('httpStatus') }}</th><th>{{ t('address') }}</th><th>{{ t('detail') }}</th></tr></thead>
          <tbody>
            <tr v-for="r in data.items" :key="r.id">
              <td class="nw mono">{{ stamp(r.at) }}</td><td class="mono who">{{ r.username }}</td><td class="nw"><code>{{ r.action }}</code></td><td>{{ r.target }}</td>
              <td class="num" :class="{ refused: r.status >= 400 }">{{ r.status }}</td><td class="mono ip">{{ r.ip }}</td><td class="audit-detail"><div v-if="r.detail" tabindex="0">{{ JSON.stringify(r.detail) }}</div></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="admin-empty">{{ t('none') }}</p>
      <div v-if="data.total > data.items.length" class="btn-row"><button id="audit-more" type="button" class="btn-secondary" :disabled="more.busy.value" @click="load">{{ t('moreRows') }}</button></div>
    </template>
    <p v-else-if="!state.error" class="admin-hint">{{ t('loading') }}</p>
  </Panel>
  <Panel id="retention" :title="t('auditRetention')">
    <form @submit.prevent="save">
      <fieldset :disabled="!loaded">
        <div class="form-grid">
          <label>{{ t('auditRetention') }}<input v-model.number="keep.retention_days" name="retention_days" class="field" type="number" min="30" max="3650" required></label>
          <p class="form-help wide">{{ t('auditRetentionHint', { date: data?.earliest ? stamp(data.earliest) : t('none') }) }}</p>
        </div>
        <div class="btn-row"><button type="submit" class="btn-primary" :disabled="busy">{{ t('save') }}</button></div>
      </fieldset>
    </form>
  </Panel>
</template>
