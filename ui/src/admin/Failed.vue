<script setup>
/* What was asked for did not come. What is on the page stays there: it is only not the newest. */
import { t } from '../base.js';

defineProps({ state: Object });
</script>

<template><p v-if="state.error" class="load-error" role="alert">{{ state.error.message }} <button type="button" class="control-btn" @click="state.refresh()">{{ t('refresh') }}</button></p></template>
