<script setup>
/* ← 1 … 4 [5] 6 … 25 → */
import { computed } from 'vue';
import { t } from '../base.js';

const props = defineProps({ page: Number, pages: Number });
const emit = defineEmits(['go']);
const shown = computed(() => {
  const near = [...new Set([1, ...[-2, -1, 0, 1, 2].map(d => props.page + d), props.pages])].filter(n => n >= 1 && n <= props.pages).sort((a, b) => a - b);
  return near.flatMap((n, i) => (i && n - near[i - 1] > 1 ? [null, n] : [n]));
});
</script>

<template>
  <nav v-if="pages > 1" id="pagination" class="pagination" :aria-label="t('pages')">
    <button type="button" :disabled="page === 1" :aria-label="t('previousPage')" @click="emit('go', page - 1)">←</button>
    <template v-for="(n, i) in shown" :key="n ?? 'gap' + i">
      <span v-if="n === null" class="quiet">…</span>
      <button v-else type="button" :class="{ active: n === page }" :aria-current="n === page ? 'page' : null" @click="emit('go', n)">{{ n }}</button>
    </template>
    <button type="button" :disabled="page === pages" :aria-label="t('nextPage')" @click="emit('go', page + 1)">→</button>
  </nav>
</template>
