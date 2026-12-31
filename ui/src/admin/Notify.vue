<script setup>
/* Where alerts are sent, what the messages say, and what became of them. One form, saved as a whole; what a colleague saves meanwhile appears in it,
   except where something was changed here. */
import { computed, reactive, ref, shallowRef } from 'vue';
import { get, send, t } from '../base.js';
import { useLive } from '../live.js';
import { changed, follow, useDraft, useWork } from '../parts/form.js';
import Panel from '../parts/Panel.vue';
import Channel from './Channel.vue';
import Deliveries from './Deliveries.vue';
import Failed from './Failed.vue';
import { EVENTS, NEW_CHANNEL, openChannel, packChannel } from './channels.js';

const EXAMPLE = 'https://topomon.corp.local';
const form = reactive({ enabled: true, public_url: '', digest_threshold: 5, root_cause_only: false }), before = reactive({});
const channels = ref([]), had = ref([]);        // had: the channels as the server has them
const loaded = ref(false), defaults = shallowRef({}), names = shallowRef([]);

function open({ channels: list, templates, ...rest }) {
  const texts = EVENTS.flatMap(e => ['title', 'body'].map(part => [`${e}.${part}`, (templates[e] || defaults.value[e])[part]]));
  follow(form, before, { ...rest, ...Object.fromEntries(texts) });
  const now = list.map(openChannel);
  // Deleted by somebody else: gone here too. Deleted here: not back until it is saved, or left.
  const kept = channels.value.filter(c => now.some(x => x.id === c.id) || !had.value.some(x => x.id === c.id));
  for (const c of now) {
    const mine = kept.find(x => x.id === c.id), was = had.value.find(x => x.id === c.id);
    if (mine && was) follow(mine, was, c);
    else if (!was) kept.push({ ...c });
  }
  channels.value = kept;
  had.value = now;
}
const state = useLive(['system'], async how => {
  const data = await get('/admin/notifications', how);
  defaults.value = data.defaults;
  names.value = data.placeholders;
  open(data.value);
  loaded.value = true;
});
const dirty = computed(() => loaded.value && (Object.keys(changed(before, form)).length > 0 || channels.value.length !== had.value.length
  || channels.value.some(c => { const was = had.value.find(x => x.id === c.id); return !was || Object.keys(changed(was, c)).length > 0; })));
useDraft(() => dirty.value);

const { busy, run } = useWork();
const save = () => run(async () => {
  const now = { ...form }, list = channels.value.map(c => ({ ...c }));
  const templates = Object.fromEntries(EVENTS.map(e => [e, { title: now[`${e}.title`], body: now[`${e}.body`] }]));
  await send('PUT', '/admin/notifications', { enabled: now.enabled, public_url: now.public_url, digest_threshold: now.digest_threshold, root_cause_only: now.root_cause_only, templates, channels: list.map(packChannel) });
  Object.assign(before, now);
  had.value = list;
  await state.refresh();
}, t('saved'));
function add(type, name) {
  channels.value.push({ ...openChannel(NEW_CHANNEL), id: Math.random().toString(36).slice(2, 10), type, name });
}
const reset = event => { for (const part of ['title', 'body']) form[`${event}.${part}`] = defaults.value[event][part]; };
</script>

<template>
  <Failed :state="state" />
  <form id="notify-form" class="admin-stack" @submit.prevent="save">
    <fieldset class="admin-stack" :disabled="!loaded">
      <Panel :title="t('tabNotify')">
        <div class="form-grid">
          <label class="tick wide"><input v-model="form.enabled" name="enabled" type="checkbox"> {{ t('notifyEnabled') }}</label>
          <label class="wide">{{ t('publicUrl') }}<input v-model.trim="form.public_url" name="public_url" class="field" type="url" spellcheck="false" :placeholder="EXAMPLE"></label>
          <label>{{ t('digestThreshold') }}<input v-model.number="form.digest_threshold" name="digest_threshold" class="field" type="number" min="1" max="100" required></label>
          <label class="tick wide"><input v-model="form.root_cause_only" name="root_cause_only" type="checkbox"> {{ t('rootCauseOnly') }}</label>
        </div>
      </Panel>
      <Panel id="channels" :title="t('channels')">
        <template #actions>
          <button type="button" class="btn-secondary" @click="add('teams', 'Teams')">{{ t('addTeams') }}</button>
          <button type="button" class="btn-secondary" @click="add('webhook', 'Webhook')">{{ t('addWebhook') }}</button>
          <button type="button" class="btn-secondary" @click="add('email', 'Email')">{{ t('addEmail') }}</button>
        </template>
        <Channel v-for="c in channels" :key="c.id" :channel="c" @remove="channels = channels.filter(x => x !== c)" />
        <p v-if="!channels.length" class="admin-empty">{{ t(loaded ? 'none' : 'loading') }}</p>
      </Panel>
      <Panel id="templates" :title="t('templates')">
        <template v-if="loaded">
          <div v-for="e in EVENTS" :key="e" class="tpl-block">
            <div class="tpl-head"><strong>{{ t('ev_' + e) }}</strong><button type="button" class="btn-link" @click="reset(e)">{{ t('resetTemplate') }}</button></div>
            <div class="form-grid one">
              <label>{{ t('templateTitle') }}<input v-model="form[e + '.title']" :name="e + '.title'" class="field" type="text"></label>
              <label>{{ t('templateBody') }}<textarea v-model="form[e + '.body']" :name="e + '.body'" class="field mono" rows="3"></textarea></label>
            </div>
          </div>
        </template>
        <p class="admin-hint placeholders">{{ t('placeholders') }}：<code v-for="p in names" :key="p">{{ '{' + p + '}' }}</code></p>
      </Panel>
      <div class="save-bar" :class="{ dirty }"><span v-if="dirty" role="status">{{ t('unsavedChanges') }}</span><button type="submit" class="btn-primary" :disabled="busy || !dirty">{{ t('save') }}</button></div>
    </fieldset>
  </form>
  <Deliveries />
</template>
