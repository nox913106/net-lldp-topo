<script setup>
import { computed, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue'
import AppModal from '../components/AppModal.vue'
import { API_BASE, apiJson, apiRequest, quiet } from '../core/api.js'
import { askConfirm, toast } from '../core/dialogs.js'
import { VENDORS, level, parseTime, statusLabel, vendorName } from '../core/format.js'
import { t } from '../core/i18n.js'
import { useLive } from '../core/live.js'

const PAGE_SIZE = 20
const COLUMNS = [
  ['hostname', 'hostname'], ['ip_address', 'ipAddress'], ['vendor', 'vendor'], ['device_type', 'type'],
  ['status', 'status'], ['cpu_percent', 'cpu'], ['memory_percent', 'memory'], ['last_seen', 'lastSeen'],
]
const TYPES = [
  ['core', 'core'], ['distribution', 'distribution'], ['access', 'access'], ['tor', 'tor'], ['router', 'router'],
  ['firewall', 'firewall'], ['ap', 'accessPoint'], ['camera', 'camera'], ['nvr', 'nvr'], ['wlc', 'wlc'],
  ['loadbalancer', 'loadbalancer'], ['server', 'server'], ['vm', 'vm'],
]

const devices = shallowRef(null)
const error = ref('')
const page = ref(1)
const pages = ref(1)
const filter = reactive({ search: '', status: '', vendor: '' })
const sort = reactive({ field: 'hostname', order: 'asc' })

// Searching, filtering and sorting happen on the server: done here they
// would only see the twenty rows of the page being shown
const refresh = useLive(['devices', 'metrics'], async ctx => {
  const params = new URLSearchParams({
    skip: String((page.value - 1) * PAGE_SIZE),
    limit: String(PAGE_SIZE),
    sort_by: sort.field,
    sort_order: sort.order,
  })
  if (filter.search.trim()) params.set('search', filter.search.trim())
  if (filter.status) params.set('status', filter.status)
  if (filter.vendor) params.set('vendor', filter.vendor)
  try {
    const data = await apiRequest(`${API_BASE}/devices?${params}`, quiet(ctx))
    if (!ctx.current()) return
    pages.value = Math.max(1, Math.ceil((data.total || 0) / PAGE_SIZE))
    if (page.value > pages.value) {
      page.value = pages.value // the last device of the last page is gone
      return
    }
    devices.value = data.devices || []
    error.value = ''
  } catch (err) {
    if (!ctx.current()) return
    console.error('Error loading devices:', err)
    // A refresh that failed leaves the list as it was
    if (!ctx.background || !devices.value) error.value = err.message
  }
})

// A new filter or order starts again from the first page
let typing = null
function again() {
  if (page.value !== 1) page.value = 1 // which asks for the list itself
  else refresh()
}
watch(() => filter.search, () => { clearTimeout(typing); typing = setTimeout(again, 300) })
watch(() => [filter.status, filter.vendor, sort.field, sort.order], again)
watch(page, () => refresh())

function sortBy(field) {
  if (sort.field === field) sort.order = sort.order === 'asc' ? 'desc' : 'asc'
  else Object.assign(sort, { field, order: 'asc' })
}

// "3 minutes ago" has to move on without any news from the server
const now = ref(Date.now())
let clock = null
onMounted(() => { clock = setInterval(() => { now.value = Date.now() }, 15000) })
onUnmounted(() => { clearInterval(clock); clearTimeout(typing) })
function lastSeen(value) {
  const date = parseTime(value)
  if (!date) return t('never')
  const seconds = (Math.max(now.value, Date.now()) - date) / 1000
  if (seconds < 60) return t('justNow')
  if (seconds < 3600) return t('minutesAgo', { n: Math.floor(seconds / 60) })
  if (seconds < 86400) return t('hoursAgo', { n: Math.floor(seconds / 3600) })
  return date.toLocaleDateString()
}

const profiles = shallowRef([])
useLive(['profiles'], async ctx => {
  const list = await apiRequest(`${API_BASE}/profiles`, quiet(ctx))
  if (ctx.current()) profiles.value = list
})

// -- the form ------------------------------------------------------------------
//
// A copy of the device: the list behind it goes on refreshing, what is being
// typed does not.
const form = ref(null)
const saving = ref(false)
const formTitle = computed(() => t(form.value?.id ? 'editDevice' : 'addDevice'))

function edit(device = null) {
  form.value = {
    id: device?.id ?? null,
    hostname: device?.hostname || '',
    ip_address: device?.ip_address || '',
    vendor: device?.vendor || '',
    device_type: device?.device_type || '',
    snmp_community: device?.snmp_community || '',
    alert_profile_id: device?.alert_profile_id || '',
    // On for a new device: following a seed's neighbours is how the rest of
    // the network gets in. An existing device shows what it is set to.
    auto_discover: device ? device.auto_discover !== false : true,
  }
}

async function save() {
  const { id, ...values } = form.value
  const data = {
    ...values,
    hostname: values.hostname.trim(),
    ip_address: values.ip_address.trim(),
    snmp_community: values.snmp_community.trim(),
    vendor: values.vendor || null,
    device_type: values.device_type || null,
    alert_profile_id: values.alert_profile_id ? Number(values.alert_profile_id) : null,
  }
  if (!data.hostname || !data.ip_address || !data.snmp_community) return toast(t('requiredDeviceFields'), true)
  saving.value = true
  try {
    if (id) await apiRequest(`${API_BASE}/devices/${id}`, apiJson('PUT', data))
    else await apiRequest(`${API_BASE}/devices`, apiJson('POST', data))
    form.value = null
    refresh()
  } catch (err) {
    toast(`${t('saveFailed')}: ${err.message}`, true)
  } finally {
    saving.value = false
  }
}

async function remove(device) {
  if (!await askConfirm(t('confirmDeleteDevice', { name: device.hostname }), t('delete'), { danger: true })) return
  try {
    await apiRequest(`${API_BASE}/devices/${device.id}`, { method: 'DELETE' })
    refresh()
  } catch (err) {
    toast(`${t('deleteFailed')}: ${err.message}`, true)
  }
}
</script>

<template>
  <div class="devices-container">
    <div class="toolbar">
      <div class="search-box">
        <input id="search-input" v-model="filter.search" type="text" :placeholder="t('searchHostnameOrIp')"
          :aria-label="t('searchHostnameOrIp')">
        <select id="status-filter" v-model="filter.status" :aria-label="t('status')">
          <option value="">{{ t('allStatus') }}</option>
          <option value="managed">{{ t('online') }}</option>
          <option value="offline">{{ t('offline') }}</option>
          <option value="unknown">{{ t('unknown') }}</option>
        </select>
        <select id="vendor-filter" v-model="filter.vendor" :aria-label="t('vendor')">
          <option value="">{{ t('allVendors') }}</option>
          <option v-for="(name, key) in VENDORS" :key="key" :value="key">{{ name }}</option>
        </select>
      </div>
      <button id="btn-add-device" type="button" class="btn-primary" @click="edit()">{{ t('add') }}</button>
    </div>

    <div class="devices-table-container">
      <table class="devices-table">
        <thead>
          <tr>
            <th v-for="[field, label] in COLUMNS" :key="field" :data-sort="field" class="sortable" @click="sortBy(field)">{{
              t(label) }}{{ sort.field === field ? (sort.order === 'asc' ? ' ▲' : ' ▼') : '' }}</th>
            <th>{{ t('actions') }}</th>
          </tr>
        </thead>
        <tbody id="devices-tbody">
          <tr v-if="error"><td colspan="9" class="table-note error">{{ t('error') }}: {{ error }}</td></tr>
          <tr v-else-if="!devices"><td colspan="9" class="table-note">{{ t('loading') }}</td></tr>
          <tr v-else-if="!devices.length"><td colspan="9" class="table-note">{{ t('noDevicesFound') }}</td></tr>
          <template v-else>
            <tr v-for="d in devices" :key="d.id" :data-id="d.id">
              <td><strong>{{ d.hostname }}</strong></td>
              <td>{{ d.ip_address }}</td>
              <td>{{ vendorName(d.vendor) }}</td>
              <td>{{ d.device_type ? t(d.device_type) : '-' }}</td>
              <td><span class="status-badge" :class="d.status">{{ statusLabel(d.status) }}</span></td>
              <td v-for="(value, i) in [d.cpu_percent, d.memory_percent]" :key="i">
                <span v-if="value == null" class="muted">N/A</span>
                <div v-else class="metric-bar">
                  <div class="metric-bar-bg">
                    <div class="metric-bar-fill" :class="level(value)" :style="{ width: `${Math.min(100, Math.max(0, value))}%` }"></div>
                  </div>
                  <span>{{ value.toFixed(0) }}%</span>
                </div>
              </td>
              <td>{{ lastSeen(d.last_seen) }}</td>
              <td class="actions-cell">
                <button type="button" class="btn-icon" :title="t('edit')" @click="edit(d)">✏️</button>
                <button type="button" class="btn-icon danger" :title="t('delete')" @click="remove(d)">🗑️</button>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <div v-if="pages > 1" class="pagination">
      <button type="button" :disabled="page === 1" @click="page -= 1">←</button>
      <button v-for="i in pages" :key="i" type="button" :class="{ active: i === page }" @click="page = i">{{ i }}</button>
      <button type="button" :disabled="page === pages" @click="page += 1">→</button>
    </div>
  </div>

  <AppModal v-if="form" :title="formTitle" @close="form = null">
    <div class="form-row">
      <div class="form-group">
        <label for="device-hostname">{{ t('hostname') }}</label>
        <input id="device-hostname" v-model="form.hostname" type="text" placeholder="core-sw-01">
      </div>
      <div class="form-group">
        <label for="device-ip">{{ t('ipAddress') }}</label>
        <input id="device-ip" v-model="form.ip_address" type="text" placeholder="192.168.1.1">
      </div>
    </div>
    <div class="form-row">
      <div class="form-group">
        <label for="device-vendor">{{ t('vendor') }}</label>
        <select id="device-vendor" v-model="form.vendor">
          <option value="">{{ t('autoDetect') }}</option>
          <option v-for="(name, key) in VENDORS" :key="key" :value="key">{{ name }}</option>
        </select>
      </div>
      <div class="form-group">
        <label for="device-type">{{ t('deviceType') }}</label>
        <select id="device-type" v-model="form.device_type">
          <option value="">{{ t('unknown') }}</option>
          <option v-for="[value, label] in TYPES" :key="value" :value="value">{{ t(label) }}</option>
        </select>
      </div>
    </div>
    <div class="form-group">
      <label for="device-community">{{ t('snmpCommunity') }}</label>
      <input id="device-community" v-model="form.snmp_community" type="text" placeholder="public" autocomplete="off">
    </div>
    <div class="form-group">
      <label for="device-profile">{{ t('alertProfile') }}</label>
      <select id="device-profile" v-model="form.alert_profile_id">
        <option value="">{{ t('default') }}</option>
        <option v-for="p in profiles" :key="p.id" :value="p.id">{{ p.name }}</option>
      </select>
    </div>
    <div class="form-group">
      <label class="check"><input id="device-autodiscover" v-model="form.auto_discover" type="checkbox"> {{ t('autoDiscoverNeighbors') }}</label>
    </div>
    <template #footer>
      <button type="button" class="btn-cancel" @click="form = null">{{ t('cancel') }}</button>
      <button id="btn-modal-save" type="button" class="btn-primary" :disabled="saving" @click="save">{{ t('save') }}</button>
    </template>
  </AppModal>
</template>
