import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';

// Keep in sync with DEFAULT_PORT in orderup-shared (not imported: config runs before shared is built).
const apiPort = Number(process.env.ORDERUP_PORT ?? 7717);
const api = `http://127.0.0.1:${apiPort}`;

/**
 * `npm run dev` only: the page comes from Vite, not the server, so read the command token the
 * server wrote with `--crew` and add the same `<meta>` it injects (COMMAND_TOKEN_META).
 */
function commandToken(): Plugin {
  return {
    name: 'orderup-command-token',
    apply: 'serve',
    transformIndexHtml() {
      let token: string;
      try {
        token = readFileSync(path.join(os.homedir(), '.orderup', 'command-token'), 'utf8').trim();
      } catch {
        return [];
      }
      if (!/^[0-9a-f]+$/.test(token)) return [];
      return [{ tag: 'meta', attrs: { name: 'orderup-command-token', content: token } }];
    },
  };
}

/** `npm run build:pages`: the public demo on GitHub Pages. */
const PAGES_URL = 'https://enzo-thuilliez.github.io/orderup/';

/** Link preview (Open Graph) of the public demo. Not in the kitchen shipped with the CLI. */
function linkPreview(): Plugin {
  const image = 'og.jpg';
  const tags = {
    'og:type': 'website',
    'og:url': PAGES_URL,
    'og:title': 'OrderUp',
    'og:description': 'Your Claude Code sessions, cooking in a cozy 3D kitchen.',
    'og:image': PAGES_URL + image,
    'og:image:width': '1200',
    'og:image:height': '630',
    'og:image:alt': 'A low-poly restaurant kitchen where each cook is a Claude Code session.',
  };
  return {
    name: 'orderup-link-preview',
    apply: 'build',
    buildStart() {
      const file = path.join(import.meta.dirname, '..', '..', 'docs', 'assets', image);
      this.emitFile({ type: 'asset', fileName: image, source: readFileSync(file) });
    },
    transformIndexHtml() {
      const metas = [
        ...Object.entries(tags).map(([property, content]) => ({ property, content })),
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'description', content: tags['og:description'] },
      ];
      return metas.map((attrs) => ({ tag: 'meta', attrs, injectTo: 'head' as const }));
    },
  };
}

export default defineConfig(({ mode }) => ({
  // Pages serves the demo from /orderup/, the CLI serves the kitchen from /.
  base: mode === 'pages' ? './' : '/',
  plugins: [commandToken(), ...(mode === 'pages' ? [linkPreview()] : [])],
  resolve: {
    // Resolve workspace packages to their TypeScript sources in dev and build.
    conditions: ['source', ...defaultClientConditions],
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      // changeOrigin: the server only accepts its own Host (ADR-003).
      '/health': { target: api, changeOrigin: true },
      '/recap': { target: api, changeOrigin: true },
      '/repos': { target: api, changeOrigin: true },
      '/ws': { target: api, ws: true, changeOrigin: true },
    },
  },
  build: {
    outDir: mode === 'pages' ? '../../dist/pages' : 'dist',
    emptyOutDir: true,
    // three.js alone is ~500 kB; the page is served from localhost, not the web.
    chunkSizeWarningLimit: 800,
  },
}));
