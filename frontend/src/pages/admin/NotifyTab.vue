<script setup>
import { shallowRef } from 'vue'
import { API_BASE, apiJson, apiRequest, quiet } from '../../core/api.js'
import { useDraft } from '../../core/draft.js'
import { t } from '../../core/i18n.js'
import { useLive } from '../../core/live.js'
import AdminCheck from './AdminCheck.vue'
import AdminField from './AdminField.vue'
import AdminSection from './AdminSection.vue'
import TabLoading from './TabLoading.vue'
import { stamp, useAction, useTab } from './admin.js'

const EVENTS = ['alert_new', 'alert_resolved', 'health_failed', 'job_finished']
const TYPES = [['teams', 'Teams', 'addTeams'], ['webhook', 'Webhook', 'addWebhook'], ['email', 'Email', 'addEmail']]
const SEVERITIES = [['info', 'sevInfo'], ['warning', 'sevWarning'], ['critical', 'sevCritical']]
const DELIVERY = { sent: 'ok', pending: 'warn', failed: 'fail' }

const data = shallowRef(null)
const { form, set, sync } = useDraft({
  enabled: false, public_url: '', digest_threshold: null, root_cause_only: false, channels: [], templates: {},
})
const { busy, run } = useAction()

// The recipients are one line of text in the form and a list on the server
const toForm = ({ value, defaults }) => ({
  ...value,
  channels: value.channels.map(ch => ({ ...ch, events: ch.events || [], mail_to: (ch.mail_to || []).join(', ') })),
  templates: Object.fromEntries(EVENTS.map(ev => [ev, { ...(value.templates[ev] || defaults[ev]) }])),
})
const channelBody = ch => ({ ...ch, mail_to: ch.mail_to.split(/[,;\s]+/).filter(Boolean) })

const { error } = useTab(['settings'], async ctx => {
  const answer = await apiRequest(`${API_BASE}/admin/notifications`, quiet(ctx))
  if (!ctx.current()) return
  sync(toForm(answer))
  data.value = answer
})

const deliveries = shallowRef({ pending_events: 0, items: [] })
const refreshDeliveries = useLive(['notifications'], async ctx => {
  const answer = await apiRequest(`${API_BASE}/admin/notifications/deliveries?limit=50`, quiet(ctx))
  if (ctx.current()) deliveries.value = answer
}, { every: 30, everyLive: 30 }) // events waiting for their turn are not announced

function addChannel(type, name) {
  form.channels.push({
    id: Math.random().toString(36).slice(2, 10), type, name, enabled: true,
    events: ['alert_new', 'alert_resolved', 'health_failed'], min_severity: 'warning',
    url: '', secret: '', smtp_host: '', smtp_port: 587, smtp_security: 'starttls', smtp_user: '',
    smtp_password: '', mail_from: '', mail_to: '',
  })
}

const save = () => run(async () => {
  await apiRequest(`${API_BASE}/admin/notifications`, apiJson('PUT', { ...form, channels: form.channels.map(channelBody) }))
  // From here on the form follows the server again, which answers with the
  // passwords masked
  set(form)
}, t('saved'))

const sendTest = channel => run(async () => {
  const result = await apiRequest(`${API_BASE}/admin/notifications/test`, apiJson('POST', { channel: channelBody(channel) }))
  if (!result.ok) throw new Error(result.error)
}, t('testSent'))

async function retry(delivery) {
  await run(() => apiRequest(`${API_BASE}/admin/notifications/deliveries/${delivery.id}/retry`, { method: 'POST' }), t('saved'))
  refreshDeliveries()
}
</script>

