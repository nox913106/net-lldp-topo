/* A question in a window, and its answer:
     if (await sure(t('…'), { ok: t('delete'), danger: true })) …
     const said = await write(t('…'), { title, value, check: t('…') });      → null, or { text, checked }
   Dialogs.vue, which every page has, shows them. */
import { shallowReactive } from 'vue';

export const questions = shallowReactive([]);
let last = 0;
const put = what => new Promise(answer => {
  const q = { ...what, id: ++last, answer(value) { questions.splice(questions.indexOf(q), 1); answer(value); } };
  questions.push(q);
});
export const sure = (text, more = {}) => put({ ...more, text, none: false });
export const write = (text, more = {}) => put({ ...more, text, none: null, field: true });
