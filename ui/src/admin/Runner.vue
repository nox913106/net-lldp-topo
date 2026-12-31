<script setup>
/* Said when nothing here can be asked of root (Docker, a development checkout) */
import { t } from '../base.js';

defineProps({ runner: Object });
</script>

<template><p v-if="runner && !runner.available" class="admin-banner warn">{{ t('runnerMissing') }}</p></template>
