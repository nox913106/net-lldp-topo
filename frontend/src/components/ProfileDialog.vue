<script setup>
import { reactive, ref } from 'vue'
import AppModal from './AppModal.vue'
import { API_BASE, apiJson, apiRequest } from '../core/api.js'
import { toast } from '../core/dialogs.js'
import { t } from '../core/i18n.js'

// profile: the one to edit, or null for a new one
const props = defineProps({ profile: { type: Object, default: null } })
const emit = defineEmits(['close', 'saved'])

const LEVELS = [
  ['cpu', 'cpuThresholds', 80, 95],
  ['memory', 'memoryThresholds', 85, 95],
  ['link_utilization', 'linkThresholds', 70, 90],
]

// Starts from whatever the profile already holds, so a key this form does
// not know about (the collector reads its own) is not dropped by an edit
const held = JSON.parse(JSON.stringify(props.profile?.thresholds || {}))
const form = reactive({
  name: props.profile?.name || '',
  description: props.profile?.description || '',
  levels: Object.fromEntries(LEVELS.map(([key, , warning, critical]) => [key, {
    warning: held[key]?.warning || warning,
    critical: held[key]?.critical || critical,
  }])),
  requiresPoll: held.trap?.requires_poll === true,
})
const saving = ref(false)

async function save() {
  if (!form.name.trim()) return toast(t('profileNameRequired'), true)
  const thresholds = { ...held, trap: { ...held.trap, requires_poll: form.requiresPoll } }
  for (const [key] of LEVELS) thresholds[key] = { ...form.levels[key], recovery_buffer: 10 }
  const data = { name: form.name.trim(), description: form.description, thresholds }
  saving.value = true
  try {
    if (props.profile) await apiRequest(`${API_BASE}/profiles/${props.profile.id}`, apiJson('PUT', data))
    else await apiRequest(`${API_BASE}/profiles`, apiJson('POST', data))
    emit('saved')
    emit('close')
  } catch (err) {
    toast(`${t('saveFailed')}: ${err.message}`, true)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppModal :title="t(profile ? 'editProfile' : 'newProfile')" width="450px" @close="emit('close')">
    <div class="form-group">
      <label for="profile-name">{{ t('profileName') }}</label>
      <input id="profile-name" v-model="form.name" type="text">
    </div>
    <div class="form-group">
      <label for="profile-desc">{{ t('description') }}</label>
      <input id="profile-desc" v-model="form.description" type="text">
    </div>
    <template v-for="[key, label] in LEVELS" :key="key">
      <h4 class="form-heading">{{ t(label) }}</h4>
      <div class="form-row">
        <div class="form-group">
          <label :for="`${key}-warning`">{{ t('warning') }}</label>
          <input :id="`${key}-warning`" v-model.number="form.levels[key].warning" type="number" min="1" max="100">
        </div>
        <div class="form-group">
          <label :for="`${key}-critical`">{{ t('critical') }}</label>
          <input :id="`${key}-critical`" v-model.number="form.levels[key].critical" type="number" min="1" max="100">
        </div>
      </div>
    </template>
    <h4 class="form-heading">SNMP Traps</h4>
    <div class="form-group">
      <label class="check"><input id="trap-requires-poll" v-model="form.requiresPoll" type="checkbox"> {{ t('trapWaitsForPoll') }}</label>
      <div class="form-help">{{ t('trapWaitsForPollHint') }}</div>
    </div>
    <template #footer>
      <button type="button" class="btn-secondary" @click="emit('close')">{{ t('cancel') }}</button>
      <button id="profile-save" type="button" class="btn-save" :disabled="saving" @click="save">{{ t('save') }}</button>
    </template>
  </AppModal>
</template>
