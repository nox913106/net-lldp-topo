<script setup>
/* Adding an alert profile, or changing one */
import { reactive, ref } from 'vue';
import { say, send, t } from '../base.js';
import Modal from '../parts/Modal.vue';
import { LEVELS } from './levels.js';

const props = defineProps({ profile: Object });
const emit = defineEmits(['close', 'done']);
const had = props.profile?.thresholds || {};
const form = reactive({
  name: props.profile?.name || '', description: props.profile?.description || '', wait: had.trap?.requires_poll === true,
  levels: Object.fromEntries(LEVELS.map(([key, , warning, critical]) => [key, { warning: had[key]?.warning ?? warning, critical: had[key]?.critical ?? critical }])),
});
const wrong = ref(''), busy = ref(false);

async function submit() {
  if (busy.value) return;
  const right = n => typeof n === 'number' && n >= 1 && n <= 100;
  wrong.value = !form.name.trim() ? t('profileNameRequired') : Object.values(form.levels).some(l => !right(l.warning) || !right(l.critical) || l.warning >= l.critical) ? t('levelsWrong') : '';
  if (wrong.value) return;
  // What this form does not show stays as it is: a profile can hold more than these (the collector reads its own keys)
  const thresholds = { ...had, trap: { ...had.trap, requires_poll: form.wait } };
  for (const [key, level] of Object.entries(form.levels)) thresholds[key] = { recovery_buffer: 10, ...had[key], ...level };
  const body = { name: form.name.trim(), description: form.description.trim() || null, thresholds };
  busy.value = true;
  try {
    if (props.profile) await send('PUT', `/profiles/${props.profile.id}`, body); else await send('POST', '/profiles', body);
    say(t('saved'));
    emit('done');
  } catch (e) { wrong.value = `${t('saveFailed')}: ${e.message}`; } finally { busy.value = false; }
}
</script>

<template>
  <Modal id="profile-modal" :label="t(profile ? 'editProfile' : 'addProfile')" :width="480" stay @close="emit('close')">
    <form id="profile-form" class="form-grid" novalidate @submit.prevent="submit" @input="wrong = ''">
      <label class="wide">{{ t('profileName') }}<input id="profile-name" v-model="form.name" class="field" type="text" maxlength="100" autocomplete="off" autofocus></label>
      <label class="wide">{{ t('description') }}<input id="profile-desc" v-model="form.description" class="field" type="text" autocomplete="off"></label>
      <fieldset v-for="[key, , , , title] in LEVELS" :key="key" class="wide form-grid">
        <legend>{{ t(title) }}</legend>
        <label>{{ t('warning') }}<input :id="key + '-warning'" v-model.number="form.levels[key].warning" class="field" type="number" min="1" max="100"></label>
        <label>{{ t('critical') }}<input :id="key + '-critical'" v-model.number="form.levels[key].critical" class="field" type="number" min="1" max="100"></label>
      </fieldset>
      <div class="wide"><label class="tick"><input id="trap-requires-poll" v-model="form.wait" type="checkbox"> {{ t('trapWaits') }}</label><p class="form-help">{{ t('trapWaitsHelp') }}</p></div>
    </form>
    <p v-if="wrong" class="form-error" role="alert">{{ wrong }}</p>
    <template #foot>
      <button type="button" class="btn-secondary" @click="emit('close')">{{ t('cancel') }}</button>
      <button id="btn-profile-save" type="submit" form="profile-form" class="btn-primary" :disabled="busy">{{ t('save') }}</button>
    </template>
  </Modal>
</template>
