<script setup>
/* Above the map: each focused device and the way to what it depends on, spelt out - the device, then the interfaces joining it to the next one. */
import { t } from '../base.js';

defineProps({ info: Object, auto: Boolean });    // focusInfo() of graph.js; auto: focused because it is offline
const emit = defineEmits(['clear', 'device']);
const NAMED = ['wlc', 'nvr', 'core'];
</script>

<template>
  <div v-if="info" id="focus-bar" class="focus-bar" :class="{ auto }" aria-live="polite">
    <div class="focus-bar-head">
      <strong>{{ t(auto ? 'focusAutoLabel' : 'focusLabel') }}</strong>
      <span v-if="info.impactCount" class="focus-impact-count">{{ t('focusImpact', { n: info.impactCount }) }}</span>
      <button id="focus-clear" type="button" class="control-btn" @click="emit('clear')">✕ {{ t('focusClear') }}</button>
    </div>
    <div v-for="p in info.paths" :key="p.id" class="focus-path">
      <template v-for="(hop, i) in p.chain" :key="hop.id">
        <span class="focus-hop" :class="{ offline: hop.status === 'offline' }" @click="emit('device', hop.id)">{{ hop.hostname }}</span>
        <template v-if="i < p.chain.length - 1">
          <span v-if="p.hops[i] && (p.hops[i].near || p.hops[i].far)" class="focus-port">{{ p.hops[i].near || '?' }} ⇄ {{ p.hops[i].far || '?' }}{{ p.hops[i].more ? ` +${p.hops[i].more}` : '' }}</span>
          <span v-else class="focus-arrow">→</span>
        </template>
      </template>
      <span v-if="!p.found" class="focus-arrow">{{ ' ' + t('focusNoTarget', { t: NAMED.includes(p.target) ? t(p.target) : p.target }) }}</span>
    </div>
  </div>
</template>
