<script setup>
/* The side panel for a device. `device` is the newest there is of it, so the numbers move while it is open. */
import { ref, watch } from 'vue';
import { alertType, get, t } from '../base.js';
import { statusName, typeName, vendorName } from '../kinds.js';
import { useLive } from '../live.js';
import Meter from './Meter.vue';

const props = defineProps({ device: Object });
const emit = defineEmits(['details']);
const alerts = ref(null);
const list = useLive(['alerts'], async how => {
  if (!(props.device.alert_count > 0)) { alerts.value = []; return; }
  alerts.value = (await get(`/alerts?device_id=${props.device.id}&is_active=true`, how)).alerts;
}, { wall: true });
watch(() => props.device.id, () => { alerts.value = null; list.refresh(); });
watch(() => props.device.alert_count, () => list.refresh());
</script>

<template>
  <div class="detail-section">
    <h4>{{ t('deviceInfo') }}</h4>
    <div class="detail-row"><span class="detail-label">{{ t('ipAddress') }}</span><span class="detail-value">{{ device.ip_address }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('type') }}</span><span class="detail-value">{{ typeName(device.device_type || 'unknown') }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('vendor') }}</span><span class="detail-value">{{ vendorName(device.vendor || 'unknown') }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('status') }}</span><span class="detail-value">{{ statusName(device.status) }}</span></div>
  </div>
  <div class="detail-section">
    <h4>{{ t('metrics') }}</h4>
    <div class="seg-meters">
      <Meter :label="t('cpu')" :value="device.cpu_percent" />
      <Meter :label="t('memory')" :value="device.memory_percent" />
    </div>
  </div>
  <div v-if="device.alert_count > 0" class="detail-section">
    <h4>{{ t('alerts') }} ({{ device.alert_count }})</h4>
    <div id="device-alerts-list" class="panel-alerts">
      <p v-if="!alerts" class="quiet">{{ t('loadingAlerts') }}</p>
      <div v-for="a in alerts" :key="a.id" class="panel-alert" :class="a.severity">
        <div class="panel-alert-type">{{ alertType(a.alert_type) }}</div>
        <div>{{ a.message || t('noDetails') }}</div>
        <div v-if="a.current_value">{{ t('value') }}: {{ a.current_value.toFixed(1) }} ({{ t('threshold').toLowerCase() }}: {{ a.threshold_value || '-' }})</div>
      </div>
      <p v-if="alerts && !alerts.length" class="quiet">{{ t('noActiveAlerts') }}</p>
    </div>
  </div>
  <div class="detail-section panel-more">
    <button type="button" class="control-btn" @click="emit('details', device.id)">{{ t('viewFullDetails') }} →</button>
  </div>
</template>
