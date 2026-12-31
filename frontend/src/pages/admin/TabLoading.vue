<script setup>
import { t } from '../../core/i18n.js'

defineProps({ error: { type: String, default: '' } })
</script>

<template>
  <div v-if="error" class="admin-banner fail">{{ error }}</div>
  <div v-else class="admin-empty">{{ t('loading') }}</div>
</template>
