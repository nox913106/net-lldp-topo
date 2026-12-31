<script setup>
/* The devices page: finding a device, and adding, changing or deleting one. */
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
import { ago, dateTime, get, may, query, say, send, t } from '../base.js';
import { statusName, typeName, vendorName, vendors } from '../kinds.js';
import { useLive } from '../live.js';
import { sure } from '../parts/dialogs.js';
import Page from '../frame/Page.vue';
import DeviceForm from './DeviceForm.vue';
import Load from './Load.vue';
import Pages from './Pages.vue';

const PAGE = 20;
const COLUMNS = [['hostname', 'hostname'], ['ip_address', 'ipAddress'], ['vendor', 'vendor'], ['device_type', 'type'], ['status', 'status'], ['cpu_percent', 'cpu'], ['memory_percent', 'memory'], ['last_seen', 'lastSeen']];

// Searching, filtering and sorting are done by the server: over all devices, not over the twenty that are shown
const text = ref(''), what = reactive({ search: '', status: '', vendor: '', sort: 'hostname', order: 'asc', page: 1 });
const devices = shallowRef([]), total = ref(0), now = ref(Date.now());
const pages = computed(() => Math.max(1, Math.ceil(total.value / PAGE)));
const state = useLive(['devices'], async how => {
  const ask = () => get('/devices' + query({ skip: (what.page - 1) * PAGE, limit: PAGE, sort_by: what.sort, sort_order: what.order, search: what.search, status: what.status, vendor: what.vendor }), how);
  let found = await ask();
  // The last device of the last page is gone
  const last = Math.max(1, Math.ceil(found.total / PAGE));
  if (what.page > last) { what.page = last; found = await ask(); }
  devices.value = found.devices;
  total.value = found.total;
  now.value = Date.now();
});
const tick = setInterval(() => { now.value = Date.now(); }, 15000);
onBeforeUnmount(() => clearInterval(tick));

/** Something else is asked for: from its first page on */
function look(more) { Object.assign(what, { page: 1 }, more); state.refresh(); }
const sortBy = field => look({ sort: field, order: what.sort === field && what.order === 'asc' ? 'desc' : 'asc' });
let typing;
watch(text, () => { clearTimeout(typing); typing = setTimeout(() => look({ search: text.value.trim() }), 300); });

const form = reactive({ open: false, device: null });
const edit = device => Object.assign(form, { open: true, device });
function saved() { form.open = false; state.refresh(); }
async function remove(d) {
  if (!await sure(t('confirmDeleteDevice', { name: d.hostname }), { title: t('delete'), ok: t('delete'), danger: true })) return;
  try { await send('DELETE', `/devices/${d.id}`); } catch (e) { if (e.status !== 404) say(`${t('deleteFailed')}: ${e.message}`, 'error'); }
  state.refresh();
}
</script>

<template>
  <Page name="devices">
    <main class="devices-container">
      <div class="toolbar">
        <div class="search-box">
          <input id="search-input" v-model="text" class="field" type="search" :placeholder="t('searchHostnameOrIp')" :aria-label="t('searchHostnameOrIp')">
          <select id="status-filter" class="field" :aria-label="t('status')" @change="look({ status: $event.target.value })">
            <option value="">{{ t('allStatus') }}</option>
            <option v-for="s in ['managed', 'offline', 'unknown']" :key="s" :value="s">{{ statusName(s) }}</option>
          </select>
          <select id="vendor-filter" class="field" :aria-label="t('vendor')" @change="look({ vendor: $event.target.value })">
            <option value="">{{ t('allVendors') }}</option>
            <option v-for="[key, name] in vendors" :key="key" :value="key">{{ name }}</option>
          </select>
        </div>
        <button v-if="may('operator')" id="btn-add-device" type="button" class="btn-primary" @click="edit(null)">{{ t('addDevice') }}</button>
      </div>
      <p v-if="state.error" class="load-error" role="alert">{{ state.error.message }} <button type="button" class="control-btn" @click="state.refresh()">{{ t('refresh') }}</button></p>
      <div class="devices-table-container">
        <table class="devices-table">
          <thead>
            <tr>
              <th v-for="[field, label] in COLUMNS" :key="field" :aria-sort="what.sort === field ? (what.order === 'asc' ? 'ascending' : 'descending') : null">
                <button type="button" @click="sortBy(field)">{{ t(label) }}<span v-if="what.sort === field" aria-hidden="true">{{ what.order === 'asc' ? ' ▲' : ' ▼' }}</span></button>
              </th>
              <th v-if="may('operator')">{{ t('actions') }}</th>
            </tr>
          </thead>
          <tbody id="devices-tbody">
            <tr v-for="d in devices" :key="d.id">
              <th scope="row">{{ d.hostname }}</th>
              <td>{{ d.ip_address }}</td>
              <td>{{ vendorName(d.vendor) }}</td>
              <td>{{ typeName(d.device_type) }}</td>
              <td><span class="status-badge" :class="d.status">{{ statusName(d.status) }}</span></td>
              <td><Load :value="d.cpu_percent" /></td>
              <td><Load :value="d.memory_percent" /></td>
              <td :title="dateTime(d.last_seen)">{{ ago(d.last_seen, now) }}</td>
              <td v-if="may('operator')" class="actions-cell">
                <button type="button" class="btn-icon" @click="edit(d)">{{ t('edit') }}</button>
                <button type="button" class="btn-icon danger" @click="remove(d)">{{ t('delete') }}</button>
              </td>
            </tr>
            <tr v-if="!devices.length && !state.error" class="none"><td :colspan="COLUMNS.length + 1">{{ t(state.loading ? 'loading' : what.search || what.status || what.vendor || !may('operator') ? 'noDevicesFound' : 'noDevicesYet') }}</td></tr>
          </tbody>
        </table>
      </div>
      <Pages :page="what.page" :pages="pages" @go="n => { what.page = n; state.refresh(); }" />
    </main>
    <DeviceForm v-if="form.open" :device="form.device" @close="form.open = false" @done="saved" />
  </Page>
</template>
