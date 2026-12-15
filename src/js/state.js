// NOVA Centralized Application & Travel State Machine (ES6 Module)
// Single source of truth for travel phase, tour/standby/spatial flags, active target, and catalog boot readiness.

export const travelBus = new EventTarget();

let phase = "idle";
let tourActive = false;
let screensaverActive = false;
let spatialActive = false;
let activeTargetData = null;

let _resolveCatalogReady;
let _catalogIsReady = false;
export const catalogReady = new Promise((resolve) => {
  _resolveCatalogReady = resolve;
});

export function resolveCatalogReady() {
  if (_catalogIsReady) return;
  _catalogIsReady = true;
  if (_resolveCatalogReady) _resolveCatalogReady();
}

export function isCatalogReady() {
  return _catalogIsReady;
}

if (typeof document !== "undefined") {
  document.documentElement.dataset.travel = phase;
}

export function getTravelPhase() {
  return phase;
}

export function getTourActive() {
  return tourActive;
}

export function setTourActive(val) {
  const next = Boolean(val);
  if (next === tourActive) return;
  tourActive = next;
  if (typeof document !== "undefined") {
    document.documentElement.dataset.tourActive = next ? "true" : "false";
  }
  travelBus.dispatchEvent(new CustomEvent("tour", { detail: next }));
}

export function getScreensaverActive() {
  return screensaverActive;
}

export function setScreensaverActive(val) {
  const next = Boolean(val);
  if (next === screensaverActive) return;
  screensaverActive = next;
  if (typeof document !== "undefined") {
    document.documentElement.dataset.screensaver = next ? "true" : "false";
  }
  travelBus.dispatchEvent(new CustomEvent("screensaver", { detail: next }));
}

export function getSpatialActive() {
  return spatialActive;
}

export function setSpatialActive(val) {
  const next = Boolean(val);
  if (next === spatialActive) return;
  spatialActive = next;
  if (typeof document !== "undefined") {
    document.documentElement.dataset.spatialActive = next ? "true" : "false";
  }
  travelBus.dispatchEvent(new CustomEvent("spatial", { detail: next }));
}

export function getActiveTarget() {
  return activeTargetData;
}

export function setActiveTarget(target) {
  activeTargetData = target || null;
  travelBus.dispatchEvent(new CustomEvent("target", { detail: activeTargetData }));
}

function announceArrivalCallout() {
  if (typeof document === "undefined") return;
  let liveEl = document.getElementById("nova-aria-live");
  if (!liveEl) {
    liveEl = document.createElement("div");
    liveEl.id = "nova-aria-live";
    liveEl.className = "nova-sr-only";
    liveEl.setAttribute("aria-live", "polite");
    liveEl.setAttribute("aria-atomic", "true");
    document.body.appendChild(liveEl);
  }
  setTimeout(() => {
    const name = document.getElementById("spatial-target-name")?.textContent?.trim() || "";
    const meta = document.getElementById("spatial-target-meta")?.textContent?.trim() || "";
    const summary = document.getElementById("spatial-target-summary")?.textContent?.trim() || "";
    const msg = [name, meta, summary].filter(Boolean).join(". ");
    if (msg) liveEl.textContent = msg;
  }, 150);
}

export function setTravelPhase(next) {
  if (next === phase) return;
  phase = next;
  if (typeof document !== "undefined") {
    document.documentElement.dataset.travel = next;
  }
  if (next === "arrived") announceArrivalCallout();
  travelBus.dispatchEvent(new CustomEvent("phase", { detail: next }));
}

// Bridge for classic scripts until Phase 3 Vite ES module migration
if (typeof window !== "undefined") {
  window.novaState = {
    travelBus,
    catalogReady,
    resolveCatalogReady,
    isCatalogReady,
    getTravelPhase,
    setTravelPhase,
    getTourActive,
    setTourActive,
    getScreensaverActive,
    setScreensaverActive,
    getSpatialActive,
    setSpatialActive,
    getActiveTarget,
    setActiveTarget
  };
}
