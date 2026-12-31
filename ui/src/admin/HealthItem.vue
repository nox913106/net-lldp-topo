<script setup>
import { t } from '../base.js';

defineProps({ item: Object });
const NAME = { ok: 'levelOk', info: 'levelInfo', warn: 'levelWarn', fail: 'levelFail' };
</script>

<template>
  <tr>
    <td class="nw"><span class="badge" :class="item.level">{{ t(NAME[item.level]) }}</span></td><td class="item-name">{{ item.name }}</td>
    <td>{{ item.detail }}<div v-if="item.hint" class="admin-hint"><code>{{ item.hint }}</code></div></td>
  </tr>
</template>
