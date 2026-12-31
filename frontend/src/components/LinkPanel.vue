<script setup>
import { bandwidth, utilization } from '../core/format.js'
import { t } from '../core/i18n.js'

defineProps({ link: { type: Object, required: true } })
</script>

<template>
  <div class="detail-section">
    <h4>{{ t('connection') }}</h4>
    <div class="detail-row"><span class="detail-label">{{ t('from') }}</span><span class="detail-value">{{ link.from || t('unknown') }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('to') }}</span><span class="detail-value">{{ link.to || t('unknown') }}</span></div>
  </div>
  <div class="detail-section">
    <h4>{{ t('bandwidth') }}</h4>
    <div class="detail-row"><span class="detail-label">{{ t('total') }}</span><span class="detail-value">{{ bandwidth(link.total_bandwidth_mbps) }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('inUtilization') }}</span><span class="detail-value">{{ utilization(link.utilization_in_percent) }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('outUtilization') }}</span><span class="detail-value">{{ utilization(link.utilization_out_percent) }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('status') }}</span><span class="detail-value link-state" :class="link.status">{{ t(link.status) }}</span></div>
  </div>
  <div v-if="link.port_details?.length" class="detail-section">
    <h4>{{ t('portDetails') }}</h4>
    <div class="port-list">
      <div v-for="p in link.port_details" :key="`${p.local_port}-${p.remote_port}`" class="port-item">
        <span class="port-name">{{ p.local_port }} ↔ {{ p.remote_port }}</span>
        <span class="port-util">{{ bandwidth(p.bandwidth_mbps) }}</span>
      </div>
    </div>
  </div>
</template>
