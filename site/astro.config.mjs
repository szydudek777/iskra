import { defineConfig } from 'astro/config';

// Strona statyczna: `npm run build` tworzy katalog dist/ gotowy do Cloudflare Pages albo dowolnego serwera plików.
export default defineConfig({
  site: 'https://mileva-app.com',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  // Bez wklejania małych plików (np. fontów) jako data: URL – CSP pozwala tylko na pliki z tej samej domeny.
  vite: { build: { assetsInlineLimit: 0 } },
});
