import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

const root = dirname(fileURLToPath(import.meta.url));

/** The licences of the packages whose code is in the output, and only those. */
const licences = () => ({
  name: 'licences',
  generateBundle(_, bundle) {
    const used = new Set();
    for (const f of Object.values(bundle)) for (const id of Object.keys(f.modules || {})) {
      const m = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(id.replace(/\\/g, '/'));
      if (m) used.add(m[1]);
    }
    const text = [...used].sort().map(name => {
      const dir = join(root, 'node_modules', name), { version, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      return `==== ${name}@${version} (${license})\n${readFileSync(join(dir, 'LICENSE'), 'utf8')}`;
    });
    this.emitFile({ type: 'asset', fileName: 'THIRD-PARTY-LICENSES.txt', source: text.join('\n').replace(/\r\n/g, '\n') });
  },
});

/** A component is called after its file instead of _sfc_main, which would be numbered anew by every build. */
const names = () => ({
  name: 'names',
  enforce: 'post',
  transform: (code, id) => (id.endsWith('.vue') ? { code: code.replaceAll('_sfc_main', `${basename(id, '.vue')}Vue`), map: null } : null),
});

export default defineConfig({
  root,
  publicDir: false,
  plugins: [vue({ template: { transformAssetUrls: false } }), names(), licences()],
  define: { __VUE_OPTIONS_API__: 'false', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' },
  build: {
    outDir: '../static/app',
    emptyOutDir: true,
    target: 'es2020',
    modulePreload: false,
    reportCompressedSize: false,
    rolldownOptions: {
      // One entry for each page. Fixed names, because the pages in static/ name them; the server has the browser ask every time (app/main.py).
      input: Object.fromEntries(['map', 'alerts', 'devices', 'groups', 'settings', 'admin', 'login'].map(page => [page, join(root, `src/${page}/main.js`)])),
      output: { minifyInternalExports: false, entryFileNames: '[name].js', chunkFileNames: '[name].js', codeSplitting: { groups: [{ name: 'vue', test: /node_modules/ }, { name: 'shared', test: /src/, minShareCount: 2 }] } },
    },
  },
});
