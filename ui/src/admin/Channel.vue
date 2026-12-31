<script setup>
/* One place messages go to */
import { say, send, t } from '../base.js';
import { useWork } from '../parts/form.js';
import { EVENTS, packChannel } from './channels.js';

const props = defineProps({ channel: Object });
const emit = defineEmits(['remove']);
const c = props.channel;       // the page's own copy, which this is the form of
const EXAMPLE = 'https://…', TLS = [['starttls', 'STARTTLS'], ['ssl', 'SSL/TLS']];
const { busy, run } = useWork();
/** With what is in the form now, saved or not */
const test = () => run(async () => {
  const answer = await send('POST', '/admin/notifications/test', { channel: packChannel(c) });
  if (!answer.ok) throw new Error(answer.error);
  say(t('testSent'));
});
</script>

<template>
  <section class="channel-card" :aria-label="c.name">
    <header><span class="badge accent">{{ c.type }}</span>
      <span class="row-actions"><button type="button" class="btn-secondary" :disabled="busy" @click="test">{{ t(busy ? 'testing' : 'sendTest') }}</button><button type="button" class="btn-link danger" @click="emit('remove')">{{ t('removeChannel') }}</button></span>
    </header>
    <div class="form-grid">
      <label>{{ t('channelName') }}<input v-model.trim="c.name" name="name" class="field" type="text" maxlength="100" required></label>
      <label class="tick"><input v-model="c.enabled" name="enabled" type="checkbox"> {{ t('switchedOn') }}</label>
      <template v-if="c.type === 'email'">
        <label>{{ t('smtpHost') }}<input v-model.trim="c.smtp_host" name="smtp_host" class="field" type="text" spellcheck="false"></label>
        <label>{{ t('smtpPort') }}<input v-model.number="c.smtp_port" name="smtp_port" class="field" type="number" min="1" max="65535" required></label>
        <label>{{ t('smtpSecurity') }}<select v-model="c.smtp_security" name="smtp_security" class="field"><option v-for="[value, name] in TLS" :key="value" :value="value">{{ name }}</option><option value="none">{{ t('none') }}</option></select></label>
        <label>{{ t('smtpUser') }}<input v-model.trim="c.smtp_user" name="smtp_user" class="field" type="text" autocomplete="off" spellcheck="false"></label>
        <label>{{ t('smtpPassword') }}<input v-model="c.smtp_password" name="smtp_password" class="field" type="password" autocomplete="new-password"></label>
        <label>{{ t('mailFrom') }}<input v-model.trim="c.mail_from" name="mail_from" class="field" type="text" spellcheck="false"></label>
        <label class="wide">{{ t('mailTo') }}<input v-model="c.mail_to" name="mail_to" class="field" type="text" spellcheck="false"></label>
      </template>
      <template v-else>
        <label class="wide">{{ t('webhookUrl') }}<input v-model.trim="c.url" name="url" class="field" type="text" spellcheck="false" autocomplete="off" :placeholder="EXAMPLE"><span v-if="c.type === 'teams'" class="form-help">{{ t('teamsHint') }}</span></label>
        <label v-if="c.type === 'webhook'" class="wide">{{ t('webhookSecret') }}<input v-model="c.secret" name="secret" class="field" type="password" autocomplete="new-password"></label>
      </template>
      <fieldset class="wide channel-events"><legend>{{ t('events') }}</legend><label v-for="e in EVENTS" :key="e" class="tick"><input v-model="c['on_' + e]" :name="'on_' + e" type="checkbox"> {{ t('ev_' + e) }}</label></fieldset>
      <label>{{ t('minSeverity') }}<select v-model="c.min_severity" name="min_severity" class="field"><option value="info">{{ t('sevInfo') }}</option><option value="warning">{{ t('sevWarning') }}</option><option value="critical">{{ t('sevCritical') }}</option></select></label>
    </div>
  </section>
</template>
