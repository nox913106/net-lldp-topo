<script setup>
import { computed, ref, shallowRef } from 'vue'
import AppModal from '../components/AppModal.vue'
import { API_BASE, apiJson, apiRequest, quiet } from '../core/api.js'
import { askConfirm, toast } from '../core/dialogs.js'
import { statusLabel } from '../core/format.js'
import { t } from '../core/i18n.js'
import { useLive } from '../core/live.js'

// Devices that are in no group. This is where every device starts, so it is
// also the only way into a group: pick devices here and move them.
const UNASSIGNED = 'unassigned'

const groups = shallowRef([])
const loose = ref(null)
const selectedId = ref(null)
const devices = shallowRef([])
const error = ref('')
const ticked = ref(new Set())
const target = ref('')

const group = computed(() => groups.value.find(g => g.id === selectedId.value))
const real = computed(() => selectedId.value !== null && selectedId.value !== UNASSIGNED)
const title = computed(() => {
  if (selectedId.value === null) return t('selectAGroup')
  return real.value ? `📁 ${group.value?.name || ''}` : `📦 ${t('unassigned')}`
})
const emptyText = computed(() => {
  if (error.value) return `${t('error')}: ${error.value}`
  if (selectedId.value === null) return t('noDevicesInGroup')
  return t(real.value ? 'noDevicesHere' : 'noUnassignedDevices')
})

const refreshGroups = useLive(['groups', 'devices'], async ctx => {
  const [list, unassigned] = await Promise.all([
    apiRequest(`${API_BASE}/groups`, quiet(ctx)),
    // Only the count: the devices themselves are loaded when it is opened
    apiRequest(`${API_BASE}/devices?ungrouped=true&limit=1`, quiet(ctx)),
  ])
  if (!ctx.current()) return
  groups.value = list
  loose.value = unassigned.total
  // Somebody else deleted the group being looked at
  if (real.value && !group.value) select(null)
})

const refreshDevices = useLive(['groups', 'devices'], async ctx => {
  if (selectedId.value === null) {
    devices.value = []
    return
  }
  try {
    const data = real.value
      ? await apiRequest(`${API_BASE}/groups/${selectedId.value}/devices`, quiet(ctx))
      : await apiRequest(`${API_BASE}/devices?ungrouped=true&limit=0`, quiet(ctx))
    if (!ctx.current()) return
    devices.value = data.devices
    error.value = ''
    // What is ticked stays ticked, unless it is not here any more
    const here = new Set(data.devices.map(d => d.id))
    ticked.value = new Set([...ticked.value].filter(id => here.has(id)))
  } catch (err) {
    if (!ctx.current() || ctx.background) return
    devices.value = []
    error.value = err.message
  }
})

function select(id) {
  selectedId.value = id
  ticked.value = new Set()
  target.value = ''
  error.value = ''
  devices.value = []
  return refreshDevices()
}

function toggle(id) {
  const next = new Set(ticked.value)
  if (!next.delete(id)) next.add(id)
  ticked.value = next
}

const reload = () => Promise.all([refreshGroups(), refreshDevices()])

// -- the form -------------------------------------------------------------------

const form = ref(null)
const parents = computed(() => groups.value.filter(g => g.id !== form.value?.id)) // not its own parent

function edit(existing = null) {
  form.value = {
    id: existing?.id ?? null,
    name: existing?.name || '',
    description: existing?.description || '',
    parent_id: existing?.parent_id || '',
    color: existing?.color || '#58a6ff',
  }
}

async function save() {
  const { id, ...values } = form.value
  const data = {
    name: values.name.trim(),
    description: values.description.trim() || null,
    parent_id: values.parent_id ? Number(values.parent_id) : null,
    color: values.color,
  }
  if (!data.name) return toast(t('groupNameRequired'), true)
  try {
    if (id) await apiRequest(`${API_BASE}/groups/${id}`, apiJson('PUT', data))
    else await apiRequest(`${API_BASE}/groups`, apiJson('POST', data))
    form.value = null
    refreshGroups()
  } catch (err) {
    toast(`${t('saveFailed')}: ${err.message}`, true)
  }
}

async function remove() {
  if (!await askConfirm(t('confirmDeleteGroup', { name: group.value?.name || '' }), t('delete'), { danger: true })) return
  try {
    await apiRequest(`${API_BASE}/groups/${selectedId.value}`, { method: 'DELETE' })
    select(null)
    refreshGroups()
  } catch (err) {
    toast(`${t('deleteFailed')}: ${err.message}`, true)
  }
}

