// NOVA Cookieless Product Telemetry (Umami Cloud / Plausible / Vercel Analytics compatible)
import { catalogReady } from './state.js';

const BOOT_T0 = performance.now();
const MAX_LOCAL_LOG = 100;
let initialized = false;
let bootTracked = false;

window.__novaTelemetryLog = window.__novaTelemetryLog || [];

function getViewportClass() {
  return window.innerWidth <= 768 ? 'mobile' : 'desktop';
}

function getGpuRendererString() {
  try {
    const gl = window.renderer?.getContext?.();
    if (!gl) return 'unknown';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const raw = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      if (raw) return String(raw).slice(0, 80);
    }
    const fallback = gl.getParameter(gl.RENDERER);
    return fallback ? String(fallback).slice(0, 80) : 'unknown';
  } catch {
    return 'unknown';
  }
}

function injectUmamiScriptIfConfigured() {
  const websiteId = (import.meta.env?.VITE_UMAMI_WEBSITE_ID || '').trim();
  if (!websiteId) return;
  if (document.querySelector('script[data-website-id]')) return;

  const src = (import.meta.env?.VITE_UMAMI_SCRIPT_URL || 'https://cloud.umami.is/script.js').trim();
  const s = document.createElement('script');
  s.defer = true;
  s.src = src;
  s.setAttribute('data-website-id', websiteId);
  s.setAttribute('data-do-not-track', 'true');
  document.head.appendChild(s);
}

export function trackEvent(name, props = {}) {
  const payload = {
    viewport: getViewportClass(),
    ...props,
  };

  // Record in local session ring-buffer for DevTools inspection
  window.__novaTelemetryLog.push({
    event: name,
    props: payload,
    t: Math.round(performance.now()),
  });
  if (window.__novaTelemetryLog.length > MAX_LOCAL_LOG) {
    window.__novaTelemetryLog.shift();
  }

  if (import.meta.env?.DEV) {
    console.info(`[NOVA Telemetry] ${name}`, payload);
  }

  // 1) Umami Cloud (free tier, cookieless, custom events supported)
  try {
    if (window.umami && typeof window.umami.track === 'function') {
      window.umami.track(name, payload);
    }
  } catch {}

  // 2) Plausible Analytics (cookieless)
  try {
    if (typeof window.plausible === 'function') {
      window.plausible(name, { props: payload });
    }
  } catch {}

  // 3) Vercel Web Analytics (Pro custom events, if installed)
  try {
    if (typeof window.va === 'function') {
      window.va('event', { name, data: payload });
    }
  } catch {}
}

function fireBootCompleteOnce() {
  if (bootTracked) return;
  bootTracked = true;
  const loadMs = Math.round(performance.now() - BOOT_T0);
  trackEvent('boot_complete', {
    load_ms: loadMs,
    gpu: getGpuRendererString(),
    dpr: Number((window.devicePixelRatio || 1).toFixed(2)),
  });
}

export function initTelemetry() {
  if (initialized) return;
  initialized = true;

  injectUmamiScriptIfConfigured();

  // Event 1: boot_complete (after catalogReady & boot overlay finishes)
  catalogReady.then(() => {
    if (!document.documentElement.classList.contains('is-booting')) {
      fireBootCompleteOnce();
      return;
    }
    const obs = new MutationObserver(() => {
      if (!document.documentElement.classList.contains('is-booting')) {
        obs.disconnect();
        fireBootCompleteOnce();
      }
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    // Safety fallback if user stays on splash screen
    setTimeout(() => {
      obs.disconnect();
      fireBootCompleteOnce();
    }, 15000);
  });

  // Event 2: webgl_context_lost (dispatched by perf-guard.js)
  window.addEventListener('nova:webgl-context-lost', () => {
    trackEvent('webgl_context_lost', {
      gpu: getGpuRendererString(),
    });
  });
}
