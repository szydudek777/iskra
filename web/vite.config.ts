import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// Logo na ekranie startowym w index.html: ten sam znak co ikona, wstawiony wprost, żeby nie czekać na kolejny plik
const logo = readFileSync(new URL('./public/icon.svg', import.meta.url), 'utf8').trim().replace('<svg ', '<svg class="logo" aria-hidden="true" ');

export default defineConfig({
  plugins: [react(), { name: 'boot-logo', transformIndexHtml: (html) => html.replace('<!--logo-->', () => logo) }],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: {
    proxy: { '/api': 'http://localhost:3000', '/auth': 'http://localhost:3000' },
    // CHANGELOG.users.md leży poziom wyżej niż web/
    fs: { allow: ['..'] },
  },
});
