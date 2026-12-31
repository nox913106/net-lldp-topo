<script setup>
/* One job of the background runner while it works: its state and what it writes. An upgrade and a restore restart the server this asks. */
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { get, t, Unreachable } from '../base.js';
import Modal from '../parts/Modal.vue';
import JobBadge from './JobBadge.vue';

const props = defineProps({ id: String, kind: String });
const emit = defineEmits(['close']);
const job = shallowRef({ state: 'queued' }), away = ref(false), wrong = ref(''), log = ref(null);
let timer = 0, gone = false;
async function look() {
  try {
    const now = await get(`/admin/jobs/${props.id}`);
    if (gone) return;
    away.value = false;
    wrong.value = '';
    const box = log.value, atEnd = !box || box.scrollTop + box.clientHeight >= box.scrollHeight - 20;
    job.value = now;
    if (atEnd) nextTick(() => { if (log.value) log.value.scrollTop = log.value.scrollHeight; });
    if (['ok', 'failed'].includes(now.state)) return;
  } catch (e) {
    if (gone) return;
    away.value = e instanceof Unreachable;
    wrong.value = away.value ? '' : e.message;
    if (e.status === 404) return;
  }
  timer = setTimeout(look, away.value ? 3000 : 1500);
}
onMounted(look);
onBeforeUnmount(() => { gone = true; clearTimeout(timer); });
</script>

<template>
  <Modal id="job-window" :label="t('kind_' + kind)" :width="960" stay @close="emit('close')">
    <p class="job-state" role="status">
      <JobBadge :state="away ? 'running' : job.state" />
      <span class="admin-hint">{{ wrong || (away ? t('jobReconnect') : job.summary || (job.state === 'queued' ? t('jobWaiting') : '')) }}</span>
    </p>
    <pre id="job-log" ref="log" class="admin-pre" tabindex="0">{{ job.log }}</pre>
  </Modal>
</template>
