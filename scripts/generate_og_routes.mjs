import fs from 'node:fs';
import path from 'node:path';

const SITE_ORIGIN = 'https://nova-observatory.vercel.app';
const DIST_DIR = path.resolve('dist');
const BASE_HTML_PATH = path.join(DIST_DIR, 'index.html');
const CATALOG_PATH = path.resolve('public/catalog.json');

if (!fs.existsSync(BASE_HTML_PATH)) {
  console.error('[OG Gen] dist/index.html not found — run vite build first.');
  process.exit(1);
}

const baseHtml = fs.readFileSync(BASE_HTML_PATH, 'utf8');
const rawCatalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
const objects = Array.isArray(rawCatalog)
  ? rawCatalog
  : rawCatalog.objects || rawCatalog.bodies || [];

function escAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildRouteHtml({ title, description, canonicalPath, image = `${SITE_ORIGIN}/og-preview.jpg` }) {
  const canonicalUrl = `${SITE_ORIGIN}${canonicalPath}`;
  const ogBlock = [
    `  <title>${escAttr(title)}</title>`,
    `  <meta name="description" content="${escAttr(description)}" />`,
    `  <link rel="canonical" href="${escAttr(canonicalUrl)}" />`,
    `  <meta property="og:type" content="website" />`,
    `  <meta property="og:site_name" content="NOVA Cosmic Observatory" />`,
    `  <meta property="og:url" content="${escAttr(canonicalUrl)}" />`,
    `  <meta property="og:title" content="${escAttr(title)}" />`,
    `  <meta property="og:description" content="${escAttr(description)}" />`,
    `  <meta property="og:image" content="${escAttr(image)}" />`,
    `  <meta name="twitter:card" content="summary_large_image" />`,
    `  <meta name="twitter:title" content="${escAttr(title)}" />`,
    `  <meta name="twitter:description" content="${escAttr(description)}" />`,
    `  <meta name="twitter:image" content="${escAttr(image)}" />`,
  ].join('\n');

  let out = baseHtml;
  // Strip any existing <title>, meta description, canonical, og:*, twitter:* before injecting route-specific tags
  out = out.replace(/<title>[\s\S]*?<\/title>\s*/gi, '');
  out = out.replace(/<meta[^>]+(?:name="(?:description|twitter:[^"]+)"|property="og:[^"]+")[^>]*>\s*/gi, '');
  out = out.replace(/<link[^>]+rel="canonical"[^>]*>\s*/gi, '');

  if (out.includes('<base href="/"')) {
    out = out.replace(/<base href="\/"\s*\/?>/i, `$&\n${ogBlock}`);
  } else {
    out = out.replace('<head>', `<head>\n  <base href="/" />\n${ogBlock}`);
  }
  return out;
}

// 1. Pre-generate /object/<id>/index.html for every catalog object
let objectCount = 0;
const byId = new Map();
for (const obj of objects) {
  if (!obj || !obj.id) continue;
  const id = String(obj.id).toLowerCase();
  byId.set(id, obj);

  const name = obj.name || id;
  const type = obj.type || 'Celestial Object';
  const dist = obj.distance ? ` · ${obj.distance}` : '';
  const summary = obj.summary || `Explore ${name} in interactive 3D inside NOVA Cosmic Observatory.`;

  const html = buildRouteHtml({
    title: `${name} — NOVA 3D Cosmic Observatory`,
    description: `${type}${dist}. ${summary}`.slice(0, 220),
    canonicalPath: `/object/${encodeURIComponent(id)}`,
  });

  const outDir = path.join(DIST_DIR, 'object', id);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
  objectCount++;
}

// 2. Pre-generate /compare/<a>/<b>/index.html for featured comparison pairs
const FEATURED_PAIRS = [
  ['earth', 'jupiter'],
  ['earth', 'moon'],
  ['earth', 'sun'],
  ['mars', 'earth'],
  ['jupiter', 'saturn'],
  ['sun', 'sirius'],
  ['sun', 'betelgeuse'],
  ['betelgeuse', 'stephenson-2-18'],
  ['ceres', 'moon'],
];

let pairCount = 0;
for (const [a, b] of FEATURED_PAIRS) {
  const nameA = byId.get(a)?.name || a.toUpperCase();
  const nameB = byId.get(b)?.name || b.toUpperCase();
  const html = buildRouteHtml({
    title: `${nameA} vs ${nameB} (True 3D Scale) — NOVA`,
    description: `Compare ${nameA} and ${nameB} side-by-side at true physical 3D scale — or test your intuition in Guess the Scale mode inside NOVA.`,
    canonicalPath: `/compare/${encodeURIComponent(a)}/${encodeURIComponent(b)}`,
  });
  const outDir = path.join(DIST_DIR, 'compare', a, b);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
  pairCount++;
}

console.log(`[OG Gen] Generated ${objectCount} object routes & ${pairCount} comparison routes in dist/`);
