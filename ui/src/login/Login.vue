<script setup>
/* Signing in; waiting for somebody to grant a role; and changing the password - because it was set by someone else, or because the account menu was asked for it. */
import { nextTick, onBeforeUnmount, reactive, ref, shallowRef } from 'vue';
import { get, lang, send, setLang, t } from '../base.js';

const LANGUAGES = [['zh-TW', '繁體中文'], ['zh-CN', '简体中文'], ['en', 'English']];
const params = new URLSearchParams(location.search);
/** Only ever back to a page of this site: "/devices", not "//evil.example" or another address - or this page could be used to send people there */
function next() {
  const to = params.get('next') || '/';
  if (!/^\/(?!\/)[^\s\\]*$/.test(to) || to.startsWith('/login')) return '/';
  return to.includes('#') ? to : to + location.hash;       // the server cannot see what is behind the #; the browser brings it along
}
const HERE = { stay: true };        // "not logged in" is what this page is for

const show = ref(''), who = shallowRef(null), forced = ref(false), info = shallowRef({}), wrong = ref(''), busy = ref(false);
const form = reactive({ username: '', password: '' }), change = reactive({ current: '', wanted: '', again: '' });
const first = ref(null);
function turn(to) {
  show.value = to;
  wrong.value = '';
  nextTick(() => first.value?.focus());
}
function route(me) {
  who.value = me;
  if (me.role === 'guest') turn('pending');
  else if (me.must_change_password || (params.get('change') === '1' && me.source === 'local')) { forced.value = me.must_change_password; turn('change'); } else location.replace(next());
}

/** Somebody who waits for a role is let in when it is granted */
const waiting = setInterval(async () => {
  if (show.value !== 'pending' || document.hidden) return;
  try { const me = await get('/auth/me', { ...HERE, background: true }); if (me.role !== 'guest') route(me); } catch { /* next time */ }
}, 5000);
onBeforeUnmount(() => clearInterval(waiting));

async function work(what) {
  if (busy.value) return;
  busy.value = true;
  wrong.value = '';
  try { await what(); } catch (e) { wrong.value = e.message; } finally { busy.value = false; }
}
const signIn = () => work(async () => {
  try { route(await send('POST', '/auth/login', { username: form.username.trim(), password: form.password }, HERE)); form.password = ''; } catch (e) {
    nextTick(() => document.getElementById('login-password')?.select());
    throw e;
  }
});
const setPassword = () => work(async () => {
  if (change.wanted !== change.again) throw new Error(t('passwordsDiffer'));
  await send('POST', '/auth/password', { current_password: change.current, new_password: change.wanted });
  location.replace(next());
});
const goBack = () => (history.length > 1 ? history.back() : location.replace('/'));
async function logOut() {
  try { await send('POST', '/auth/logout', undefined, HERE); } catch { /* then there is no session */ }
  location.replace('/login');
}

(async () => {
  // Already logged in? Then this is the page to wait on, or to change the password
  try { route(await get('/auth/me', HERE)); return; } catch { /* no */ }
  turn('login');
  try { info.value = await get('/auth/info', HERE); } catch { /* the form works without it */ }
})();
</script>

<template>
  <main class="login-shell">
    <div class="login-brand"><span class="logo-icon"></span><span class="logo-text">mf-topomon</span></div>
    <form v-if="show === 'login'" id="login-form" class="login-card settings-section" @submit.prevent="signIn">
      <div class="section-header"><h2>{{ t('loginTitle') }}</h2></div>
      <div class="section-content">
        <div class="form-group">
          <label for="login-username">{{ t('username') }}</label>
          <div class="login-user-row"><input id="login-username" ref="first" v-model="form.username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required><span v-if="info.ldap_enabled && info.login_hint" id="login-suffix" class="login-suffix">@{{ info.login_hint.replace(/^@/, '') }}</span></div>
          <div v-if="info.ldap_enabled" id="login-hint" class="form-help">{{ t('loginLocalHint') }}</div>
        </div>
        <div class="form-group"><label for="login-password">{{ t('password') }}</label><input id="login-password" v-model="form.password" name="password" type="password" autocomplete="current-password" required></div>
        <div v-if="wrong || info.needs_setup" id="login-error" class="login-error" role="alert">{{ wrong || t('needsSetup') }}</div>
        <button id="login-submit" type="submit" class="btn-save login-submit" :disabled="busy">{{ t(busy ? 'signingIn' : 'signIn') }}</button>
      </div>
    </form>
    <section v-else-if="show === 'pending'" id="login-pending" class="login-card settings-section">
      <div class="section-header"><h2>{{ t('notGrantedTitle') }}</h2></div>
      <div class="section-content">
        <p class="login-text">{{ t('notGrantedText') }}</p>
        <p id="pending-who" class="login-who">{{ who.display_name || who.username }} ({{ who.username }})</p>
        <button id="pending-logout" type="button" class="btn-secondary" @click="logOut">{{ t('logout') }}</button>
      </div>
    </section>
    <form v-else-if="show === 'change'" id="change-form" class="login-card settings-section" @submit.prevent="setPassword">
      <div class="section-header"><h2>{{ t(forced ? 'mustChangeTitle' : 'changePassword') }}</h2></div>
      <div class="section-content">
        <p v-if="forced" id="change-why" class="login-text">{{ t('mustChangeText') }}</p>
        <input class="sr-only" type="text" name="username" autocomplete="username" :value="who.username" tabindex="-1" aria-hidden="true" readonly>
        <div class="form-group"><label for="change-current">{{ t('currentPassword') }}</label><input id="change-current" ref="first" v-model="change.current" type="password" autocomplete="current-password" required></div>
        <div class="form-group"><label for="change-new">{{ t('newPassword') }}</label><input id="change-new" v-model="change.wanted" type="password" autocomplete="new-password" required><div class="form-help">{{ t('passwordRules') }}</div></div>
        <div class="form-group"><label for="change-repeat">{{ t('repeatPassword') }}</label><input id="change-repeat" v-model="change.again" type="password" autocomplete="new-password" required></div>
        <div v-if="wrong" id="change-error" class="login-error" role="alert">{{ wrong }}</div>
        <div class="login-actions"><button v-if="!forced" id="change-cancel" type="button" class="btn-secondary" @click="goBack">{{ t('cancel') }}</button><button type="submit" class="btn-save" :disabled="busy">{{ t('changePassword') }}</button></div>
      </div>
    </form>
    <div class="login-lang"><button v-for="[code, name] in LANGUAGES" :key="code" type="button" :lang="code" :aria-pressed="lang === code" @click="setLang(code)">{{ name }}</button></div>
  </main>
</template>
