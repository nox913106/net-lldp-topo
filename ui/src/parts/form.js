/* What forms have in common. */
import { onBeforeUnmount, reactive, ref } from 'vue';
import { say, t } from '../base.js';
import { useLive } from '../live.js';

/* What a form sends: the fields somebody changed, and no others. What the collector or a colleague wrote meanwhile stays as it is. */
export const changed = (before, now) => Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== before[k]));
/* A form that stays open while others work: what somebody changed here is kept, the rest follows the server. `before` is what the server had. */
export function follow(form, before, latest) {
  for (const [k, v] of Object.entries(latest)) {
    if (form[k] === before[k]) form[k] = v;
    before[k] = v;
  }
}

/** One thing at a time; when it goes wrong, the reason is said at the bottom of the page.
    run(work, done): true when it went well, and then `done` is said */
export function useWork() {
  const busy = ref(false);
  async function run(work, done) {
    if (busy.value) return false;
    busy.value = true;
    try {
      await work();
      if (done) say(done);
      return true;
    } catch (e) { say(e.message, 'error'); return false; } finally { busy.value = false; }
  }
  return { busy, run };
}

const drafts = new Set();
/** Something was changed in a form of this page and not saved */
export const unsaved = () => [...drafts].some(dirty => dirty());
export function useDraft(dirty) {
  drafts.add(dirty);
  onBeforeUnmount(() => drafts.delete(dirty));
}
addEventListener('beforeunload', e => { if (unsaved()) e.preventDefault(); });

/** A form of settings that are saved as a whole.
      empty    the fields, before the server has answered
      read     how => what the server has;  write  values => …
      open     that as the fields of the form (text, numbers, yes or no);  pack  the other way round
    → { form, loaded, busy, state, save } */
export function useSettings(topics, empty, read, write, { open = v => v, pack = v => v } = {}) {
  const form = reactive({ ...empty }), before = { ...empty }, loaded = ref(false), { busy, run } = useWork();
  const state = useLive(topics, async how => {
    follow(form, before, open(await read(how)));
    loaded.value = true;
  });
  useDraft(() => Object.keys(changed(before, form)).length > 0);
  async function save() {
    const now = { ...form };
    if (await run(() => write(pack(now)), t('saved'))) {
      Object.assign(before, now);        // so that the form takes what the server made of it
      state.refresh();
    }
  }
  return { form, loaded, busy, state, save };
}
