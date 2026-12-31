<script setup>
import { reactive, ref, shallowRef } from 'vue'
import { API_BASE, apiJson, apiRequest, quiet } from '../../core/api.js'
import { useDraft } from '../../core/draft.js'
import { t } from '../../core/i18n.js'
import { ROLE_KEY } from '../../core/session.js'
import AdminCheck from './AdminCheck.vue'
import AdminField from './AdminField.vue'
import AdminSection from './AdminSection.vue'
import TabLoading from './TabLoading.vue'
import { useAction, useTab } from './admin.js'

const loaded = ref(false)
const { form, set, sync } = useDraft({
  enabled: false, urls: '', domain: '', base_dn: '', groups: '', default_role: 'guest', timeout: null, login_hint: '', ca_pem: '',
})
const { busy, run } = useAction()

const toForm = c => ({ ...c, urls: (c.urls || []).join('\n'), groups: (c.groups || []).join('\n'), ca_pem: c.ca_pem || '' })
const values = () => ({ ...form, urls: form.urls.split('\n'), groups: form.groups.split('\n') })

const { error } = useTab(['settings'], async ctx => {
  const data = await apiRequest(`${API_BASE}/admin/settings/ldap`, quiet(ctx))
  if (!ctx.current()) return
  sync(toForm(data.value))
  loaded.value = true
})

const account = reactive({ username: '', password: '' })
const steps = shallowRef(null)
const stepResult = ok => (ok === true ? ['ok', 'testPassed'] : ok === false ? ['fail', 'testFailed'] : ['info', 'testNote'])
const test = () => run(async () => {
  const result = await apiRequest(`${API_BASE}/admin/ldap/test`, apiJson('POST', { settings: values(), ...account }))
  steps.value = result.steps
})

const save = () => run(async () => {
  await apiRequest(`${API_BASE}/admin/settings/ldap`, apiJson('PUT', values()))
  set(form)
}, t('saved'))
</script>

<template>
  <TabLoading v-if="!loaded" :error="error" />
  <AdminSection v-else :title="t('tabLdap')">
    <p class="admin-hint spaced-below">{{ t('ldapExplain') }}</p>
    <form id="ldap-form" class="admin-form" @submit.prevent="save">
      <div class="wide"><AdminCheck v-model="form.enabled" :label="t('ldapEnabled')" /></div>
      <AdminField wide :label="t('ldapUrls')"><textarea v-model="form.urls" name="urls" rows="2" spellcheck="false" placeholder="ldaps://dc01.corp.local:636"></textarea></AdminField>
      <AdminField :label="t('ldapDomain')"><input v-model="form.domain" name="domain" type="text" placeholder="corp.local" spellcheck="false"></AdminField>
      <AdminField :label="t('ldapBaseDn')"><input v-model="form.base_dn" name="base_dn" type="text" placeholder="DC=corp,DC=local" spellcheck="false"></AdminField>
      <AdminField wide :label="t('ldapGroups')"><textarea v-model="form.groups" name="groups" rows="3" spellcheck="false" placeholder="CN=NetOps,OU=Groups,DC=corp,DC=local"></textarea></AdminField>
      <AdminField :label="t('ldapDefaultRole')"><select v-model="form.default_role" name="default_role">
        <option v-for="r in ['guest', 'viewer', 'operator']" :key="r" :value="r">{{ t(ROLE_KEY[r]) }}</option>
      </select></AdminField>
      <AdminField :label="t('ldapTimeout')"><input v-model.number="form.timeout" name="timeout" type="number" min="1" max="60" required></AdminField>
      <AdminField :label="t('ldapHint')"><input v-model="form.login_hint" name="login_hint" type="text" placeholder="corp.local"></AdminField>
      <AdminField wide :label="t('ldapCa')"><textarea v-model="form.ca_pem" name="ca_pem" rows="4" spellcheck="false" placeholder="-----BEGIN CERTIFICATE-----"></textarea></AdminField>
      <div class="wide admin-rule"><p class="admin-hint">{{ t('ldapTestHint') }}</p></div>
      <AdminField :label="t('ldapTestUser')"><input id="ldap-test-user" v-model="account.username" type="text" autocomplete="off" spellcheck="false"></AdminField>
      <AdminField :label="t('ldapTestPassword')"><input id="ldap-test-password" v-model="account.password" type="password" autocomplete="new-password"></AdminField>
      <div id="ldap-result" class="wide">
        <table v-if="steps" class="admin-table"><tbody>
          <tr v-for="(s, i) in steps" :key="i">
            <td class="nw"><span class="badge" :class="stepResult(s.ok)[0]">{{ t(stepResult(s.ok)[1]) }}</span></td>
            <td class="nw">{{ s.step }}</td><td>{{ s.detail }}</td>
          </tr>
        </tbody></table>
      </div>
      <div class="admin-form-actions wide">
        <button id="ldap-test" type="button" class="btn-secondary" :disabled="busy" @click="test">{{ t('ldapTest') }}</button>
        <button type="submit" class="btn-save" :disabled="busy">{{ t('save') }}</button>
      </div>
    </form>
  </AdminSection>
</template>
