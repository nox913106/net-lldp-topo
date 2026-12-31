<script setup>
// The focused path, spelt out above the map: readable at any zoom
import { t } from '../core/i18n.js'

defineProps({ info: { type: Object, required: true }, auto: Boolean })
defineEmits(['clear', 'pick'])

const targetName = type => (['wlc', 'nvr', 'core'].includes(type) ? t(type) : type)
</script>

<template>
  <div id="focus-bar" class="focus-bar" :class="{ auto }" aria-live="polite">
    <div class="focus-bar-head">
      <strong>{{ t(auto ? 'focusAutoLabel' : 'focusLabel') }}</strong>
      <span v-if="info.impactCount" class="focus-impact-count">{{ t('focusImpact', { n: info.impactCount }) }}</span>
      <button id="focus-clear" type="button" class="control-btn" @click="$emit('clear')">✕ {{ t('focusClear') }}</button>
    </div>
    <!-- device, then the interfaces joining it to the next one:
         ap-31  Gi0/1 ⇄ Gi0/45  access-sw-01 ... -->
    <div v-for="path in info.paths" :key="path.id" class="focus-path">
      <template v-for="(hop, i) in path.chain" :key="hop.id">
        <span class="focus-hop" :class="{ offline: hop.status === 'offline' }" :data-id="hop.id"
          @click="$emit('pick', hop.id)">{{ hop.hostname }}</span>
        <template v-if="i < path.chain.length - 1">
          <span v-if="path.hops[i] && (path.hops[i].near || path.hops[i].far)" class="focus-port">{{
            path.hops[i].near || '?' }} ⇄ {{ path.hops[i].far || '?' }}{{ path.hops[i].more ? ` +${path.hops[i].more}` : '' }}</span>
          <span v-else class="focus-arrow">→</span>
        </template>
      </template>
      <span v-if="!path.found" class="focus-arrow">{{ t('focusNoTarget', { t: targetName(path.target) }) }}</span>
    </div>
  </div>
</template>
