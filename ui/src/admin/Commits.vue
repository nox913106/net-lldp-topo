<script setup>
import { stamp } from './values.js';

defineProps({ items: Array });
</script>

<template>
  <div class="admin-table-wrap"><table class="admin-table commits"><tbody><tr v-for="c in items" :key="c.sha"><td class="mono nw">{{ c.sha }}</td><td class="mono nw">{{ stamp(c.date) }}</td><td>{{ c.subject }}</td></tr></tbody></table></div>
</template>
