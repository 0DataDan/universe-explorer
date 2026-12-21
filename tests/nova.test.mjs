import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/catalog.json'), 'utf8'));

test('catalog.json contains 40 unique, schema-valid objects with verified provenance', () => {
  assert.ok(Array.isArray(catalog) && catalog.length >= 40, 'Expected at least 40 catalog objects');
  const ids = new Set();
  for (const obj of catalog) {
    assert.ok(obj.id && typeof obj.id === 'string', 'Missing id');
    assert.ok(!ids.has(obj.id), `Duplicate id: ${obj.id}`);
    ids.add(obj.id);
    assert.ok([1, 2, 3, 4].includes(obj.tier), `Invalid tier for ${obj.id}`);
    assert.ok(['observed', 'modeled', 'illustrative'].includes(obj.imagery), `Invalid imagery for ${obj.id}`);
    assert.ok(typeof obj.haloMultiplier === 'number' && obj.haloMultiplier > 0, `Invalid haloMultiplier for ${obj.id}`);
    assert.ok(typeof obj.source === 'string' && obj.source.length > 0, `Missing source for ${obj.id}`);
    assert.ok(typeof obj.url === 'string' && obj.url.startsWith('https://'), `Invalid source URL for ${obj.id}`);
    assert.match(String(obj.asOf || ''), /^\d{4}-\d{2}$/, `Invalid asOf date for ${obj.id}`);
    assert.doesNotMatch(String(obj.summary || ''), /Average Distance from Earth/i, `Legacy boilerplate found in ${obj.id}`);
  }
});

test('Sedna uses verified JPL orbital distance and illustrative imagery tag', () => {
  const sedna = catalog.find((o) => o.id === 'sedna');
  assert.ok(sedna, 'Sedna must exist in catalog.json');
  assert.equal(sedna.imagery, 'illustrative');
  assert.match(sedna.summary, /76 AU/i);
  assert.match(sedna.summary, /900 AU/i);
});

test('pre-rendered MP3 narration exists for all 4 tier intros and every catalog object', () => {
  const audioDir = path.join(ROOT, 'public/audio/tour');
  for (const t of [1, 2, 3, 4]) {
    assert.ok(fs.existsSync(path.join(audioDir, `tier-${t}.mp3`)), `Missing tier-${t}.mp3`);
  }
  for (const obj of catalog) {
    const mp3 = path.join(audioDir, `${obj.id.toLowerCase()}.mp3`);
    assert.ok(fs.existsSync(mp3), `Missing narration audio for ${obj.id}: ${mp3}`);
  }
});

test('vercel.json sets clean route rewrites and required security headers', () => {
  const vc = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const rewriteSources = (vc.rewrites || []).map((r) => r.source);
  for (const route of ['/object/:id', '/compare/:a/:b', '/tier/:tier']) {
    assert.ok(rewriteSources.includes(route), `Missing rewrite route: ${route}`);
  }
  const allHeaders = (vc.headers || []).flatMap((h) => h.headers || []).map((x) => x.key.toLowerCase());
  for (const required of ['x-frame-options', 'x-content-type-options', 'referrer-policy', 'permissions-policy', 'strict-transport-security']) {
    assert.ok(allHeaders.includes(required), `Missing security header: ${required}`);
  }
});
