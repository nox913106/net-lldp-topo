<script setup>
/* The header clock. It writes its digits itself, sixty times a second: nothing for Vue to follow. */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { lang } from '../base.js';
import { mount } from './clock.js';

const box = ref(null);
let stop = () => {};
onMounted(() => { stop = mount(box.value); });
watch(lang, () => { stop(); stop = mount(box.value); });
onBeforeUnmount(() => stop());
</script>

<template><span id="hud-clock" ref="box" class="hud-clock"></span></template>