async function move() {
  if (!target.value) return toast(t('selectTargetGroup'), true)
  if (!ticked.value.size) return toast(t('selectDevicesFirst'), true)
  const body = { device_ids: [...ticked.value] }
  try {
    await apiRequest(`${API_BASE}/groups/${target.value}/devices`, apiJson('POST', body))
    // From a real group this is a move; from "unassigned" there is nothing
    // to take them out of
    if (real.value) await apiRequest(`${API_BASE}/groups/${selectedId.value}/devices`, apiJson('DELETE', body))
    await reload()
  } catch (err) {
    toast(`${t('saveFailed')}: ${err.message}`, true)
  }
}

async function takeOut() {
  if (!ticked.value.size) return toast(t('selectDevicesFirst'), true)
  try {
    await apiRequest(`${API_BASE}/groups/${selectedId.value}/devices`, apiJson('DELETE', { device_ids: [...ticked.value] }))
    await reload()
  } catch (err) {
    toast(`${t('saveFailed')}: ${err.message}`, true)
  }
}
</script>

<template>
  <div class="groups-container">
    <div class="groups-sidebar">
      <div class="sidebar-header">
        <h2>{{ t('groups') }}</h2>
        <button id="btn-add-group" type="button" class="btn-add" @click="edit()">{{ t('newGroup') }}</button>
      </div>
      <div id="groups-tree" class="groups-tree">
        <div v-for="g in groups" :key="g.id" class="group-item" :class="{ active: selectedId === g.id }" :data-id="g.id"
          @click="select(g.id)">
          <span class="group-icon" :style="{ color: g.color || '#58a6ff' }">📁</span>
          <span class="group-name">{{ g.name }}</span>
          <span class="group-count">{{ g.device_count }}</span>
        </div>
        <div class="group-item unassigned" :class="{ active: selectedId === UNASSIGNED }" @click="select(UNASSIGNED)">
          <span class="group-icon">📦</span>
          <span class="group-name">{{ t('unassigned') }}</span>
          <span id="unassigned-count" class="group-count">{{ loose ?? '-' }}</span>
        </div>
      </div>
    </div>

    <div class="group-details">
      <div class="details-header">
        <h2 id="group-title">{{ title }}</h2>
        <div v-if="real" class="details-actions">
          <button id="btn-edit-group" type="button" @click="edit(group)">✏️ {{ t('edit') }}</button>
          <button id="btn-delete-group" type="button" class="danger" @click="remove">🗑️ {{ t('delete') }}</button>
        </div>
      </div>
      <div id="device-list" class="device-list">
        <p v-if="!devices.length" class="table-note">{{ emptyText }}</p>
        <label v-for="d in devices" :key="d.id" class="device-row">
          <input type="checkbox" :value="d.id" :checked="ticked.has(d.id)" @change="toggle(d.id)">
          <div class="device-info">
            <div class="device-hostname">{{ d.hostname }}</div>
            <div class="device-ip">{{ d.ip_address }}</div>
          </div>
          <!-- The stylesheet's class for a device that answers is "online" -->
          <span class="device-status" :class="d.status === 'managed' ? 'online' : d.status || 'unknown'">{{ statusLabel(d.status) }}</span>
        </label>
      </div>
      <div v-if="selectedId !== null" class="assignment-toolbar">
        <select id="move-to-group" v-model="target" :aria-label="t('moveSelectedTo')">
          <option value="">{{ t('moveSelectedTo') }}</option>
          <option v-for="g in groups.filter(g => g.id !== selectedId)" :key="g.id" :value="g.id">{{ g.name }}</option>
        </select>
        <button id="btn-move" type="button" @click="move">{{ t('move') }}</button>
        <button v-if="real" id="btn-remove" type="button" @click="takeOut">{{ t('removeFromGroup') }}</button>
      </div>
    </div>
  </div>

  <AppModal v-if="form" :title="t(form.id ? 'editGroup' : 'newGroup')" @close="form = null">
    <div class="form-group">
      <label for="group-name">{{ t('groupName') }}</label>
      <input id="group-name" v-model="form.name" type="text">
    </div>
    <div class="form-group">
      <label for="group-description">{{ t('description') }}</label>
      <textarea id="group-description" v-model="form.description" rows="3"></textarea>
    </div>
    <div class="form-group">
      <label for="group-parent">{{ t('parentGroup') }}</label>
      <select id="group-parent" v-model="form.parent_id">
        <option value="">{{ t('noneTopLevel') }}</option>
        <option v-for="g in parents" :key="g.id" :value="g.id">{{ g.name }}</option>
      </select>
    </div>
    <div class="form-group">
      <label for="group-color">{{ t('color') }}</label>
      <input id="group-color" v-model="form.color" type="color">
    </div>
    <template #footer>
      <button type="button" class="btn-cancel" @click="form = null">{{ t('cancel') }}</button>
      <button id="btn-modal-save" type="button" class="btn-save" @click="save">{{ t('save') }}</button>
    </template>
  </AppModal>
</template>
