<script setup>
/* Login with the accounts of the directory. Only ever read from: a password is checked there, nothing is written. */
import { reactive, shallowRef } from 'vue';
import { get, send, t } from '../base.js';
import { useSettings, useWork } from '../parts/form.js';
import Panel from '../parts/Panel.vue';
import Failed from './Failed.vue';
import { ROLES } from './values.js';

const EXAMPLE = { urls: 'ldaps://dc01.corp.local:636', domain: 'corp.local', base: 'DC=corp,DC=local', groups: 'CN=NetOps,OU=Groups,DC=corp,DC=local', ca: '-----BEGIN CERTIFICATE-----' };
const lines = text => text.split('\n').map(x => x.trim()).filter(Boolean);
const pack = v => ({ ...v, urls: lines(v.urls), groups: lines(v.groups) });
const { form, loaded, busy, state, save } = useSettings(['system'],
  { enabled: false, urls: '', domain: '', base_dn: '', groups: '', default_role: 'guest', timeout: 5, login_hint: '', ca_pem: '' },
  async how => (await get('/admin/settings/ldap', how)).value, values => send('PUT', '/admin/settings/ldap', values),
  { open: v => ({ ...v, urls: v.urls.join('\n'), groups: v.groups.join('\n') }), pack });

const who = reactive({ username: '', password: '' }), steps = shallowRef(null), test = useWork();
const tryIt = () => test.run(async () => {
  steps.value = null;
  steps.value = (await send('POST', '/admin/ldap/test', { settings: pack({ ...form }), ...who })).steps;
});
const LOOK = { true: ['ok', 'testPassed'], false: ['fail', 'resultFailed'], null: ['info', 'testNote'] };
</script>

<template>
  <Failed :state="state" />
  <Panel id="directory" :title="t('tabLdap')">
    <p class="admin-hint">{{ t('ldapExplain') }}</p>
    <form @submit.prevent="save">
      <fieldset :disabled="!loaded">
        <div class="form-grid">
          <label class="tick wide"><input v-model="form.enabled" name="enabled" type="checkbox"> {{ t('ldapEnabled') }}</label>
          <label class="wide">{{ t('ldapUrls') }}<textarea v-model="form.urls" name="urls" class="field mono" rows="2" spellcheck="false" :placeholder="EXAMPLE.urls"></textarea></label>
          <label>{{ t('ldapDomain') }}<input v-model.trim="form.domain" name="domain" class="field" type="text" spellcheck="false" :placeholder="EXAMPLE.domain"></label>
          <label>{{ t('ldapBaseDn') }}<input v-model.trim="form.base_dn" name="base_dn" class="field" type="text" spellcheck="false" :placeholder="EXAMPLE.base"></label>
          <label class="wide">{{ t('ldapGroups') }}<textarea v-model="form.groups" name="groups" class="field mono" rows="3" spellcheck="false" :placeholder="EXAMPLE.groups"></textarea></label>
          <label>{{ t('ldapDefaultRole') }}<select v-model="form.default_role" name="default_role" class="field"><option v-for="[role, name] in [ROLES[3], ROLES[2], ROLES[1]]" :key="role" :value="role">{{ t(name) }}</option></select></label>
          <label>{{ t('ldapTimeout') }}<input v-model.number="form.timeout" name="timeout" class="field" type="number" min="1" max="60" required></label>
          <label>{{ t('ldapHint') }}<input v-model.trim="form.login_hint" name="login_hint" class="field" type="text" :placeholder="EXAMPLE.domain"></label>
          <label class="wide">{{ t('ldapCa') }}<textarea v-model="form.ca_pem" name="ca_pem" class="field mono" rows="4" spellcheck="false" :placeholder="EXAMPLE.ca"></textarea></label>
        </div>
        <div class="btn-row"><button type="submit" class="btn-primary" :disabled="busy">{{ t('save') }}</button></div>
      </fieldset>
    </form>
    <hr>
    <form id="ldap-test" @submit.prevent="tryIt">
      <p class="admin-hint">{{ t('ldapTestHint') }}</p>
      <div class="form-grid">
        <label>{{ t('ldapTestUser') }}<input v-model.trim="who.username" name="test_user" class="field" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <label>{{ t('ldapTestPassword') }}<input v-model="who.password" name="test_password" class="field" type="password" autocomplete="new-password"></label>
      </div>
      <div class="btn-row"><button type="submit" class="btn-secondary" :disabled="test.busy.value || !loaded">{{ t(test.busy.value ? 'testing' : 'ldapTest') }}</button></div>
      <div v-if="steps" class="admin-table-wrap">
        <table id="ldap-result" class="admin-table"><tbody>
          <tr v-for="(s, n) in steps" :key="n"><td class="nw"><span class="badge" :class="LOOK[s.ok][0]">{{ t(LOOK[s.ok][1]) }}</span></td><td class="nw">{{ s.step }}</td><td>{{ s.detail }}</td></tr>
        </tbody></table>
      </div>
    </form>
  </Panel>
</template>
