<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { API_BASE, apiRequest, patient } from '../core/api.js'
import { openDialogs } from '../core/dialogs.js'
import { alertType, percent, statusLabel } from '../core/format.js'
import { t } from '../core/i18n.js'
import { useLive } from '../core/live.js'

const props = defineProps({ deviceId: { type: [Number, String], required: true } })
const emit = defineEmits(['close'])

const data = shallowRef(null)
const alerts = shallowRef([])
const failed = ref(false)

useLive(['devices', 'alerts', 'metrics'], async ctx => {
  try {
    const [hierarchy, active] = await Promise.all([
      apiRequest(`${API_BASE}/devices/${props.deviceId}/hierarchy`, patient()),
      apiRequest(`${API_BASE}/alerts?device_id=${props.deviceId}&is_active=true`, patient()),
    ])
    if (!ctx.current()) return
    data.value = hierarchy
    alerts.value = active.alerts
    failed.value = false
  } catch (error) {
    console.error('Error loading device hierarchy:', error)
    if (ctx.current() && !data.value) failed.value = true
  }
})

const device = computed(() => data.value?.device)
// From the top of the network down to this device
const chain = computed(() => [...(data.value?.ancestors || [])].reverse())

const onKey = event => { if (event.key === 'Escape') { event.stopImmediatePropagation(); emit('close') } }
onMounted(() => { openDialogs.value += 1; document.addEventListener('keydown', onKey, true) })
onUnmounted(() => { openDialogs.value -= 1; document.removeEventListener('keydown', onKey, true) })
</script>

<template>
  <Teleport to="body">
    <div class="hierarchy-modal-overlay" @click.self="emit('close')">
      <div class="hierarchy-modal" role="dialog" aria-modal="true">
        <div class="hierarchy-modal-header">
          <h2>{{ device?.hostname }}
            <span v-if="device" class="hierarchy-status" :class="{ offline: device.status === 'offline' }">{{ statusLabel(device.status) }}</span></h2>
          <button type="button" class="btn-close" :aria-label="t('close')" @click="emit('close')">&times;</button>
        </div>
        <div class="hierarchy-modal-body">
          <p v-if="!device">{{ t(failed ? 'failedToLoadHierarchy' : 'loading') }}</p>
          <template v-else>
            <div class="hierarchy-section">
              <h3>{{ t('deviceInformation') }}</h3>
              <div class="device-info-grid">
                <div><span class="label">{{ t('ipAddress') }}</span><span class="value">{{ device.ip_address }}</span></div>
                <div><span class="label">{{ t('type') }}</span><span class="value">{{ t(device.device_type || 'unknown') }}</span></div>
                <div><span class="label">{{ t('vendor') }}</span><span class="value">{{ device.vendor || '-' }}</span></div>
                <div><span class="label">{{ t('model') }}</span><span class="value">{{ device.model || '-' }}</span></div>
                <div><span class="label">{{ t('firmware') }}</span><span class="value">{{ device.firmware_version || '-' }}</span></div>
                <div><span class="label">{{ t('cpu') }}</span><span class="value">{{ percent(device.cpu_percent) }}</span></div>
                <div><span class="label">{{ t('memory') }}</span><span class="value">{{ percent(device.memory_percent) }}</span></div>
              </div>
            </div>
            <div v-if="chain.length" class="hierarchy-section">
              <h3>{{ t('upstreamDevices') }} ({{ chain.length }})</h3>
              <div class="hierarchy-tree">
                <div v-for="(a, i) in chain" :key="a.id" class="hierarchy-item" :style="{ marginLeft: `${i * 1.5}rem` }">
                  <span class="hierarchy-icon">↑</span>
                  <span class="hierarchy-hostname">{{ a.hostname }}</span>
                  <span class="hierarchy-type">{{ t(a.device_type || 'unknown') }}</span>
                  <span class="hierarchy-status" :class="{ offline: a.status === 'offline' }">{{ statusLabel(a.status) }}</span>
                </div>
                <div class="hierarchy-item current" :style="{ marginLeft: `${chain.length * 1.5}rem` }">
                  <span class="hierarchy-icon">●</span>
                  <span class="hierarchy-hostname">{{ device.hostname }}</span>
                  <span class="hierarchy-type">{{ t(device.device_type || 'unknown') }}</span>
                  <span class="hierarchy-status" :class="{ offline: device.status === 'offline' }">{{ statusLabel(device.status) }}</span>
                </div>
              </div>
            </div>
            <div v-if="data.children.length" class="hierarchy-section">
              <h3>{{ t('downstreamDevices') }} ({{ data.children.length }})</h3>
              <div class="hierarchy-children-list">
                <div v-for="c in data.children" :key="c.id" class="hierarchy-child">
                  <span class="hierarchy-hostname">{{ c.hostname }}</span>
                  <span class="hierarchy-meta">{{ c.ip_address }} | {{ t(c.device_type || 'unknown') }}</span>
                  <span class="hierarchy-status" :class="{ offline: c.status === 'offline' }">{{ statusLabel(c.status) }}</span>
                </div>
              </div>
            </div>
            <div v-if="alerts.length" class="hierarchy-section">
              <h3>{{ t('activeAlerts') }} ({{ alerts.length }})</h3>
              <div class="hierarchy-alerts-list">
                <div v-for="a in alerts" :key="a.id" class="hierarchy-alert" :class="a.severity">
                  <strong>{{ alertType(a.alert_type) }}</strong>
                  <p>{{ a.message || t('noDetails') }}</p>
                </div>
              </div>
            </div>
          </template>
        </div>
        <div class="hierarchy-modal-footer">
          <button type="button" class="btn-secondary" @click="emit('close')">{{ t('close') }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