<template>
  <TabLoading v-if="!data" :error="error" />
  <template v-else>
    <form id="notify-form" @submit.prevent="save">
      <AdminSection :title="t('tabNotify')">
        <div class="admin-form">
          <div class="wide"><AdminCheck v-model="form.enabled" :label="t('notifyEnabled')" /></div>
          <AdminField wide :label="t('publicUrl')"><input v-model="form.public_url" type="text" name="public_url" placeholder="https://topomon.corp.local" spellcheck="false"></AdminField>
          <AdminField :label="t('digestThreshold')"><input v-model.number="form.digest_threshold" type="number" name="digest_threshold" min="1" max="100" required></AdminField>
          <div class="wide"><AdminCheck v-model="form.root_cause_only" :label="t('rootCauseOnly')" /></div>
        </div>
      </AdminSection>

      <AdminSection :title="t('channels')">
        <template #actions>
          <button v-for="[type, name, label] in TYPES" :key="type" type="button" class="btn-secondary" :data-add="type" @click="addChannel(type, name)">{{ t(label) }}</button>
        </template>
        <div v-if="!form.channels.length" class="admin-empty">{{ t('none') }}</div>
        <div v-for="(ch, i) in form.channels" :key="ch.id" class="channel-card">
          <header>
            <span class="badge accent">{{ ch.type }}</span>
            <span class="admin-actions">
              <button type="button" class="btn-secondary" data-act="test" :disabled="busy" @click="sendTest(ch)">{{ t('sendTest') }}</button>
              <button type="button" class="btn-link danger" data-act="remove" @click="form.channels.splice(i, 1)">{{ t('removeChannel') }}</button>
            </span>
          </header>
          <div class="admin-form">
            <AdminField :label="t('channelName')"><input v-model="ch.name" type="text" data-field="name"></AdminField>
            <AdminCheck v-model="ch.enabled" :label="t('enabled')" />
            <template v-if="ch.type === 'email'">
              <AdminField :label="t('smtpHost')"><input v-model="ch.smtp_host" type="text" spellcheck="false"></AdminField>
              <AdminField :label="t('smtpPort')"><input v-model.number="ch.smtp_port" type="number" min="1" max="65535" required></AdminField>
              <AdminField :label="t('smtpSecurity')"><select v-model="ch.smtp_security">
                <option value="starttls">STARTTLS</option><option value="ssl">SSL/TLS</option><option value="none">None</option>
              </select></AdminField>
              <AdminField :label="t('smtpUser')"><input v-model="ch.smtp_user" type="text" autocomplete="off"></AdminField>
              <AdminField :label="t('smtpPassword')"><input v-model="ch.smtp_password" type="password" autocomplete="new-password"></AdminField>
              <AdminField :label="t('mailFrom')"><input v-model="ch.mail_from" type="text"></AdminField>
              <AdminField wide :label="t('mailTo')"><input v-model="ch.mail_to" type="text"></AdminField>
            </template>
            <template v-else>
              <AdminField wide :label="t('webhookUrl')"><input v-model="ch.url" type="text" data-field="url" spellcheck="false" placeholder="https://…"></AdminField>
              <p v-if="ch.type === 'teams'" class="admin-hint wide">{{ t('teamsHint') }}</p>
              <AdminField v-else wide :label="t('webhookSecret')"><input v-model="ch.secret" type="password" autocomplete="new-password"></AdminField>
            </template>
            <div class="admin-field wide"><span>{{ t('events') }}</span>
              <div class="channel-events">
                <label v-for="ev in EVENTS" :key="ev" class="admin-check"><input v-model="ch.events" type="checkbox" :value="ev"> {{ t(`ev_${ev}`) }}</label>
              </div>
            </div>
            <AdminField :label="t('minSeverity')"><select v-model="ch.min_severity">
              <option v-for="[value, label] in SEVERITIES" :key="value" :value="value">{{ t(label) }}</option>
            </select></AdminField>
          </div>
        </div>
      </AdminSection>

      <AdminSection :title="t('templates')">
        <div v-for="ev in EVENTS" :key="ev" class="tpl-block">
          <div class="tpl-head"><strong>{{ t(`ev_${ev}`) }}</strong>
            <button type="button" class="btn-link" @click="form.templates[ev] = { ...data.defaults[ev] }">{{ t('resetTemplate') }}</button></div>
          <div class="admin-form">
            <AdminField wide :label="t('templateTitle')"><input v-model="form.templates[ev].title" type="text"></AdminField>
            <AdminField wide :label="t('templateBody')"><textarea v-model="form.templates[ev].body" rows="3"></textarea></AdminField>
          </div>
        </div>
        <p class="admin-hint spaced">{{ t('placeholders') }}：<template v-for="p in data.placeholders" :key="p"><code>{{ "{" + p + "}" }}</code>&nbsp;</template></p>
        <div class="admin-form-actions"><button type="submit" class="btn-save" :disabled="busy">{{ t('save') }}</button></div>
      </AdminSection>
    </form>

    <AdminSection :title="t('deliveries')">
      <p v-if="deliveries.pending_events" class="admin-hint">{{ t('pendingEvents', { n: deliveries.pending_events }) }}</p>
      <div v-if="!deliveries.items.length" class="admin-empty">{{ t('none') }}</div>
      <div v-else class="admin-table-wrap">
        <table id="deliveries-table" class="admin-table">
          <thead><tr><th>{{ t('time') }}</th><th>{{ t('channel') }}</th><th>{{ t('title') }}</th><th>{{ t('status') }}</th><th>{{ t('attempts') }}</th><th></th></tr></thead>
          <tbody>
            <tr v-for="d in deliveries.items" :key="d.id">
              <td class="nw mono">{{ stamp(d.sent_at || d.created_at) }}</td><td>{{ d.channel }}</td>
              <td>{{ d.title }}<div v-if="d.error" class="admin-hint crit">{{ d.error }}</div></td>
              <td><span class="badge" :class="DELIVERY[d.status] || 'info'">{{ t(`st_${d.status}`) }}</span></td>
              <td class="num">{{ d.attempts }}</td>
              <td><button v-if="d.status !== 'sent'" type="button" class="btn-link" @click="retry(d)">{{ t('retry') }}</button></td>
            </tr>
          </tbody>
        </table>
      </div>
    </AdminSection>
  </template>
</template>
