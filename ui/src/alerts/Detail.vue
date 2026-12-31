<script setup>
/* Everything about one alert. It stays open and follows the alert: when it ends, or somebody else acknowledges it, that is what it says. */
import { computed, ref, shallowRef } from 'vue';
import { alertType, dateTime, get, may, say, send, t } from '../base.js';
import { useLive } from '../live.js';
import { sure, write } from '../parts/dialogs.js';
import Modal from '../parts/Modal.vue';
import { ICONS } from './icons.js';

const props = defineProps({ a: Object });
const emit = defineEmits(['close', 'acknowledge', 'note']);
const past = shallowRef(null), busy = ref(false);
const history = useLive(['alerts'], async how => { past.value = await get(`/alerts/${props.a.id}/history`, how); });
/** What people did; that it began and ended is above */
const deeds = computed(() => (past.value?.history || []).filter(h => ['acknowledged', 'unsuppressed'].includes(h.event_type)));

/** "30 minutes", as the server keeps it */
function duration(said) {
  if (said === 'until_resolved') return t('untilResolved');
  const [n, unit] = said.split(' ');
  return `${n} ${t(unit)}`;
}
async function change(work) {
  busy.value = true;
  try { await work(); } catch (e) { say(e.message, 'error'); } finally { busy.value = false; }
  history.refresh();
}
async function resume() {
  if (await sure(t('confirmUnsuppress'), { title: t('resumeNotifications'), ok: t('resumeNotifications') })) change(() => send('POST', `/alerts/${props.a.id}/unsuppress`, {}));
}
async function edit(h) {
  const said = await write(t('editReasonPrompt'), { title: t('edit'), value: h.reason, ok: t('save') });
  if (said) change(() => send('PUT', `/alerts/${props.a.id}/history/${h.id}`, { reason: said.text }));
}
async function remove(h) {
  const said = await write(t('deleteReasonPrompt'), { title: t('delete'), ok: t('delete'), danger: true, check: past.value.is_suppressed ? t('alsoResume') : null });
  if (said) change(() => send('DELETE', `/alerts/${props.a.id}/history/${h.id}`, { delete_reason: said.text, restore_notifications: said.checked }));
}
</script>

<template>
  <Modal id="alert-detail-modal" :label="alertType(a.alert_type)" :width="620" @close="emit('close')">
    <template #title>{{ ICONS[a.alert_type] || '⚠️' }} {{ alertType(a.alert_type) }}</template>
    <section class="alert-detail-section">
      <h4>{{ t('device') }}</h4>
      <div class="device-info-box" :class="a.is_active ? a.severity : 'over'">
        <b>{{ a.hostname || '—' }}</b><span>{{ t('ipAddress') }}: {{ a.ip_address || '—' }}</span>
        <a v-if="a.device_id" :href="'/?focus=' + a.device_id">{{ t('viewInTopology') }}</a>
      </div>
    </section>
    <section class="alert-detail-section"><h4>{{ t('message') }}</h4><p>{{ a.message || t('noDetails') }}</p></section>
    <section class="alert-detail-section">
      <h4>{{ t('timeline') }}</h4>
      <p>{{ t('status') }}: <b id="alert-state" :class="a.is_active ? 'bad' : 'good'">{{ t(a.is_active ? 'alertOpen' : 'alertEnded') }}</b></p>
      <p>{{ t('triggeredAt') }}: {{ dateTime(a.triggered_at) }}</p>
      <p v-if="a.recovered_at">{{ t('endedAt') }}: {{ dateTime(a.recovered_at) }}</p>
    </section>
    <section v-if="a.acknowledged_at || deeds.length" class="alert-detail-section">
      <h4>{{ t('acknowledgeHistory') }}</h4>
      <p v-if="history.error" class="form-error" role="alert">{{ t('errorLoadingHistory') }}: {{ history.error.message }}</p>
      <div v-if="past?.is_suppressed" class="quiet-now">
        <span>{{ t('notificationsSuppressed') }}（{{ past.suppress_until ? `${t('until')} ${dateTime(past.suppress_until)}` : t('untilResolved') }}）</span>
        <button v-if="may('operator')" type="button" class="btn-ack" :disabled="busy" @click="resume">{{ t('resumeNotifications') }}</button>
      </div>
      <div v-for="h in deeds" :key="h.id" class="ack-history-item" :class="{ deleted: h.is_deleted }">
        <div class="ack-history-header">
          <span>{{ dateTime(h.event_time) }}</span>
          <span><b v-if="h.event_type === 'unsuppressed'">{{ t('resumeNotifications') }} · </b>{{ h.acknowledged_by || '—' }}<em v-if="h.suppress_duration"> · {{ t('suppressNotifications') }} {{ duration(h.suppress_duration) }}</em></span>
        </div>
        <template v-if="h.event_type === 'acknowledged'">
          <div class="ack-history-reason">{{ h.reason || t('noReason') }}</div>
          <div v-if="h.is_deleted" class="ack-history-gone">{{ t('deletedBy') }}: {{ h.deleted_by }} — {{ h.delete_reason }}</div>
          <div v-else-if="may('operator')" class="ack-history-actions">
            <button type="button" class="btn-ack" :disabled="busy" @click="edit(h)">{{ t('edit') }}</button>
            <button type="button" class="btn-ack danger" :disabled="busy" @click="remove(h)">{{ t('delete') }}</button>
          </div>
        </template>
      </div>
      <p v-if="past && !deeds.length">{{ t('noHistory') }}</p>
    </section>
    <template #foot>
      <button type="button" class="btn-secondary" @click="emit('close')">{{ t('close') }}</button>
      <template v-if="may('operator')">
        <button v-if="a.acknowledged_at" id="btn-add-note" type="button" class="btn-secondary" @click="emit('note')">{{ t('addNote') }}</button>
        <button v-else-if="a.is_active" id="btn-ack-from-detail" type="button" class="btn-primary" @click="emit('acknowledge')">{{ t('acknowledgeAlert') }}</button>
      </template>
    </template>
  </Modal>
</template>
