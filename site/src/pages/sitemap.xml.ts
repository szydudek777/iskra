/** Mapa witryny z wersjami PL i EN każdej strony (hreflang). Strony z noindex są pominięte. */
import type { APIRoute } from 'astro';
import { SITE_URL } from '../lib/config';
import { PATHS, INDEXED } from '../lib/paths';
import { GUIDES, GUIDE_INDEX } from '../lib/guides';

const abs = (p: string) => new URL(p, SITE_URL).href;

export const GET: APIRoute = () => {
  const today = new Date().toISOString().slice(0, 10);
  const urls = INDEXED.flatMap((page) => (['pl', 'en'] as const).map((lang) => `  <url>
    <loc>${abs(PATHS[lang][page])}</loc>
    <lastmod>${today}</lastmod>
    <xhtml:link rel="alternate" hreflang="pl" href="${abs(PATHS.pl[page])}"/>
    <xhtml:link rel="alternate" hreflang="en" href="${abs(PATHS.en[page])}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${abs(PATHS.pl[page])}"/>
  </url>`));
  // Poradnik jest tylko po polsku, więc bez hreflang; lastmod = data ostatniej aktualizacji treści
  const latest = GUIDES.map((g) => g.updated).sort().at(-1)!;
  for (const g of [{ path: GUIDE_INDEX, updated: latest }, ...GUIDES]) urls.push(`  <url>\n    <loc>${abs(g.path)}</loc>\n    <lastmod>${g.updated}</lastmod>\n  </url>`);
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
