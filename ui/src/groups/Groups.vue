<script setup>
/* The groups page: the groups, and which devices are in them. A device starts in none ("unassigned"); that is where it is taken from. */
import { computed, reactive, ref, shallowRef } from 'vue';
import { get, may, say, send, t } from '../base.js';
import { statusName } from '../kinds.js';
import { useLive } from '../live.js';
import { sure } from '../parts/dialogs.js';
import Page from '../frame/Page.vue';
import GroupForm from './GroupForm.vue';

const LOOSE = 'unassigned';
const groups = shallowRef([]), loose = ref(null), devices = shallowRef(null);
const chosen = ref(null);                    // a group's id, or LOOSE
const picked = ref([]), target = ref('');    // the devices ticked, and where to

const state = useLive(['groups', 'devices'], async how => {
  const of = chosen.value;
  const [all, without, inside] = await Promise.all([
    get('/groups', how),
    get('/devices?ungrouped=true&limit=' + (of === LOOSE ? 0 : 1), how),
    typeof of === 'number' ? get(`/groups/${of}/devices`, how) : null,
  ]);
  groups.value = all;
  loose.value = without.total;
  // Somebody else deleted the group that is open
  if (typeof of === 'number' && !all.some(g => g.id === of)) { choose(null); return; }
  devices.value = of === null ? null : (inside || without).devices;
  picked.value = picked.value.filter(id => devices.value?.some(d => d.id === id));
  if (!all.some(g => g.id === target.value)) target.value = '';
});

/** The groups in the order they are drawn, each with how deep it is */
const tree = computed(() => {
  const walk = (parent, depth) => groups.value.filter(g => g.parent_id === parent).flatMap(g => [{ ...g, depth }, ...walk(g.id, depth + 1)]);
  return walk(null, 0);
});
const group = computed(() => tree.value.find(g => g.id === chosen.value));

function choose(which) {
  if (chosen.value === which) return;
  chosen.value = which;
  devices.value = null;
  picked.value = [];
  target.value = '';
  state.refresh();
}

const form = reactive({ open: false, group: null });
const edit = g => Object.assign(form, { open: true, group: g });
function saved(id) { form.open = false; if (chosen.value === null) choose(id); else state.refresh(); }
async function remove(g) {
  if (!await sure(t('confirmDeleteGroup', { name: g.name }), { title: t('delete'), ok: t('delete'), danger: true })) return;
  try {
    await send('DELETE', `/groups/${g.id}`);
    if (chosen.value === g.id) choose(null);
  } catch (e) { say(`${t('deleteFailed')}: ${e.message}`, 'error'); }
  state.refresh();
}

const busy = ref(false);
async function move(to) {
  if (to === '') return say(t('selectTargetGroup'), 'error');
  if (!picked.value.length) return say(t('selectDevicesFirst'), 'error');
  const device_ids = [...picked.value], from = group.value?.id ?? null;
  busy.value = true;
  try {
    if (to === null) await send('DELETE', `/groups/${from}/devices`, { device_ids });
    else await send('POST', `/groups/${to}/devices`, { device_ids, from_group_id: from });
    picked.value = [];
  } catch (e) { say(`${t('saveFailed')}: ${e.message}`, 'error'); } finally { busy.value = false; }
  state.refresh();
}
</script>

<template>
  <Page name="groups">
    <main class="groups-container">
      <section class="groups-sidebar">
        <div class="sidebar-header"><h2>{{ t('groups') }}</h2><button v-if="may('operator')" id="btn-add-group" type="button" class="btn-add" @click="edit(null)">{{ t('newGroup') }}</button></div>
        <div id="groups-tree" class="groups-tree">
          <button v-for="g in tree" :key="g.id" type="button" class="group-item" :class="{ active: g.id === chosen }" :aria-pressed="g.id === chosen" :style="{ paddingLeft: 0.75 + g.depth * 1.25 + 'rem' }" :title="g.description" @click="choose(g.id)">
            <i class="group-color" :style="{ background: g.color || '#58a6ff' }"></i><span class="group-name">{{ g.name }}</span><span class="group-count">{{ g.device_count }}</span>
          </button>
          <button type="button" class="group-item unassigned" :class="{ active: chosen === LOOSE }" :aria-pressed="chosen === LOOSE" @click="choose(LOOSE)">
            <span class="group-name">{{ t('unassigned') }}</span><span id="unassigned-count" class="group-count">{{ loose ?? '-' }}</span>
          </button>
        </div>
      </section>
      <section class="group-details">
        <div class="details-header">
          <h2 id="group-title">{{ chosen === LOOSE ? t('unassigned') : group ? group.name : t('selectAGroup') }}</h2>
          <div v-if="group && may('operator')" class="details-actions">
            <button id="btn-edit-group" type="button" class="btn-icon" @click="edit(group)">{{ t('edit') }}</button>
            <button id="btn-delete-group" type="button" class="btn-icon danger" @click="remove(group)">{{ t('delete') }}</button>
          </div>
        </div>
        <p v-if="state.error" class="load-error" role="alert">{{ state.error.message }} <button type="button" class="control-btn" @click="state.refresh()">{{ t('refresh') }}</button></p>
        <div id="device-list" class="device-list">
          <component :is="may('operator') ? 'label' : 'div'" v-for="d in devices" :key="d.id" class="device-row">
            <input v-if="may('operator')" v-model="picked" type="checkbox" :value="d.id">
            <div class="device-info"><div class="device-hostname">{{ d.hostname }}</div><div class="device-ip">{{ d.ip_address }}</div></div>
            <span class="device-status" :class="d.status === 'managed' ? 'online' : d.status">{{ statusName(d.status) }}</span>
          </component>
          <p v-if="!devices?.length && !state.error" class="none">{{ chosen === null ? t('noDevicesInGroup') : !devices ? t('loading') : t(chosen === LOOSE ? 'noUnassignedDevices' : may('operator') ? 'noDevicesHere' : 'noDevicesFound') }}</p>
        </div>
        <div v-if="chosen !== null && may('operator')" id="assignment-toolbar" class="assignment-toolbar">
          <select id="move-to-group" v-model="target" class="field" :aria-label="t('moveSelectedTo')"><option value="">{{ t('moveSelectedTo') }}</option><option v-for="g in tree.filter(x => x.id !== chosen)" :key="g.id" :value="g.id">{{ '\u2003'.repeat(g.depth) + g.name }}</option></select>
          <button id="btn-move" type="button" class="btn-primary" :disabled="busy" @click="move(target)">{{ t('move') }}</button>
          <button v-if="group" id="btn-remove" type="button" class="btn-secondary" :disabled="busy" @click="move(null)">{{ t('removeFromGroup') }}</button>
        </div>
      </section>
    </main>
    <GroupForm v-if="form.open" :group="form.group" :tree="tree" @close="form.open = false" @done="saved" />
  </Page>
</template>
