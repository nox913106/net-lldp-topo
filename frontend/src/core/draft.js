import { computed, reactive, ref } from 'vue'

const copy = value => JSON.parse(JSON.stringify(value))

/**
 * A form over a value that can change on the server while it is being typed
 * into. `sync` takes the server's version, but only while nobody has touched
 * the form: a push must never wipe what an operator is writing.
 */
export function useDraft(initial) {
  const form = reactive(copy(initial))
  const base = ref(JSON.stringify(form))
  const dirty = computed(() => JSON.stringify(form) !== base.value)

  function set(value) {
    for (const key of Object.keys(form)) if (!(key in value)) delete form[key]
    Object.assign(form, copy(value))
    base.value = JSON.stringify(form)
  }

  function sync(value) {
    if (!dirty.value) set(value)
  }

  return { form, dirty, set, sync }
}
