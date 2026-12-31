<script setup>
import { t } from '../../core/i18n.js'

defineProps({ runner: { type: Object, default: null } })
</script>

<template>
  <div v-if="!runner?.available" class="admin-banner warn">{{ t('runnerMissing') }}</div>
</template>
