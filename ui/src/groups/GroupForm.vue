<script setup>
/* Adding a group, or changing one */
import { computed, reactive, ref } from 'vue';
import { say, send, t } from '../base.js';
import { changed } from '../parts/form.js';
import Modal from '../parts/Modal.vue';

const props = defineProps({ group: Object, tree: Array });
const emit = defineEmits(['close', 'done']);
const g = props.group || {};
const start = { name: g.name || '', description: g.description || '', parent_id: g.parent_id || '', color: g.color || '#58a6ff' };
const form = reactive({ ...start });
const wrong = ref(''), busy = ref(false);

/** Where it can go: not into itself, nor into what is inside it */
const places = computed(() => {
  const inside = new Set([g.id]);
  return props.tree.filter(x => {
    if (inside.has(x.parent_id)) inside.add(x.id);
    return !inside.has(x.id);
  });
});

async function submit() {
  if (busy.value) return;
  const now = { ...form, name: form.name.trim(), description: form.description.trim() };
  wrong.value = now.name ? '' : t('groupNameRequired');
  if (wrong.value) return;
  const body = props.group ? changed(start, now) : now;
  for (const k of ['description', 'parent_id']) if (body[k] === '') body[k] = null;
  busy.value = true;
  try {
    let id = g.id;
    if (!props.group) ({ id } = await send('POST', '/groups', body));
    else if (Object.keys(body).length) await send('PUT', `/groups/${id}`, body);
    say(t('saved'));
    emit('done', id);
  } catch (e) { wrong.value = `${t('saveFailed')}: ${e.message}`; } finally { busy.value = false; }
}
</script>

<template>
  <Modal id="group-modal" :label="t(group ? 'editGroup' : 'addGroup')" :width="460" stay @close="emit('close')">
    <form id="group-form" class="form-grid" novalidate @submit.prevent="submit" @input="wrong = ''">
      <label class="wide">{{ t('groupName') }}<input id="group-name" v-model="form.name" class="field" type="text" maxlength="100" autocomplete="off" autofocus></label>
      <label class="wide">{{ t('description') }}<textarea id="group-description" v-model="form.description" class="field" rows="3"></textarea></label>
      <label>{{ t('parentGroup') }}<select id="group-parent" v-model="form.parent_id" class="field"><option value="">{{ t('noneTopLevel') }}</option><option v-for="p in places" :key="p.id" :value="p.id">{{ '\u2003'.repeat(p.depth) + p.name }}</option></select></label>
      <label>{{ t('color') }}<input id="group-color" v-model="form.color" class="field" type="color"></label>
    </form>
    <p v-if="wrong" class="form-error" role="alert">{{ wrong }}</p>
    <template #foot>
      <button type="button" class="btn-secondary" @click="emit('close')">{{ t('cancel') }}</button>
      <button id="btn-modal-save" type="submit" form="group-form" class="btn-primary" :disabled="busy">{{ t('save') }}</button>
    </template>
  </Modal>
</template>
