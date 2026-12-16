import { catalogReady } from './state.js';
// NOVA Shareable Clean Path Routing (/object/:id, /compare/:a/:b, /tier/:n)
// with backward-compatible legacy hash support (#target=<id> / #tier=<0-4>)

let _suppressUrlSync = false;

export function parseDeepLinkHash(
  hashStr = window.location.hash,
  pathStr = window.location.pathname
) {
  // 1. Clean path routes (primary)
  const cleanPath = (pathStr || '').replace(/\/+$/, '');
  const objMatch = cleanPath.match(/^\/object\/([^/]+)$/i);
  if (objMatch) {
    return { type: 'target', value: decodeURIComponent(objMatch[1]).trim().toLowerCase() };
  }

  const cmpMatch = cleanPath.match(/^\/compare\/([^/]+)\/([^/]+)$/i);
  if (cmpMatch) {
    return {
      type: 'compare',
      a: decodeURIComponent(cmpMatch[1]).trim().toLowerCase(),
      b: decodeURIComponent(cmpMatch[2]).trim().toLowerCase(),
    };
  }

  const tierPathMatch = cleanPath.match(/^\/tier\/([0-4])$/i);
  if (tierPathMatch) {
    return { type: 'tier', value: parseInt(tierPathMatch[1], 10) };
  }

  // 2. Legacy hash fallback (#target=<id>, #tier=<0-4>)
  const raw = (hashStr || '').replace(/^#/, '').trim();
  if (!raw) return null;

  const params = new URLSearchParams(raw.includes('=') ? raw : `target=${raw}`);
  const target = params.get('target');
  const tierRaw = params.get('tier');

  if (target) {
    return { type: 'target', value: target.trim().toLowerCase() };
  }
  if (tierRaw !== null) {
    const tier = parseInt(tierRaw, 10);
    if (!Number.isNaN(tier) && tier >= 0 && tier <= 4) {
      return { type: 'tier', value: tier };
    }
  }
  return null;
}

export function setDeepLinkTarget(id) {
  if (_suppressUrlSync || !id) return;
  const nextPath = `/object/${encodeURIComponent(String(id).toLowerCase())}`;
  if (window.location.pathname !== nextPath || window.location.hash) {
    history.replaceState(null, '', nextPath);
  }
}

export function setDeepLinkCompare(idA, idB) {
  if (_suppressUrlSync || !idA || !idB) return;
  const nextPath = `/compare/${encodeURIComponent(String(idA).toLowerCase())}/${encodeURIComponent(String(idB).toLowerCase())}`;
  if (window.location.pathname !== nextPath || window.location.hash) {
    history.replaceState(null, '', nextPath);
  }
}

export function setDeepLinkTier(tier) {
  if (_suppressUrlSync) return;
  const t = Number(tier);
  if (Number.isNaN(t) || t <= 0) {
    if (window.location.pathname.startsWith('/tier/') || window.location.hash.startsWith('#tier=')) {
      history.replaceState(null, '', '/');
    }
    return;
  }
  const nextPath = `/tier/${t}`;
  if (window.location.pathname !== nextPath || window.location.hash) {
    history.replaceState(null, '', nextPath);
  }
}

export function applyDeepLinkFromHash({ celestialObjects, filterTier, novaSlewToMesh }) {
  const parsed = parseDeepLinkHash();
  if (!parsed) return false;

  if (parsed.type === 'compare') {
    if (typeof window.openScaleCompare === 'function') {
      _suppressUrlSync = true;
      window.openScaleCompare(parsed.a, parsed.b);
      _suppressUrlSync = false;
      return true;
    }
    return false;
  }

  if (parsed.type === 'tier') {
    if (typeof filterTier === 'function') {
      _suppressUrlSync = true;
      filterTier(parsed.value);
      _suppressUrlSync = false;
      return true;
    }
    return false;
  }

  if (parsed.type === 'target' && Array.isArray(celestialObjects)) {
    const query = parsed.value;
    const match = celestialObjects.find((m) => {
      if (!m || !m.userData) return false;
      const id = (m.userData.id || '').toLowerCase();
      const name = (m.userData.name || '').toLowerCase();
      return id === query || name === query;
    });

    if (match && typeof novaSlewToMesh === 'function') {
      _suppressUrlSync = true;
      if (typeof filterTier === 'function' && match.userData.tier) {
        filterTier(0);
      }
      if (typeof match.updateMatrixWorld === 'function') match.updateMatrixWorld(true);
      novaSlewToMesh(match);
      _suppressUrlSync = false;
      return true;
    }
  }
  return false;
}

let _deepLinkInitialized = false;

export function initDeepLinks(ctx) {
  if (!_deepLinkInitialized) {
    _deepLinkInitialized = true;
    window.addEventListener('hashchange', () => applyDeepLinkFromHash(ctx));
    window.addEventListener('popstate', () => applyDeepLinkFromHash(ctx));
  }
  catalogReady.then(() => {
    requestAnimationFrame(() => applyDeepLinkFromHash(ctx));
  });
}

function wireCopyLinkButton() {
  const btn = document.getElementById('btn-copy-link');
  if (!btn || btn.dataset.bound) return;
  btn.dataset.bound = 'true';
  const label = btn.querySelector('span');
  let resetTimer = null;
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const active = window.novaState && window.novaState.getActiveTarget ? window.novaState.getActiveTarget() : null;
    if (active && active.id) {
      setDeepLinkTarget(active.id);
    }
    const shareUrl = window.location.href;
    try {
      await navigator.clipboard.writeText(shareUrl);
      if (label) label.textContent = 'COPIED ✓';
    } catch {
      if (label) label.textContent = 'LINK READY';
    }
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      if (label) label.textContent = 'COPY LINK';
    }, 1800);
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireCopyLinkButton);
  } else {
    wireCopyLinkButton();
  }
}
