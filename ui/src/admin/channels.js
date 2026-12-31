/* A notification channel as the server has it, and as the form does: only text, numbers, yes and no - so that one can be compared with the other. */
export const EVENTS = ['alert_new', 'alert_resolved', 'health_failed', 'job_finished'];
export const NEW_CHANNEL = {
  enabled: true, events: ['alert_new', 'alert_resolved', 'health_failed'], min_severity: 'warning', url: '', secret: '',
  smtp_host: '', smtp_port: 587, smtp_security: 'starttls', smtp_user: '', smtp_password: '', mail_from: '', mail_to: [],
};
export const openChannel = ({ events, mail_to, ...rest }) => ({ ...rest, mail_to: mail_to.join(', '), ...Object.fromEntries(EVENTS.map(e => ['on_' + e, events.includes(e)])) });
export function packChannel(form) {
  const rest = Object.fromEntries(Object.entries(form).filter(([k]) => !k.startsWith('on_')));
  return { ...rest, mail_to: form.mail_to.split(/[,;\s]+/).filter(Boolean), events: EVENTS.filter(e => form['on_' + e]) };
}
