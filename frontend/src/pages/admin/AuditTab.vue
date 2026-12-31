<script setup>
import { computed, reactive, ref, shallowRef } from 'vue'
import { API_BASE, apiJson, apiRequest, quiet } from '../../core/api.js'
import { useDraft } from '../../core/draft.js'
import { t } from '../../core/i18n.js'
import { useLive } from '../../core/live.js'
import AdminField from './AdminField.vue'
import AdminSection from './AdminSection.vue'
import { isoDay, stamp, useAction } from './admin.js'

const PAGE = 200
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return isoDay(d) }

const form = reactive({ date_from: daysAgo(6), date_to: daysAgo(0), action: '', username: '', q: '' })
// What was asked for: typing in the form does not change the list, Search does
const asked = ref({ ...form })
const params = computed(() => new URLSearchParams({ ...asked.value, tz_offset: String(-new Date().getTimezoneOffset()) }))

const data = shallowRef(null)
const items = shallowRef([])
const error = ref('')
const { busy, run } = useAction()
const { form: retention, set, sync } = useDraft({ retention_days: null })

const refresh = useLive(['audit', 'settings'], async ctx => {
  // Somebody is reading further back: new rows on top would move the list
  // under their eyes
  if (ctx.background && items.value.length > PAGE) return
  try {
    const page = await apiRequest(`${API_BASE}/admin/audit?${params.value}&limit=${PAGE}&offset=0`, quiet(ctx))
    if (!ctx.current()) return
    data.value = page
    items.value = page.items
    error.value = ''
    sync({ retention_days: page.retention_days })
  } catch (err) {
    if (ctx.current() && !ctx.background) error.value = err.message
  }
})

function search(range = null) {
  if (range !== null) Object.assign(form, { date_from: daysAgo(range), date_to: daysAgo(0) })
  asked.value = { ...form }
  items.value = []
  refresh()
}

const more = () => run(async () => {
  const want = asked.value
  const next = await apiRequest(`${API_BASE}/admin/audit?${params.value}&limit=${PAGE}&offset=${items.value.length}`)
  if (want !== asked.value) return
  // Rows written since the first page push the older ones down: the page
  // after it starts with some that are already here
  const seen = new Set(items.value.map(r => r.id))
  items.value = [...items.value, ...next.items.filter(r => !seen.has(r.id))]
  data.value = { ...data.value, total: next.total }
})

const saveRetention = () => run(async () => {
  await apiRequest(`${API_BASE}/admin/settings/audit`, apiJson('PUT', retention))
  set(retention)
}, t('saved'))
</script>

<template>
  <div v-if="error" class="admin-banner fail">{{ error }}</div>
  <div v-if="!data" class="admin-empty">{{ t('loading') }}</div>
  <template v-else>
    <AdminSection :title="t('tabAudit')">
      <p class="admin-hint spaced-below">{{ t('auditExplain') }}</p>
      <form id="audit-form" class="admin-form" @submit.prevent="search()">
        <AdminField :label="t('dateFrom')"><input v-model="form.date_from" type="date" name="date_from"></AdminField>
        <AdminField :label="t('dateTo')"><input v-model="form.date_to" type="date" name="date_to"></AdminField>
        <AdminField :label="t('action')"><select v-model="form.action" name="action">
          <option value="">{{ t('all') }}</option><option v-for="a in data.actions" :key="a" :value="a">{{ a }}</option>
        </select></AdminField>
        <AdminField :label="t('user')"><select v-model="form.username" name="username">
          <option value="">{{ t('all') }}</option><option v-for="u in data.usernames" :key="u" :value="u">{{ u }}</option>
        </select></AdminField>
        <AdminField :label="t('keyword')"><input v-model="form.q" type="text" name="q"></AdminField>
        <div class="admin-form-actions wide spread">
          <span class="admin-actions">
            <button type="button" class="btn-link" @click="search(0)">{{ t('today') }}</button>
            <button type="button" class="btn-link" @click="search(6)">{{ t('last7') }}</button>
            <button type="button" class="btn-link" @click="search(29)">{{ t('last30') }}</button>
          </span>
          <span class="admin-actions">
            <a id="audit-csv" class="btn-secondary" :href="`${API_BASE}/admin/audit/export?${params}`">{{ t('exportCsv') }}</a>
            <button type="submit" class="btn-save">{{ t('search') }}</button>
          </span>
        </div>
      </form>
      <p class="admin-hint spaced">{{ t('auditTotal', { n: data.total }) }}</p>
      <div class="admin-table-wrap">
        <table id="audit-table" class="admin-table">
          <thead><tr><th>{{ t('time') }}</th><th>{{ t('user') }}</th><th>{{ t('action') }}</th><th>{{ t('target') }}</th><th>HTTP</th><th>{{ t('address') }}</th><th>{{ t('detail') }}</th></tr></thead>
          <tbody>
            <tr v-for="r in items" :key="r.id">
              <td class="nw mono">{{ stamp(r.at) }}</td><td class="mono">{{ r.username }}</td>
              <td class="nw"><code>{{ r.action }}</code></td><td>{{ r.target }}</td>
              <td class="num">{{ r.status }}</td><td class="mono">{{ r.ip }}</td>
              <td class="audit-detail">{{ r.detail ? JSON.stringify(r.detail) : '' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="data.total > items.length" class="admin-form-actions">
        <button id="audit-more" type="button" class="btn-secondary" :disabled="busy" @click="more">{{ t('moreRows') }}</button>
      </div>
    </AdminSection>
    <AdminSection :title="t('auditRetention')">
      <form id="retention-form" class="admin-form" @submit.prevent="saveRetention">
        <AdminField :label="t('auditRetention')"><input v-model.number="retention.retention_days" type="number" min="30" max="3650" required></AdminField>
        <p class="admin-hint wide">{{ t('auditRetentionHint', { date: data.earliest ? stamp(data.earliest) : t('none') }) }}</p>
        <div class="admin-form-actions wide"><button type="submit" class="btn-save" :disabled="busy">{{ t('save') }}</button></div>
      </form>
    </AdminSection>
  </template>
</template>
