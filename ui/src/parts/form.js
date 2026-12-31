/* What a form sends: the fields somebody changed, and no others. What the collector or a colleague wrote meanwhile stays as it is. */
export const changed = (before, now) => Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== before[k]));
/* A form that stays open while others work: what somebody changed here is kept, the rest follows the server. `before` is what the server had. */
export function follow(form, before, latest) {
  for (const [k, v] of Object.entries(latest)) {
    if (form[k] === before[k]) form[k] = v;
    before[k] = v;
  }
}
