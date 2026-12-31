<script setup>
/* Acknowledging one alert or several, or adding a note to one: a reason, and whether to be told about it for now. */
import { ref } from 'vue';
import { say, send, t } from '../base.js';
import Modal from '../parts/Modal.vue';

const props = defineProps({ ids: Array, note: Boolean });
const emit = defineEmits(['close', 'done']);
const reason = ref(''), pause = ref('none'), amount = ref(30), unit = ref('minutes');
const wrong = ref(''), busy = ref(false);
const title = props.note ? t('addNote') : props.ids.length > 1 ? t('acknowledgeMany', { n: props.ids.length }) : t('acknowledgeAlert');

async function submit() {
  wrong.value = reason.value.trim() ? '' : t('reasonRequired');
  if (!wrong.value && pause.value === 'duration' && !(Number.isInteger(amount.value) && amount.value > 0 && amount.value < 10000)) wrong.value = t('durationWrong');
  if (wrong.value || busy.value) return;
  busy.value = true;
  const body = {
    reason: reason.value.trim(),
    suppress_value: pause.value === 'duration' ? amount.value : null,
    suppress_unit: pause.value === 'duration' ? unit.value : pause.value === 'until_resolved' ? 'until_resolved' : null,
  };
  try {
    if (props.ids.length > 1) {
      const { acknowledged } = await send('POST', '/alerts/acknowledge', { ...body, ids: props.ids });
      say(t('acknowledgedMany', { n: acknowledged }));
    } else await send('POST', `/alerts/${props.ids[0]}/acknowledge`, body);
    emit('done');
  } catch (e) { wrong.value = e.message; } finally { busy.value = false; }
}
</script>

<template>
  <Modal id="ack-modal" :label="title" :width="480" stay @close="emit('close')">
    <form id="ack-form" novalidate @submit.prevent="submit">
      <label class="question-text" for="ack-reason">{{ note ? t('enterNotePrompt') : ids.length > 1 ? t('enterReasonMany') : t('enterReason') }}</label>
      <textarea id="ack-reason" v-model="reason" class="field" rows="3" autofocus @input="wrong = ''" @keydown.ctrl.enter="submit" @keydown.meta.enter="submit"></textarea>
      <fieldset class="pause">
        <legend>{{ t('suppressNotifications') }}</legend>
        <label class="tick"><input v-model="pause" type="radio" name="suppress-type" value="none">{{ t('noSuppress') }}</label>
        <div class="pause-for">
          <label class="tick"><input v-model="pause" type="radio" name="suppress-type" value="duration">{{ t('customDuration') }}</label>
          <input id="suppress-value" v-model.number="amount" class="field" type="number" min="1" max="9999" :disabled="pause !== 'duration'" :aria-label="t('customDuration')">
          <select id="suppress-unit" v-model="unit" class="field" :disabled="pause !== 'duration'" :aria-label="t('customDuration')"><option v-for="u in ['minutes', 'hours', 'days']" :key="u" :value="u">{{ t(u) }}</option></select>
        </div>
        <label class="tick"><input v-model="pause" type="radio" name="suppress-type" value="until_resolved">{{ t('untilResolved') }}</label>
      </fieldset>
      <p v-if="wrong" id="ack-error" class="form-error" role="alert">{{ wrong }}</p>
    </form>
    <template #foot>
      <button type="button" class="btn-secondary" @click="emit('close')">{{ t('cancel') }}</button>
      <button type="submit" form="ack-form" class="btn-primary" :disabled="busy">{{ t('confirm') }}</button>
    </template>
  </Modal>
</template>
