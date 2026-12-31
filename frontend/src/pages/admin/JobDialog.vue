<script setup>
// Follows a runner job to its end, showing its output. Jobs are files the
// runner writes as root, not rows in the database, so nothing announces
// them - and an upgrade or a restore takes this server down on the way.
import { nextTick, onMounted, onUnmounted, ref, shallowRef, useTemplateRef } from 'vue'
import AppModal from '../../components/AppModal.vue'
import { API_BASE, apiRequest, patient } from '../../core/api.js'
import { t } from '../../core/i18n.js'
import { jobState, watched } from './admin.js'

const { id, kind, done } = watched.value
const job = shallowRef({ state: 'queued' })
const lost = ref(false)
const log = useTemplateRef('log')
let timer = null
let stopped = false

async function poll() {
  try {
    const next = await apiRequest(`${API_BASE}/admin/jobs/${id}`, patient())
    if (stopped) return
    lost.value = false
    const box = log.value
    const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 20
    job.value = next
    if (atBottom) nextTick(() => { if (log.value) log.value.scrollTop = log.value.scrollHeight })
    if (next.state === 'ok' || next.state === 'failed') {
      done?.(next)
      return
    }
  } catch {
    if (stopped) return
    lost.value = true
  }
  timer = setTimeout(poll, lost.value ? 3000 : 1500)
}
onMounted(poll)
onUnmounted(() => { stopped = true; clearTimeout(timer) })
</script>

<template>
  <AppModal :title="t(`kind_${kind}`)" width="min(960px, 100%)" modal-class="admin-modal" overlay-class="admin-modal-overlay"
    dismissable @close="watched = null">
    <div id="job-state">
      <template v-if="lost"><span class="badge warn">{{ t('jobRunning') }}</span> <span class="admin-hint">{{ t('jobReconnect') }}</span></template>
      <template v-else><span class="badge" :class="jobState(job.state).level">{{ jobState(job.state).text }}</span>
        <span class="admin-hint">{{ job.summary || (job.state === 'queued' ? t('jobWaiting') : '') }}</span></template>
    </div>
    <pre id="job-log" ref="log" class="admin-pre">{{ job.log }}</pre>
    <template #footer><button type="button" class="btn-secondary" @click="watched = null">{{ t('close') }}</button></template>
  </AppModal>
</template>
