<script setup>
import { stamp } from './admin.js'

defineProps({ commits: { type: Array, default: () => [] } })
</script>

<template>
  <table class="admin-table"><tbody>
    <tr v-for="c in commits" :key="c.sha"><td class="mono nw">{{ c.sha }}</td><td class="nw mono">{{ stamp(c.date) }}</td><td>{{ c.subject }}</td></tr>
  </tbody></table>
</template>
