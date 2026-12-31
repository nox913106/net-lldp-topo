<script setup>
/* Alert profiles: from when on a device or a cable raises an alert */
import { reactive, shallowRef } from 'vue';
import { get, may, say, send, t } from '../base.js';
import { useLive } from '../live.js';
import { sure } from '../parts/dialogs.js';
import Panel from '../parts/Panel.vue';
import ProfileForm from './ProfileForm.vue';
import { LEVELS } from './levels.js';

const profiles = shallowRef([]);
const state = useLive(['profiles'], async how => { profiles.value = await get('/profiles', how); });
const form = reactive({ open: false, profile: null });
const edit = profile => Object.assign(form, { open: true, profile });
const levels = p => LEVELS.map(([key, short, warning, critical]) => `${t(short)} ${p.thresholds?.[key]?.warning ?? warning}/${p.thresholds?.[key]?.critical ?? critical}%`).join(' | ');
async function remove(p) {
  if (!await sure(t('confirmDeleteProfile', { name: p.name }), { title: t('delete'), ok: t('delete'), danger: true })) return;
  try { await send('DELETE', `/profiles/${p.id}`); } catch (e) { if (e.status !== 404) say(`${t('deleteFailed')}: ${e.message}`, 'error'); }
  state.refresh();
}
</script>

<template>
  <Panel id="alert-profiles" icon="🚨" :title="t('alertProfiles')">
    <template #actions><button v-if="may('operator')" type="button" class="btn-secondary" @click="edit(null)">{{ t('newProfile') }}</button></template>
    <p v-if="state.error" class="load-error" role="alert">{{ state.error.message }} <button type="button" class="control-btn" @click="state.refresh()">{{ t('refresh') }}</button></p>
    <ul id="profiles-list" class="profiles-list">
      <li v-for="p in profiles" :key="p.id" class="profile-card">
        <div class="profile-info">
          <span class="profile-name">{{ p.name }}</span><span v-if="p.is_default" class="profile-default">{{ t('default') }}</span>
          <span class="profile-thresholds">{{ levels(p) }}</span>
          <span v-if="p.description" class="profile-about">{{ p.description }}</span>
        </div>
        <div v-if="may('operator')" class="profile-actions">
          <button type="button" class="btn-icon" @click="edit(p)">{{ t('edit') }}</button>
          <button type="button" class="btn-icon danger" @click="remove(p)">{{ t('delete') }}</button>
        </div>
      </li>
    </ul>
    <p v-if="!profiles.length && !state.error" class="collector-quiet">{{ t(state.loading ? 'loading' : 'noProfiles') }}</p>
    <ProfileForm v-if="form.open" :profile="form.profile" @close="form.open = false" @done="form.open = false; state.refresh()" />
  </Panel>
</template>
