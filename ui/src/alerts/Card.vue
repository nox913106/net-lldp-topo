<script setup>
/* One alert in the list. An alert that is known to be the cause of others lists the devices behind it. */
import { computed, ref } from 'vue';
import { alertText, alertType, dateTime, may, t } from '../base.js';
import { ICONS } from './icons.js';

const props = defineProps({ a: Object });
const emit = defineEmits(['open', 'acknowledge']);
const behind = computed(() => (props.a.details?.is_root_cause && props.a.details.affected_hostnames) || []);
const open = ref(false);
</script>

<template>
  <div :class="{ 'alert-group': behind.length, 'root-cause-group': behind.length }">
    <div class="alert-card" :class="[a.severity, { 'root-cause': a.details?.is_root_cause, over: !a.is_active }]" role="button" tabindex="0" :data-alert-id="a.id" @click="emit('open')" @keydown.enter.self="emit('open')" @keydown.space.self.prevent="emit('open')">
      <div class="alert-header">
        <span class="alert-type">{{ ICONS[a.alert_type] || '⚠️' }} {{ alertType(a.alert_type) }}</span>
        <span class="alert-severity" :class="a.severity">{{ t(a.severity) }}</span>
      </div>
      <div v-if="a.details?.is_root_cause" class="root-cause-tag">{{ t('rootCause') }}</div>
      <div class="alert-message">{{ alertText(a) }}</div>
      <div class="alert-meta">
        <span>{{ dateTime(a.triggered_at) }}<template v-if="!a.is_active"> → {{ dateTime(a.recovered_at) }}</template></span>
        <div class="alert-actions">
          <span v-if="a.is_active && a.is_suppressed" class="alert-quiet">{{ t('notificationsSuppressed') }}</span>
          <span v-if="a.acknowledged_at" :title="a.acknowledge_reason || null">✓ {{ t('acked') }}<template v-if="a.acknowledged_by"> · {{ a.acknowledged_by }}</template></span>
          <button v-else-if="a.is_active && may('operator')" type="button" class="btn-ack" @click.stop="emit('acknowledge')">{{ t('acknowledge') }}</button>
        </div>
      </div>
    </div>
    <template v-if="behind.length">
      <button type="button" class="affected-devices-summary" :class="{ expanded: open }" :aria-expanded="open" @click="open = !open">
        <span class="expand-icon">▶</span><span>{{ a.details.impact_count || behind.length }} {{ t('devicesAffected') }}</span>
        <span class="affected-preview">{{ behind.slice(0, 3).join(', ') }}{{ behind.length > 3 ? '…' : '' }}</span>
      </button>
      <div v-if="open" class="affected-devices-list"><div v-for="h in behind" :key="h" class="affected-device-item"><span class="offline-dot">●</span>{{ h }}</div></div>
    </template>
  </div>
</template>
