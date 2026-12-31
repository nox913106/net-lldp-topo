<script setup>
import { ref, shallowRef } from 'vue'
import AppModal from './AppModal.vue'
import { API_BASE, apiJson, apiRequest, patient } from '../core/api.js'
import { askConfirm, askText, toast } from '../core/dialogs.js'
import { alertIcon, alertType, dateTime } from '../core/format.js'
import { t } from '../core/i18n.js'
import { useLive } from '../core/live.js'
import { me } from '../core/session.js'

const props = defineProps({ alert: { type: Object, required: true } })
const emit = defineEmits(['close', 'acknowledge'])

const history = shallowRef(null)
const failed = ref(false)
const refresh = useLive(['alerts'], async ctx => {
  try {
    const data = await apiRequest(`${API_BASE}/alerts/${props.alert.id}/history`, patient())
    if (ctx.current()) history.value = data
    failed.value = false
  } catch (error) {
    console.error('Error loading ack history:', error)
    if (ctx.current() && !history.value) failed.value = true
  }
})

// Who did it is whoever is logged in; the server says so itself
const user = () => me.value?.username || ''

async function change(request) {
  try {
    await request
    refresh()
  } catch (err) {
    toast(`${t('saveFailed')}: ${err.message}`, true)
  }
}

async function resume() {
  if (!await askConfirm(t('confirmUnsuppress'), t('resumeNotifications'))) return
  change(apiRequest(`${API_BASE}/alerts/${props.alert.id}/unsuppress`, apiJson('POST', { unsuppressed_by: user() })))
}

async function editReason(entry) {
  const reason = await askText(t('editReasonPrompt'), t('edit'))
  if (!reason) return
  change(apiRequest(`${API_BASE}/alerts/${props.alert.id}/history/${entry.id}`, apiJson('PUT', { reason })))
}

async function deleteReason(entry) {
  const reason = await askText(t('deleteReasonPrompt'), t('delete'))
  if (!reason) return
  const restore = await askConfirm(t('confirmRestoreNotifications'))
  change(apiRequest(`${API_BASE}/alerts/${props.alert.id}/history/${entry.id}`, apiJson('DELETE', {
    deleted_by: user(), delete_reason: reason, restore_notifications: restore,
  })))
}
</script>

<template>
  <AppModal :title="`${alertIcon(alert.alert_type)} ${alertType(alert.alert_type)}`" width="600px" dismissable @close="emit('close')">
    <div class="alert-detail-section">
      <h4>{{ t('device') }}</h4>
      <div class="device-info-box">
        <strong>{{ alert.hostname || t('unknown') }}</strong>
        <div class="muted">IP: {{ alert.ip_address || '-' }}</div>
      </div>
    </div>
    <div class="alert-detail-section">
      <h4>{{ t('message') }}</h4>
      <p>{{ alert.message || t('noDetails') }}</p>
    </div>
    <div class="alert-detail-section">
      <h4>{{ t('timeline') }}</h4>
      <p>{{ t('triggeredAt') }}: {{ dateTime(alert.triggered_at) }}</p>
      <p>{{ t('status') }}: <span class="alert-state" :class="{ open: alert.is_active }">{{ t(alert.is_active ? 'triggered' : 'recovered') }}</span></p>
    </div>
    <div v-if="alert.acknowledged_at" class="alert-detail-section">
      <h4>{{ t('acknowledgeHistory') }}</h4>
      <p v-if="failed" class="ack-error">{{ t('errorLoadingHistory') }}</p>
      <p v-else-if="!history">{{ t('loading') }}</p>
      <p v-else-if="!history.history.length" class="muted">{{ t('noHistory') }}</p>
      <template v-else>
        <div v-if="history.is_suppressed" class="ack-suppressed">
          <span>⏸ {{ t('notificationsSuppressed') }} ({{ history.suppress_until ? `${t('until')} ${dateTime(history.suppress_until)}` : t('untilResolved') }})</span>
          <button type="button" class="btn-secondary" @click="resume">▶ {{ t('resumeNotifications') }}</button>
        </div>
        <div v-for="(h, i) in history.history" :key="h.id" class="ack-history-item" :class="{ deleted: h.is_deleted }">
          <div class="ack-history-header">
            <span>#{{ history.history.length - i }} - {{ dateTime(h.event_time) }}</span>
            <span>{{ h.acknowledged_by || t('unknown') }} <span v-if="h.suppress_duration" class="ack-duration">⏸ {{ h.suppress_duration === 'until_resolved' ? t('untilResolved') : h.suppress_duration }}</span></span>
          </div>
          <div class="ack-history-reason">{{ h.reason || t('noReason') }}</div>
          <div v-if="h.is_deleted" class="ack-deleted">{{ t('deletedBy') }}: {{ h.deleted_by }} - {{ h.delete_reason }}</div>
          <div v-else class="ack-history-actions">
            <button type="button" class="btn-secondary" @click="editReason(h)">✏️ {{ t('edit') }}</button>
            <button type="button" class="btn-secondary danger" @click="deleteReason(h)">🗑️ {{ t('delete') }}</button>
          </div>
        </div>
      </template>
    </div>
    <template #footer>
      <button type="button" class="btn-secondary" @click="emit('close')">{{ t('close') }}</button>
      <button v-if="alert.acknowledged_at" id="btn-add-note" type="button" class="btn-secondary" @click="emit('acknowledge', 'note')">{{ t('addNote') }}</button>
      <button v-else-if="alert.is_active" id="btn-ack-from-detail" type="button" class="btn-ack" @click="emit('acknowledge', 'ack')">{{ t('acknowledgeAlert') }}</button>
    </template>
  </AppModal>
</template>
