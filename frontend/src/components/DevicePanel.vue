<script setup>
import { shallowRef } from 'vue'
import SegMeter from './SegMeter.vue'
import { API_BASE, apiRequest, patient } from '../core/api.js'
import { alertType } from '../core/format.js'
import { t } from '../core/i18n.js'
import { useLive } from '../core/live.js'

const props = defineProps({ node: { type: Object, required: true } })
defineEmits(['details'])

const alerts = shallowRef(null)
useLive(['alerts'], async ctx => {
  const data = await apiRequest(`${API_BASE}/alerts?device_id=${props.node.id}&is_active=true`, patient())
  if (ctx.current()) alerts.value = data.alerts
})
</script>

<template>
  <div class="detail-section">
    <h4>{{ t('deviceInfo') }}</h4>
    <div class="detail-row"><span class="detail-label">{{ t('ipAddress') }}</span><span class="detail-value">{{ node.ip_address }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('type') }}</span><span class="detail-value">{{ t(node.device_type || 'unknown') }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('vendor') }}</span><span class="detail-value">{{ node.vendor || t('unknown') }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('status') }}</span><span class="detail-value">{{ t(node.status) }}</span></div>
  </div>
  <div class="detail-section">
    <h4>{{ t('metrics') }}</h4>
    <div class="seg-meters">
      <SegMeter :label="t('cpu')" :value="node.cpu_percent" />
      <SegMeter :label="t('memory')" :value="node.memory_percent" />
    </div>
  </div>
  <div v-if="alerts?.length" class="detail-section">
    <h4>{{ t('alerts') }} ({{ alerts.length }})</h4>
    <div class="device-alerts">
      <div v-for="a in alerts" :key="a.id" class="device-alert" :class="a.severity">
        <strong>{{ alertType(a.alert_type) }}</strong>
        <div>{{ a.message || t('noDetails') }}</div>
        <div v-if="a.current_value">{{ t('value') }}: {{ a.current_value.toFixed(1) }} ({{ t('threshold').toLowerCase() }}: {{ a.threshold_value || '-' }})</div>
      </div>
    </div>
  </div>
  <div class="detail-section">
    <button type="button" class="control-btn device-more" @click="$emit('details')">{{ t('viewFullDetails') }} →</button>
  </div>
</template>
