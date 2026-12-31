<script setup>
/* The top of every page. What a page adds of its own (the map's counts and clock) goes in the slot. */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { may, me, send, t } from '../base.js';
import { link } from '../live.js';

defineProps({ page: String });
const PAGES = [['topology', '/'], ['devices', '/devices'], ['alerts', '/alerts'], ['groups', '/groups'], ['settings', '/settings']];
const pages = computed(() => (may('admin') ? [...PAGES, ['backOffice', '/admin']] : PAGES));
const ROLE = { admin: 'roleAdmin', operator: 'roleOperator', viewer: 'roleViewer', guest: 'roleGuest' };

const open = ref(''), bar = ref(null);       // which menu: account | pages
const toggle = which => { open.value = open.value === which ? '' : which; };
const outside = e => { if (open.value && !e.target.closest?.('.user-menu, .nav-toggle, .nav')) open.value = ''; };
const key = e => { if (e.key === 'Escape') open.value = ''; };
onMounted(() => { document.addEventListener('click', outside); document.addEventListener('keydown', key); });
onBeforeUnmount(() => { document.removeEventListener('click', outside); document.removeEventListener('keydown', key); });

async function logout() {
  try { await send('POST', '/auth/logout'); } finally { location.href = '/login'; }
}
</script>

<template>
  <header ref="bar" class="header">
    <button type="button" class="nav-toggle" :aria-expanded="open === 'pages'" :aria-label="t('menu')" @click="toggle('pages')"><i></i><i></i><i></i></button>
    <div class="logo"><span class="logo-icon">🌐</span><span class="logo-text">mf-topomon</span></div>
    <nav class="nav" :class="{ open: open === 'pages' }">
      <a v-for="[name, href] in pages" :key="name" :href="href" class="nav-item" :class="{ active: name === page }" :aria-current="name === page ? 'page' : null">{{ t(name) }}</a>
    </nav>
    <div class="header-actions" :class="{ lone: !$slots.default }">
      <slot />
      <span class="live-dot" :data-state="link" role="status" :title="t(link + 'Title')"><i></i><span>{{ t(link) }}</span></span>
    </div>
    <div v-if="me" class="user-menu">
      <button type="button" class="user-menu-button" aria-haspopup="true" :aria-expanded="open === 'account'" @click="toggle('account')">
        <span class="user-menu-name">{{ me.display_name || me.username }}</span>
        <span class="user-menu-role">{{ t(ROLE[me.role] || me.role) }}</span>
      </button>
      <div v-show="open === 'account'" class="user-menu-list">
        <div class="user-menu-who">{{ me.username }} · {{ t(me.source === 'ldap' ? 'sourceLdap' : 'sourceLocal') }}</div>
        <a v-if="me.source === 'local'" href="/login?change=1">{{ t('changePassword') }}</a>
        <a v-if="me.role === 'admin'" href="/admin">{{ t('backOffice') }}</a>
        <button type="button" class="user-menu-logout" @click="logout">{{ t('logout') }}</button>
      </div>
    </div>
  </header>
</template>
