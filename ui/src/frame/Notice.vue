<script setup>
/* A word at the bottom: something was saved or refused (say() in base.js), or the server has a newer version of the page. */
import { onBeforeUnmount, ref, watch } from 'vue';
import { notice, t } from '../base.js';
import { outdated } from '../live.js';

const shown = ref(false);
let timer;
watch(() => notice.turn, () => {
  shown.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => { shown.value = false; }, notice.kind === 'error' ? 9000 : 4000);
});
onBeforeUnmount(() => clearTimeout(timer));
const reload = () => location.reload();
</script>

<template>
  <div class="notices" aria-live="polite">
    <div v-if="shown" class="notice" :class="notice.kind">{{ notice.text }}<button type="button" :aria-label="t('close')" @click="shown = false">×</button></div>
    <div v-if="outdated" class="notice update">{{ t('newVersionReady') }}<button type="button" class="control-btn" @click="reload">{{ t('reloadPage') }}</button></div>
  </div>
</template>
