<script setup>
/* Everything about one device: what it hangs on, what hangs on it, its alerts. */
import { ref } from 'vue';
import { alertType, get, t } from '../base.js';
import { useLive } from '../live.js';
import Modal from '../parts/Modal.vue';

const props = defineProps({ id: Number });
const emit = defineEmits(['close']);
const all = ref(null), alerts = ref([]);
const state = useLive(['devices', 'alerts'], async how => {
  const [device, open] = await Promise.all([get(`/devices/${props.id}/hierarchy`, how), get(`/alerts?device_id=${props.id}&is_active=true`, how)]);
  all.value = device;
  alerts.value = open.alerts;
}, { wall: true });
const pct = v => (v == null ? 'N/A' : v.toFixed(1) + '%');
</script>

<template>
  <Modal id="hierarchy-modal" :label="all?.device.hostname || t('deviceInformation')" @close="emit('close')">
    <template #title>{{ all?.device.hostname }} <span v-if="all" class="hierarchy-status head" :class="{ offline: all.device.status === 'offline' }">{{ t(all.device.status) }}</span></template>
    <p v-if="!all" class="quiet">{{ state.error ? `${t('failedToLoadHierarchy')} ${state.error.message}` : t('loading') }}</p>
    <template v-else>
      <div class="hierarchy-section">
        <h3>📋 {{ t('deviceInformation') }}</h3>
        <div class="device-info-grid">
          <div><span class="label">{{ t('ipAddress') }}</span><span class="value">{{ all.device.ip_address }}</span></div>
          <div><span class="label">{{ t('type') }}</span><span class="value">{{ t(all.device.device_type || 'unknown') }}</span></div>
          <div><span class="label">{{ t('vendor') }}</span><span class="value">{{ all.device.vendor || '-' }}</span></div>
          <div><span class="label">{{ t('model') }}</span><span class="value">{{ all.device.model || '-' }}</span></div>
          <div><span class="label">{{ t('firmware') }}</span><span class="value">{{ all.device.firmware_version || '-' }}</span></div>
          <div><span class="label">{{ t('cpu') }}</span><span class="value">{{ pct(all.device.cpu_percent) }}</span></div>
          <div><span class="label">{{ t('memory') }}</span><span class="value">{{ pct(all.device.memory_percent) }}</span></div>
        </div>
      </div>
      <div v-if="all.ancestors.length" class="hierarchy-section">
        <h3>⬆️ {{ t('upstreamDevices') }} ({{ all.ancestors.length }})</h3>
        <div class="hierarchy-tree">
          <div v-for="(a, i) in [...all.ancestors].reverse()" :key="a.id" class="hierarchy-item" :style="{ marginLeft: `${i * 1.5}rem` }">
            <span class="hierarchy-icon">↑</span><span class="hierarchy-hostname">{{ a.hostname }}</span><span class="hierarchy-type">{{ t(a.device_type || 'unknown') }}</span>
            <span class="hierarchy-status" :class="{ offline: a.status === 'offline' }">{{ t(a.status) }}</span>
          </div>
          <div class="hierarchy-item current">
            <span class="hierarchy-icon">●</span><span class="hierarchy-hostname">{{ all.device.hostname }}</span><span class="hierarchy-type">{{ t(all.device.device_type || 'unknown') }}</span>
            <span class="hierarchy-status" :class="{ offline: all.device.status === 'offline' }">{{ t(all.device.status) }}</span>
          </div>
        </div>
      </div>
      <div v-if="all.children.length" class="hierarchy-section">
        <h3>⬇️ {{ t('downstreamDevices') }} ({{ all.children.length }})</h3>
        <div class="hierarchy-children-list">
          <div v-for="c in all.children" :key="c.id" class="hierarchy-child">
            <span class="hierarchy-hostname">{{ c.hostname }}</span><span class="hierarchy-meta">{{ c.ip_address }} | {{ t(c.device_type || 'unknown') }}</span>
            <span class="hierarchy-status" :class="{ offline: c.status === 'offline' }">{{ t(c.status) }}</span>
          </div>
        </div>
      </div>
      <div v-if="alerts.length" class="hierarchy-section">
        <h3>⚠️ {{ t('activeAlerts') }} ({{ alerts.length }})</h3>
        <div class="hierarchy-alerts-list">
          <div v-for="a in alerts" :key="a.id" class="hierarchy-alert" :class="a.severity"><strong>{{ alertType(a.alert_type) }}</strong><p>{{ a.message || t('noDetails') }}</p></div>
        </div>
      </div>
    </template>
  </Modal>
</template>
