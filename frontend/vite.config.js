import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// What goes into the bundle is redistributed with this program, so its
// licences are too. Collected from the packages actually bundled.
function thirdPartyLicences() {
  return {
    name: 'third-party-licences',
    generateBundle(options, bundle) {
      const packages = new Map()
      for (const chunk of Object.values(bundle)) {
        for (const id of Object.keys(chunk.modules || {})) {
          const at = id.lastIndexOf('/node_modules/')
          if (at < 0) continue
          const parts = id.slice(at + 14).split('/')
          const name = parts[0].startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
          packages.set(name, path.join(id.slice(0, at + 14).replace(/^\0/, ''), name))
        }
      }
      const text = [...packages].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, dir]) => {
        const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
        const file = fs.readdirSync(dir).find(f => /^licen[cs]e/i.test(f))
        if (!file) this.error(`${name} ships no licence file`)
        return `${name} ${pkg.version} (${pkg.license})\n\n${fs.readFileSync(path.join(dir, file), 'utf8').trim()}\n`
      }).join(`\n${'-'.repeat(72)}\n\n`)
      this.emitFile({ type: 'asset', fileName: 'THIRD-PARTY-LICENSES.txt', source: text })
    },
  }
}

export default defineConfig({
  root: import.meta.dirname,
  base: '/static/app/',
  publicDir: false,
  plugins: [vue(), thirdPartyLicences()],
  define: {
    __VUE_OPTIONS_API__: 'false',
    __VUE_PROD_DEVTOOLS__: 'false',
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
  },
  build: {
    // Committed: the servers this runs on have no Node, and an upgrade is a
    // `git pull` (scripts/mf-topomon.sh). CI rebuilds it and compares.
    outDir: '../static/app',
    emptyOutDir: true,
    // One script and one stylesheet. A page left open across an upgrade has
    // everything it needs already, instead of asking for a chunk that the
    // new version no longer has.
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 700,
  },
  server: {
    fs: { allow: ['..'] },
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/login': 'http://127.0.0.1:8000',
      '/static/js': 'http://127.0.0.1:8000',
      '/static/css': 'http://127.0.0.1:8000',
      '/static/vendor': 'http://127.0.0.1:8000',
      '/static/login.html': 'http://127.0.0.1:8000',
    },
  },
})
