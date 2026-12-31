<script setup>
/* The side panel for a link. */
import { bandwidth, percent, t } from '../base.js';

defineProps({ link: Object, ends: Array });      // the names of its two devices
const COLOUR = { normal: 'success', elevated: 'elevated', warning: 'warning', critical: 'danger' };
</script>

<template>
  <div class="detail-section">
    <h4>{{ t('connection') }}</h4>
    <div class="detail-row"><span class="detail-label">{{ t('from') }}</span><span class="detail-value">{{ ends[0] || t('unknown') }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('to') }}</span><span class="detail-value">{{ ends[1] || t('unknown') }}</span></div>
  </div>
  <div class="detail-section">
    <h4>{{ t('bandwidth') }}</h4>
    <div class="detail-row"><span class="detail-label">{{ t('total') }}</span><span class="detail-value">{{ bandwidth(link.total_bandwidth_mbps) }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('inUtilization') }}</span><span class="detail-value">{{ percent(link.utilization_in_percent) }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('outUtilization') }}</span><span class="detail-value">{{ percent(link.utilization_out_percent) }}</span></div>
    <div class="detail-row"><span class="detail-label">{{ t('status') }}</span><span class="detail-value" :style="{ color: `var(--${COLOUR[link.status] || 'text-secondary'})` }">{{ t(link.status) }}</span></div>
  </div>
  <div v-if="link.port_details?.length" class="detail-section">
    <h4>{{ t('portDetails') }}</h4>
    <div class="port-list">
      <div v-for="(p, i) in link.port_details" :key="i" class="port-item"><span class="port-name">{{ p.local_port }} ↔ {{ p.remote_port }}</span><span class="port-util">{{ bandwidth(p.bandwidth_mbps) }}</span></div>
    </div>
  </div>
</template>
