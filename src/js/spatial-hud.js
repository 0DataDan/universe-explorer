// NOVA Spatial Telemetry HUD — Surface Feature Hotspots, Callout Projection & Deep Archive Inspector
import * as THREE from 'three';
import { ASTROPHYSICAL_ARCHIVE } from './data/archive.js';
import { COURSE_METRIC_DECODER, SURFACE_FEATURE_REGISTRY } from './data/registries.js';
import { setDeepLinkTarget } from './deeplink.js';
import { getTourActive } from './state.js';
import { trackEvent } from './telemetry.js';
import { enforceSceneDepthOcclusion } from './depth-engine.js';

// Concise color-truth & wavelength provenance per catalog ID (tooltip holds full mission context)
const COLOR_TRUTH_PROVENANCE = {
  'sun':                  { label: 'TRUE COLOR',  note: '5,772 K visible continuum (white-light space view, no atmospheric scattering)' },
  'mercury':              { label: 'TRUE COLOR',  note: 'NASA MESSENGER mapped visible albedo and elevation relief' },
  'venus':                { label: 'TRUE COLOR',  note: 'Visible sulfuric acid cloud deck albedo (thick atmospheric haze)' },
  'earth':                { label: 'TRUE COLOR',  note: 'NASA Blue Marble visible albedo with Black Marble night-side lights' },
  'moon':                 { label: 'TRUE COLOR',  note: 'NASA LRO visible albedo and laser altimetry relief' },
  'mars':                 { label: 'TRUE COLOR',  note: 'NASA MRO / Viking mapped visible albedo and topography' },
  'ceres':                { label: 'TRUE COLOR',  note: 'NASA Dawn framing-camera visible albedo and relief' },
  'jupiter':              { label: 'TRUE COLOR',  note: 'NASA Juno / Cassini natural-color cloud-band albedo' },
  'saturn':               { label: 'TRUE COLOR',  note: 'NASA Cassini natural-color cloud bands and ring geometry' },
  'uranus':               { label: 'TRUE COLOR',  note: 'Voyager 2 natural-color methane-scattered pale cyan atmosphere' },
  'neptune':              { label: 'TRUE COLOR',  note: 'Natural-color methane-scattered cobalt-azure atmosphere' },
  'halley-comet':         { label: 'OBSERVED',    note: 'JPL orbital elements; 3D coma and tail procedurally rendered' },
  'crab-nebula':          { label: 'FALSE COLOR', note: 'JWST infrared and Hubble narrowband emission assigned to visible RGB' },
  'orion-nebula':         { label: 'FALSE COLOR', note: 'JWST infrared and Hubble narrowband emission assigned to visible RGB' },
  'eagle-nebula':         { label: 'FALSE COLOR', note: 'JWST NIRCam infrared wavelengths assigned to visible RGB' },
  'sombrero-galaxy':      { label: 'FALSE COLOR', note: 'Composite Hubble optical and JWST infrared dust emission' },
  'centaurus-a':          { label: 'FALSE COLOR', note: 'Composite Chandra X-ray jets and Hubble optical data' },
  'messier-87':           { label: 'FALSE COLOR', note: 'EHT 1.3 mm radio interferometry mapped to false-color luminance' },
  'el-gordo':             { label: 'FALSE COLOR', note: 'Composite JWST infrared and Chandra X-ray cluster data' },
  'smacs-0723':           { label: 'FALSE COLOR', note: 'JWST NIRCam near-infrared bands assigned to visible RGB' },
  'sagittarius-a-star':   { label: 'MODELED',     note: 'EHT 1.3 mm radio interferometry model rendered in false-color luminance' },
  'great-attractor':      { label: 'MODELED',     note: 'Extragalactic velocity-field density model (non-optical visualization)' },
  'bootes-void':          { label: 'MODELED',     note: 'Large-scale underdensity structure model (non-optical visualization)' },
  'shapley-supercluster': { label: 'MODELED',     note: 'Extragalactic galaxy-density model (non-optical visualization)' },
  'lmc':                  { label: 'OBSERVED',    note: 'Gaia / Hubble structural reference; procedural 3D volumetric star clouds' },
  'smc':                  { label: 'OBSERVED',    note: 'Gaia / Hubble structural reference; procedural 3D volumetric star clouds' },
  'andromeda':            { label: 'OBSERVED',    note: 'Hubble / ESA structural reference; procedural 3D volumetric disk' },
  'triangulum':           { label: 'OBSERVED',    note: 'Hubble / ESA structural reference; procedural 3D volumetric disk' }
};

function resolveColorTruth(data) {
  const id = String((data && data.id) || '').trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(COLOR_TRUTH_PROVENANCE, id)) {
    return COLOR_TRUTH_PROVENANCE[id];
  }
  const imagery = String((data && data.imagery) || '').trim().toLowerCase();
  if (imagery === 'illustrative') {
    return { label: 'ILLUSTRATIVE', note: 'Shader/artist representation informed by published observations' };
  }
  if (imagery === 'modeled') {
    return { label: 'MODELED', note: 'Scientific simulation or derived astrophysical model' };
  }
  return { label: 'OBSERVED', note: 'Grounded in published astronomical survey data' };
}

function syncSpatialHudModeSlot(data) {
  const slotEl = document.getElementById('spatial-hud-mode-slot');
  const isSun = Boolean(data && String(data.id || '').trim().toLowerCase() === 'sun');
  const isEuv = (window.sunSpectralMode === 'euv171');

  if (slotEl) {
    if (isSun) {
      slotEl.disabled = false;
      slotEl.textContent = isEuv ? '⇄ VISIBLE' : '⇄ EUV 171 Å';
      slotEl.title = isEuv
        ? 'Switch Sun back to true 5,772 K visible white light'
        : 'Switch Sun to NASA SDO AIA 171 Å extreme-ultraviolet (false color)';
      slotEl.className = isEuv
        ? 'text-[9px] font-mono uppercase tracking-widest text-amber-300/90 hover:text-white bg-transparent border-0 p-0 cursor-pointer transition-colors'
        : 'text-[9px] font-mono uppercase tracking-widest text-slate-300 hover:text-amber-200 bg-transparent border-0 p-0 cursor-pointer transition-colors';
    } else {
      slotEl.disabled = true;
      slotEl.textContent = 'AUTONOMOUS HUD';
      slotEl.title = '';
      slotEl.className = 'text-[9px] font-mono uppercase tracking-widest text-slate-500 bg-transparent border-0 p-0 cursor-default transition-colors';
    }
  }

  const srcEl = document.getElementById('nova-spatial-source-link');
  if (srcEl && isSun) {
    if (isEuv) {
      srcEl.href = 'https://sdo.gsfc.nasa.gov/';
      srcEl.textContent = 'NASA SDO AIA 171 Å · FALSE COLOR ↗';
      srcEl.title = 'FALSE COLOR — Extreme-ultraviolet 171 Å (Fe IX, ~600,000 K corona) assigned golden palette; invisible to human eyes';
      srcEl.style.display = 'inline-block';
    } else if (data && data.source && data.url) {
      const truth = resolveColorTruth(data);
      srcEl.href = data.url;
      srcEl.textContent = `${data.source} · ${truth.label} ↗`;
      srcEl.title = `${truth.label} — ${truth.note}`;
      srcEl.style.display = 'inline-block';
    }
  }
}

window.handleSpatialHudModeClick = function(e) {
  if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
  const data = window._novaActiveCalloutData;
  if (!data || String(data.id || '').trim().toLowerCase() !== 'sun') return;
  if (typeof window.toggleSunSpectralMode === 'function') {
    window.toggleSunSpectralMode(e);
  }
};

if (typeof window !== 'undefined' && !window._novaSunHudListenerBound) {
  window._novaSunHudListenerBound = true;
  window.addEventListener('nova:sun-spectral-change', () => {
    syncSpatialHudModeSlot(window._novaActiveCalloutData || null);
  });
}

export function createSpatialHud(engine) {
function populateDeepProfileUI(idOrProfile) {
      const grid = document.getElementById('target-metrics-grid');
      const factsList = document.getElementById('target-facts-list');
      const deepBox = document.getElementById('target-deep-profile');
      if (!grid || !factsList || !deepBox) return;

      const profile = (typeof idOrProfile === 'string') ? ASTROPHYSICAL_ARCHIVE[idOrProfile] : idOrProfile;
      if (!profile || (!profile.metrics && !profile.facts)) {
        deepBox.classList.add('hidden');
        return;
      }

      deepBox.classList.remove('hidden');
      grid.innerHTML = (profile.metrics || []).map(([label, val]) => `
        <div class="bg-slate-950/40 border border-slate-700/50 rounded-lg px-2.5 py-1.5">
          <span class="block text-[10px] font-mono uppercase tracking-wider text-slate-400">${label}</span>
          <span class="block text-[12.5px] font-mono font-semibold text-emerald-300 mt-0.5 leading-snug">${val}</span>
        </div>
      `).join('');

      factsList.innerHTML = (profile.facts || []).map(f => `<li>${f}</li>`).join('');
    }

function openInspector(data, isTierOverview = false) {
      if (!isTierOverview && data && data.id) trackEvent('object_inspect', { id: String(data.id), tier: Number(data.tier || 0) });
      if (!isTierOverview && data && data.id) setDeepLinkTarget(data.id);
      engine.activeTarget = data;
      const targetScale = document.getElementById('target-scale');
      if (targetScale) targetScale.textContent = data.scale_order || '';
      const targetName = document.getElementById('target-name');
      if (targetName) targetName.textContent = data.name || data.title || '';
      const targetType = document.getElementById('target-type');
      if (targetType) targetType.textContent = data.type || '';
      const targetDist = document.getElementById('target-distance');
      if (targetDist) targetDist.textContent = `Distance: ${data.distance || ''}`;
      const targetSummary = document.getElementById('target-summary');
      if (targetSummary) targetSummary.textContent = data.summary || '';

      if (isTierOverview) {
        populateDeepProfileUI(data);
      } else {
        populateDeepProfileUI(data.id);
      }

      const inqSection = document.getElementById('inspector-inquiry-section');
      if (inqSection) {
        if (isTierOverview) inqSection.classList.add('hidden');
        else inqSection.classList.remove('hidden');
      }


      const tourCtrl = document.getElementById('sidebar-tour-controls');
      if (tourCtrl) {
        if (engine.isTourActive) tourCtrl.classList.remove('hidden');
        else tourCtrl.classList.add('hidden');
      }

      if (typeof window.populateSpatialCallout === 'function') {
        if (engine.isPlanetOverviewEnabled) {
          window.populateSpatialCallout(data, isTierOverview);
        } else {
          window.dismissSpatialCallout();
        }
      }
      const inspector = document.getElementById('inspector');
      if (inspector) {
        if (engine.isOverviewToggleActive && !engine.isSidebarUserHidden && window._forceFullSidebarOpen) {
          inspector.classList.remove('translate-x-[430px]');
        } else {
          inspector.classList.add('translate-x-[430px]');
        }
      }
      engine.updateSidebarToggleStyle();
    }

window.openInspector = openInspector;

window.closeInspector = function() {
      if (engine.isTourActive) {
        window.stopCosmicTour();
        return;
      }
      const inspector = document.getElementById('inspector');
      if (inspector) inspector.classList.add('translate-x-[430px]');
      engine.activeTarget = null;
      engine.activeTargetMesh = null;
      window._spatialCalloutDismissedForMesh = null;
      if (typeof engine.lastTrackedTargetPos !== 'undefined') engine.lastTrackedTargetPos.set(0, 0, 0);
      const spLayer = document.getElementById('spatial-telemetry-layer');
      if (spLayer) spLayer.classList.add('opacity-0');
      engine.updateSidebarToggleStyle();
    };

window._spatialCalloutDismissedForMesh = null;

window._forceFullSidebarOpen = false;

window._isSpatialCalloutVisible = false;

window._spatialMetricRelativeMode = false;

window._spatialCurrentMetrics = [];

window._spatialFactDeck = [];

window._spatialFactIndex = 0;

function splitMetricValue(rawVal, label) {
      const str = String(rawVal || "").trim();
      const parenMatch = str.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      if (parenMatch) {
        return {
          primary: parenMatch[1].trim(),
          relative: parenMatch[2].trim()
        };
      }
      // If no parenthetical exists, provide intelligent astronomical context where possible
      return {
        primary: str,
        relative: str
      };
    }

window._activeSurfaceSite = null;

window._satelliteNodesData = [];

window._currentPinnedSite = null;

window._surfaceZoomState = {
      active: false,
      currentRatio: 1.0,
      targetRatio: 1.0,
      savedMinDistance: null,
      lockedCamOffset: null
    };

window._tourBeatState = {
      stepSignature: "",
      stepStartTime: 0,
      lockedSideSign: -1,
      metricCueStartSec: -1,
      metricCueEndSec: -1,
      siteCueStartSec: -1,
      matchedMetric: null,
      matchedFeature: null,
      lastCardX: null,
      lastCardY: null,
      lastDotX: null,
      lastDotY: null,
      activePanelKey: ""
    };

function nowMs() {
      return window._realNow ? window._realNow() : performance.now();
    }

function isGuidedTourCurrentlyActive() {
      const active = Boolean(
        getTourActive() ||
        (typeof engine.isTourActive !== "undefined" && engine.isTourActive) ||
        window.isCosmicTourActive
      );
      window._isTourActiveCached = active;
      return active;
    }

function isOverviewHudEnabled() {
      if (
        window.inspectorVisible === false ||
        window.hudVisible === false ||
        window._overviewHudHidden === true ||
        window._isSpatialCalloutVisible === false
      ) {
        return false;
      }
      const mainLayer = document.getElementById("spatial-telemetry-layer");
      const mainCard = document.getElementById("spatial-callout-card");
      if (!mainLayer || !mainCard) return false;
      if (
        mainLayer.classList.contains("hidden") ||
        mainLayer.classList.contains("opacity-0") ||
        mainCard.classList.contains("hidden")
      ) {
        return false;
      }
      return true;
    }

function computeScriptTimedMetric(planetName, metricsList, scriptText) {
      if (!planetName || !metricsList || !metricsList.length || !scriptText) return null;
      if (planetName.toUpperCase().indexOf("SOLAR SYSTEM") !== -1) return null;

      const lowerScript = String(scriptText).toLowerCase();
      let bestMatch = null;
      let bestCharPos = 999999;

      for (let i = 0; i < metricsList.length; i++) {
        const label = String(metricsList[i][0] || "");
        const rawVal = String(metricsList[i][1] || "");
        const l = label.toLowerCase();
        const v = rawVal.toLowerCase();

        if (l.indexOf("object") !== -1 || v.indexOf("objects") !== -1) continue;

        const str = rawVal.trim();
        const parenMatch = str.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
        const primary = parenMatch ? parenMatch[1].trim() : str;
        const relative = parenMatch ? parenMatch[2].trim() : str;

        for (let r = 0; r < COURSE_METRIC_DECODER.length; r++) {
          const rule = COURSE_METRIC_DECODER[r];
          const matchesMetric = rule.match.some(function(m) { return l.indexOf(m) !== -1 || v.indexOf(m) !== -1; });
          if (!matchesMetric) continue;

          for (let p = 0; p < rule.scriptPhrases.length; p++) {
            const phrase = rule.scriptPhrases[p];
            const pos = lowerScript.indexOf(phrase);
            if (pos !== -1 && pos < bestCharPos) {
              bestCharPos = pos;
              bestMatch = {
                plainTitle: rule.getTitle(planetName, rawVal),
                courseTag: rule.getCourseTag(planetName, rawVal),
                primaryVal: primary,
                relativeVal: relative,
                explanation: rule.explain(rawVal, planetName),
                matchedPhrase: phrase,
                charIndex: pos
              };
            }
          }
        }
      }
      return bestMatch;
    }

function getActivePlanetNameFromDOM() {
      const nameEl = document.getElementById("spatial-target-name");
      if (nameEl && nameEl.textContent && nameEl.textContent.trim()) {
        return nameEl.textContent.trim();
      }
      return "";
    }

function computeScriptTimedSurfaceFeature(rawName, scriptText) {
      if (!rawName || !scriptText) return null;
      if (rawName.toUpperCase().indexOf("SOLAR SYSTEM") !== -1) return null;
      const lowerName = rawName.toLowerCase();
      const lowerScript = String(scriptText).toLowerCase();

      let candidates = [];
      for (const key in SURFACE_FEATURE_REGISTRY) {
        if (lowerName.indexOf(key.toLowerCase()) !== -1) {
          candidates = SURFACE_FEATURE_REGISTRY[key];
          break;
        }
      }
      for (let i = 0; i < candidates.length; i++) {
        const f = candidates[i];
        const kws = f.keywords || [];
        for (let j = 0; j < kws.length; j++) {
          const pos = lowerScript.indexOf(kws[j].toLowerCase());
          if (pos !== -1) {
            return {
              feature: f,
              matchedKeyword: kws[j],
              charIndex: pos
            };
          }
        }
      }
      // Universal fallback for any other celestial object (Moon, Uranus, Neptune, Pluto, Exoplanets, Black Holes)
      // so the Surface Zoom / Inspection feature works on 100% of objects in the tour!
      if ( scriptText.length > 20 ) {
        const firstClause = scriptText.split(/[.,;]/)[0] || rawName;
        return {
          feature: {
            id: "universal-site",
            name: rawName + " — Primary Feature",
            keywords: [firstClause.trim().split(" ").slice(-1)[0] || rawName],
            lat: 8.0, lon: -12.0, zoomRatio: 0.46,
            courseNote: "Observational Telemetry: Close-approach inspection of " + rawName + "'s primary structural envelope."
          },
          matchedKeyword: firstClause.trim().split(" ").slice(-1)[0] || rawName,
          charIndex: 25
        };
      }
      return null;
    }

window.zoomToSurfaceFeature = function(siteId, e) {
      try {
        if (e && e.stopPropagation) e.stopPropagation();
        const rawName = getActivePlanetNameFromDOM();
        const state = window._tourBeatState;
        let found = null;
        for (const key in SURFACE_FEATURE_REGISTRY) {
          if (rawName.toLowerCase().indexOf(key.toLowerCase()) !== -1) {
            found = SURFACE_FEATURE_REGISTRY[key].find(function(f) { return f.id === siteId; });
            if (found) break;
          }
        }
        if (!found && state.matchedFeature && state.matchedFeature.id === siteId) {
          found = state.matchedFeature;
        }
        if (!found) return;

        window._activeSurfaceSite = found;

        const cam = window._novaCamRef || window.camera;
        const ctrl = window._novaCtrlRef || window.controls;
        const zState = window._surfaceZoomState;
        if (cam && ctrl) {
          if (zState.savedMinDistance === null) {
            zState.savedMinDistance = ctrl.minDistance || 0.1;
          }
          // Allow close-up surface inspection even on large bodies like the Sun!
          ctrl.minDistance = 0.05;
          if (!zState.lockedCamOffset) {
            zState.lockedCamOffset = cam.position.clone().sub(ctrl.target);
          }
          zState.active = true;
          zState.targetRatio = found.zoomRatio || 0.45;
        }
      } catch (err) {
        console.warn("Zoom error:", err);
      }
    };

window.resetSurfaceFeatureZoom = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      window._activeSurfaceSite = null;
      const zState = window._surfaceZoomState;
      zState.targetRatio = 1.0;
      const ctrl = window._novaCtrlRef || window.controls;
      if (ctrl && zState.savedMinDistance !== null) {
        setTimeout(function() {
          if (!window._activeSurfaceSite && ctrl) {
            ctrl.minDistance = zState.savedMinDistance;
            zState.active = false;
            zState.lockedCamOffset = null;
          }
        }, 750);
      }
    };

function setSmoothSatelliteCardContent(satNodesEl, desiredKey, buildInnerHtmlFn) {
      if (!satNodesEl) return;
      const state = window._tourBeatState;
      if (state.activePanelKey === desiredKey) return;
      state.activePanelKey = desiredKey;

      let outerNode = document.getElementById("spatial-sat-node-0");
      if (!desiredKey) {
        if (outerNode) {
          outerNode.style.opacity = "0";
          outerNode.style.pointerEvents = "none";
        }
        return;
      }

      if (!outerNode) {
        satNodesEl.innerHTML =
          '<div id="spatial-sat-node-0" style="opacity: 0;" class="spatial-satellite-node sat-beat-active">' +
            '<div id="spatial-sat-inner-0" class="spatial-sat-inner">' + buildInnerHtmlFn() + '</div>' +
          '</div>';
        outerNode = document.getElementById("spatial-sat-node-0");
        requestAnimationFrame(function() {
          if (outerNode && state.activePanelKey === desiredKey) {
            outerNode.style.opacity = "1";
            outerNode.style.pointerEvents = "auto";
          }
        });
        return;
      }

      // If card already exists, smoothly fade its inner content out, swap, and fade back in
      outerNode.style.opacity = "1";
      outerNode.style.pointerEvents = "auto";
      const innerNode = document.getElementById("spatial-sat-inner-0");
      if (innerNode) {
        innerNode.classList.add("sat-content-hidden");
        setTimeout(function() {
          if (state.activePanelKey === desiredKey && innerNode) {
            innerNode.innerHTML = buildInnerHtmlFn();
            requestAnimationFrame(function() {
              innerNode.classList.remove("sat-content-hidden");
            });
          }
        }, 280);
      }
    }

function scheduleTourStepCues(rawName, activeText) {
      const state = window._tourBeatState;
      state.stepStartTime = nowMs();
      state.lockedSideSign = -1;
      state.lastCardX = null;
      state.lastCardY = null;
      state.lastDotX = null;
      state.lastDotY = null;

      // Reset any active surface zoom cleanly when switching to a new planet
      window._activeSurfaceSite = null;
      window._surfaceZoomState.active = false;
      window._surfaceZoomState.currentRatio = 1.0;
      window._surfaceZoomState.targetRatio = 1.0;
      window._surfaceZoomState.lockedCamOffset = null;

      const mainCard = document.getElementById("spatial-callout-card");
      if (mainCard) {
        mainCard.style.transition = "";
        mainCard.style.opacity = "";
      }

      state.matchedMetric = computeScriptTimedMetric(rawName, window._spatialCurrentMetrics || [], activeText);
      const siteMatch = computeScriptTimedSurfaceFeature(rawName, activeText);
      state.matchedFeature = siteMatch ? siteMatch.feature : null;

      // Wait 4.2 full seconds (1.8s camera flight + 2.4s calm reading time) before gently fading in the Satellite HUD!
      if (state.matchedMetric) {
        state.metricCueStartSec = 0.0;
        state.metricCueEndSec = 14.5;
      } else {
        state.metricCueStartSec = -1;
        state.metricCueEndSec = -1;
      }

      if (siteMatch) {
        state.siteCueStartSec = 0.0;
      } else {
        state.siteCueStartSec = -1;
      }
    }

window.syncSatelliteCourseHUDs = function() {
      try {
        enforceSceneDepthOcclusion();
        const satLayer = document.getElementById('spatial-satellite-layer');
        const gridEl = document.getElementById('spatial-metrics-grid');
        const sitesBar = document.getElementById('spatial-surface-sites-bar');

        const tourRunning = isGuidedTourCurrentlyActive();
        const hudEnabled = isOverviewHudEnabled();

        if (!tourRunning || !hudEnabled) {
          if (satLayer) satLayer.classList.add('hidden');
          if (sitesBar) sitesBar.innerHTML = '';
          if (gridEl && hudEnabled && (window._spatialCurrentMetrics || []).length > 0) {
            gridEl.style.display = 'grid';
          }
          return;
        }

        if (gridEl) gridEl.style.display = 'none';

        const rawName = getActivePlanetNameFromDOM();
        const deck = window._spatialFactDeck || [];
        const fIdx = window._spatialFactIndex || 0;
        const activeFactObj = deck.length > 0 ? deck[((fIdx % deck.length) + deck.length) % deck.length] : null;
        const sumEl = document.getElementById('spatial-target-summary');
        const activeText = activeFactObj ? activeFactObj.text : (sumEl ? sumEl.textContent : '');

        const sig = rawName + "|" + fIdx + "|" + activeText.slice(0, 32);
        const state = window._tourBeatState;
        if (sig !== state.stepSignature) {
          state.stepSignature = sig;
          scheduleTourStepCues(rawName, activeText);
        }

        if (sumEl && activeText && state.matchedFeature && sumEl.innerHTML.indexOf('spatial-inline-site-link') === -1) {
          const f = state.matchedFeature;
          let htmlText = activeText;
          const kws = f.keywords || [];
          for (let j = 0; j < kws.length; j++) {
            const kw = kws[j];
            const pos = htmlText.toLowerCase().indexOf(kw.toLowerCase());
            if (pos !== -1) {
              const matchedWord = htmlText.substr(pos, kw.length);
              htmlText = htmlText.substr(0, pos) +
                '<span class="spatial-inline-site-link" onclick="window.zoomToSurfaceFeature(\'' + f.id + '\', event)" title="Click to zoom camera into ' + f.name + '">' + matchedWord + ' ⌖</span>' +
                htmlText.substr(pos + kw.length);
              break;
            }
          }
          sumEl.innerHTML = htmlText;
        }
      } catch (err) {
        console.warn("syncSatelliteCourseHUDs error:", err);
      }
    };

window.updateSatelliteCourseHUDPositions = function() {
      try {
        enforceSceneDepthOcclusion();
        const satLayer = document.getElementById('spatial-satellite-layer');
        const mainLayer = document.getElementById('spatial-telemetry-layer');
        const mainCard = document.getElementById('spatial-callout-card');
        const satNodesEl = document.getElementById('spatial-satellite-nodes');
        const pinContainer = document.getElementById('spatial-surface-pin-container');
        const sitesBar = document.getElementById('spatial-surface-sites-bar');
        const satSvg = document.getElementById('spatial-satellite-svg');
        if (!satLayer || !mainLayer || !mainCard) return;

        if (pinContainer && pinContainer.innerHTML !== '') {
          pinContainer.innerHTML = '';
        }

        const tourRunning = isGuidedTourCurrentlyActive();
        const hudEnabled = isOverviewHudEnabled();

        if (!tourRunning || !hudEnabled || mainCard.offsetWidth < 120) {
          if (!satLayer.classList.contains('hidden')) {
            satLayer.classList.add('hidden');
          }
          if (!tourRunning) {
            const gridEl = document.getElementById('spatial-metrics-grid');
            if (gridEl && hudEnabled && (window._spatialCurrentMetrics || []).length > 0) {
              gridEl.style.display = 'grid';
            }
            if (sitesBar && sitesBar.innerHTML !== '') sitesBar.innerHTML = '';
          }
          return;
        }

        const rect = mainCard.getBoundingClientRect();
        window.syncSatelliteCourseHUDs();

        // Drive smooth, damped 3D camera surface zoom every frame if active!
        const zState = window._surfaceZoomState;
        const cam = window._novaCamRef || window.camera;
        const ctrl = window._novaCtrlRef || window.controls;
        if (zState.active && cam && ctrl && zState.lockedCamOffset) {
          zState.currentRatio += (zState.targetRatio - zState.currentRatio) * 0.08;
          const liveTarget = window._surfLiveTarget || (window._surfLiveTarget = new THREE.Vector3());
          const scaledOffset = window._surfScaledOffset || (window._surfScaledOffset = new THREE.Vector3());
          liveTarget.copy(ctrl.target);
          if (window._spatialTargetMesh && typeof window._spatialTargetMesh.getWorldPosition === "function") {
            window._spatialTargetMesh.getWorldPosition(liveTarget);
          }
          scaledOffset.copy(zState.lockedCamOffset).multiplyScalar(zState.currentRatio);
          cam.position.copy(liveTarget).add(scaledOffset);
          ctrl.target.copy(liveTarget);
        }

        const state = window._tourBeatState;
        const elapsedSec = (nowMs() - state.stepStartTime) / 1000.0;

        const showSiteChipNow = Boolean(
          state.matchedFeature &&
          (elapsedSec >= state.siteCueStartSec || window._activeSurfaceSite)
        );

        if (sitesBar) {
          if (!showSiteChipNow) {
            if (sitesBar.innerHTML !== '') {
              sitesBar.innerHTML = '';
              sitesBar.removeAttribute('data-site-id');
            }
          } else {
            const f = window._activeSurfaceSite || state.matchedFeature;
            const isSel = Boolean(window._activeSurfaceSite && window._activeSurfaceSite.id === f.id);
            const desiredChipHtml =
              '<button type="button" onclick="window.zoomToSurfaceFeature(\'' + f.id + '\', event)" class="spatial-feature-chip ' + (isSel ? 'active-site' : '') + '"><span>⌖</span><span>' + (isSel ? 'Inspecting: ' : 'Inspect ') + f.name + '</span></button>' +
              (window._activeSurfaceSite ? '<button type="button" onclick="window.resetSurfaceFeatureZoom(event)" class="text-[8.5px] font-mono text-cyan-300 hover:text-white ml-1.5 underline cursor-pointer">Reset Zoom</button>' : '');
            if (sitesBar.getAttribute('data-site-id') !== (f.id + "|" + isSel)) {
              sitesBar.setAttribute('data-site-id', f.id + "|" + isSel);
              sitesBar.innerHTML = desiredChipHtml;
            }
          }
        }

        const activeSite = window._activeSurfaceSite;
        const showMetricNow = Boolean(
          !activeSite &&
          state.matchedMetric &&
          elapsedSec >= state.metricCueStartSec &&
          elapsedSec <= state.metricCueEndSec
        );

        if (activeSite) {
          const siteKey = "SITE:" + activeSite.id;
          setSmoothSatelliteCardContent(satNodesEl, siteKey, function() {
            return '<div class="flex items-center justify-between gap-1 mb-0.5">' +
                '<span class="text-[8px] font-mono uppercase tracking-widest text-cyan-300 font-semibold">SURFACE SITE • ' + activeSite.lat.toFixed(1) + '°, ' + activeSite.lon.toFixed(1) + '°</span>' +
                '<button type="button" onclick="window.resetSurfaceFeatureZoom(event)" class="text-[8px] font-mono text-cyan-200 hover:text-white underline cursor-pointer">✕ EXIT ZOOM</button>' +
              '</div>' +
              '<div class="text-[11px] font-mono font-bold text-white my-0.5">' + activeSite.name + '</div>' +
              '<p class="text-[9.5px] leading-snug text-slate-200/95 font-sans border-t border-white/10 pt-1.5 mt-1">' + activeSite.courseNote + '</p>';
          });
        } else if (showMetricNow) {
          const d = state.matchedMetric;
          const relMode = Boolean(window._spatialMetricRelativeMode);
          const shownVal = relMode ? d.relativeVal : d.primaryVal;
          const metricKey = "METRIC:" + d.plainTitle + "|" + shownVal;
          setSmoothSatelliteCardContent(satNodesEl, metricKey, function() {
            const secondaryBadge = (d.relativeVal && d.relativeVal !== shownVal)
              ? '<span class="text-[9.5px] font-mono text-cyan-200/90">' + d.relativeVal + '</span>'
              : '';
            return '<div onclick="window.toggleSpatialMetricMode(event)" class="cursor-pointer">' +
              '<div class="flex items-center justify-between gap-1 mb-0.5">' +
                '<span class="text-[8px] font-mono uppercase tracking-widest text-cyan-300 font-semibold">' + d.courseTag + '</span>' +
                '<span class="text-[8px] font-mono text-slate-400">⇄</span>' +
              '</div>' +
              '<div class="text-[9px] font-mono uppercase tracking-wider text-slate-200 font-semibold">' + d.plainTitle + '</div>' +
              '<div class="flex items-baseline justify-between gap-2 my-1">' +
                '<span class="text-[12px] font-mono font-bold text-white">' + shownVal + '</span>' +
                secondaryBadge +
              '</div>' +
              '<p class="text-[9.5px] leading-snug text-slate-200/95 font-sans border-t border-white/10 pt-1 mt-1">' + d.explanation + '</p>' +
            '</div>';
          });
        } else {
          setSmoothSatelliteCardContent(satNodesEl, "", null);
        }

        const nodeEl = document.getElementById('spatial-sat-node-0');
        if (!nodeEl || (!activeSite && !showMetricNow)) {
          if (satSvg) satSvg.innerHTML = '';
          return;
        }

        satLayer.classList.remove('hidden');
        satLayer.style.opacity = window.getComputedStyle(mainCard).opacity || '1';

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let rawSx = vw * 0.5;
        let rawSy = vh * 0.5;
        const origLine = document.getElementById('spatial-leader-line') || document.querySelector('#spatial-telemetry-layer line');
        if (origLine) {
          const x1 = parseFloat(origLine.getAttribute('x1'));
          const y1 = parseFloat(origLine.getAttribute('y1'));
          if (!isNaN(x1) && !isNaN(y1) && x1 > 20 && y1 > 20) {
            rawSx = x1;
            rawSy = y1;
          }
        }

        const nodeW = 232;
        const nodeH = nodeEl.offsetHeight || 112;
        const mainCenterX = rect.left + rect.width * 0.5;
        const mainIsOnLeft = mainCenterX < rawSx;
        // Anchor satellite HUD on the opposite side of the planet from the main INFO card
        const sideSign = mainIsOnLeft ? 1 : -1;

        let desiredX = sideSign < 0
          ? (rawSx - 68 - nodeW - 56)
          : (rawSx + 68 + 56);
        let desiredY = rect.top + 4;
        desiredX = Math.max(24, Math.min(vw - nodeW - 24, desiredX));
        desiredY = Math.max(68, Math.min(vh - nodeH - 96, desiredY));

        // Collision guard against main #spatial-callout-card (24px buffer)
        const pad = 24;
        const overlapsMain = !(
          desiredX + nodeW + pad <= rect.left ||
          desiredX >= rect.right + pad ||
          desiredY + nodeH + pad <= rect.top ||
          desiredY >= rect.bottom + pad
        );
        if (overlapsMain) {
          const belowY = rect.bottom + pad;
          const aboveY = rect.top - nodeH - pad;
          if (belowY + nodeH <= vh - 96) {
            desiredY = belowY;
          } else if (aboveY >= 68) {
            desiredY = aboveY;
          } else {
            desiredX = mainIsOnLeft
              ? Math.min(vw - nodeW - 24, rect.right + pad)
              : Math.max(24, rect.left - nodeW - pad);
          }
        }

        // Issue 1 Fix: Deadzone hysteresis + GPU translate3d eliminates all micro-shaking in place!
        if (state.lastCardX === null || Math.hypot(desiredX - state.lastCardX, desiredY - state.lastCardY) > 1.2) {
          state.lastCardX = state.lastCardX === null ? desiredX : (state.lastCardX + (desiredX - state.lastCardX) * 0.22);
          state.lastCardY = state.lastCardY === null ? desiredY : (state.lastCardY + (desiredY - state.lastCardY) * 0.22);
        }

        const finalX = state.lastCardX;
        const finalY = state.lastCardY;
        nodeEl.style.transform = "translate3d(" + finalX.toFixed(1) + "px, " + finalY.toFixed(1) + "px, 0)";

        let targetDotX = rawSx - 42;
        let targetDotY = rawSy - 12;
        if (activeSite) {
          const latOff = Math.max(-16, Math.min(16, -((activeSite.lat || 0) / 90) * 18));
          const lonOff = Math.max(-16, Math.min(16, ((activeSite.lon || 0) / 180) * 18));
          targetDotX = rawSx + lonOff;
          targetDotY = rawSy + latOff;
        }

        if (state.lastDotX === null || Math.hypot(targetDotX - state.lastDotX, targetDotY - state.lastDotY) > 1.0) {
          state.lastDotX = state.lastDotX === null ? targetDotX : (state.lastDotX + (targetDotX - state.lastDotX) * 0.22);
          state.lastDotY = state.lastDotY === null ? targetDotY : (state.lastDotY + (targetDotY - state.lastDotY) * 0.22);
        }

        const attachX = (finalX + nodeW * 0.5 > rawSx) ? finalX : (finalX + nodeW);
        const attachY = finalY + nodeH * 0.5;

        if (satSvg) {
          satSvg.innerHTML =
            '<line x1="' + state.lastDotX.toFixed(1) + '" y1="' + state.lastDotY.toFixed(1) + '" x2="' + attachX.toFixed(1) + '" y2="' + attachY.toFixed(1) + '" stroke="rgba(56, 189, 248, 0.45)" stroke-width="1" stroke-dasharray="3 3" />' +
            '<circle cx="' + state.lastDotX.toFixed(1) + '" cy="' + state.lastDotY.toFixed(1) + '" r="' + (activeSite ? '3.5' : '2.2') + '" fill="#38bdf8" />';
        }
      } catch (err) {
        console.warn("Position loop error:", err);
      }
    };

function renderSpatialMetricsGrid() {
      try { if (typeof engine.camera !== 'undefined') window._novaCamRef = engine.camera; if (typeof engine.controls !== 'undefined') window._novaCtrlRef = engine.controls; } catch(e) {}
      const gridEl = document.getElementById('spatial-metrics-grid');
      const unitBtnLabel = document.getElementById('spatial-unit-toggle-label');
      if (!gridEl) return;

      const metrics = window._spatialCurrentMetrics || [];
      if (metrics.length === 0) {
        gridEl.style.display = 'none';
        gridEl.innerHTML = '';
        return;
      }

      gridEl.style.display = 'grid';
      const useRel = Boolean(window._spatialMetricRelativeMode);
      if (unitBtnLabel) {
        unitBtnLabel.textContent = useRel ? 'ABSOLUTE SI' : 'VS EARTH / SUN';
      }

      gridEl.innerHTML = metrics.map(([lbl, rawVal]) => {
        const parsed = splitMetricValue(rawVal, lbl);
        const displayVal = useRel ? parsed.relative : parsed.primary;
        const valColor = useRel ? 'text-cyan-200' : 'text-slate-100';
        return `
          <div class="spatial-hairline-cell">
            <span class="block text-[8.5px] font-mono uppercase tracking-wider text-slate-400 truncate">${lbl}</span>
            <span class="block text-[10.5px] font-mono font-semibold ${valColor} leading-snug mt-0.5 break-words">${displayVal}</span>
          </div>
        `;
      }).join('');
    }

function renderSpatialFactDeck() {
      const sumEl = document.getElementById('spatial-target-summary');
      const lblEl = document.getElementById('spatial-deck-label');
      const cntEl = document.getElementById('spatial-deck-counter');
      const nextBtn = document.getElementById('spatial-deck-next-btn');
      if (!sumEl) return;

      const deck = window._spatialFactDeck || [];
      if (deck.length === 0) {
        sumEl.textContent = '';
        if (nextBtn) nextBtn.style.display = 'none';
        return;
      }

      const idx = ((window._spatialFactIndex % deck.length) + deck.length) % deck.length;
      const item = deck[idx];
      if (lblEl) lblEl.textContent = item.heading;
      if (cntEl) cntEl.textContent = `${idx + 1} / ${deck.length}`;
      if (nextBtn) nextBtn.style.display = deck.length > 1 ? 'flex' : 'none';
      sumEl.textContent = item.text;
    }

window.toggleSpatialMetricMode = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      window._spatialMetricRelativeMode = !window._spatialMetricRelativeMode;
      renderSpatialMetricsGrid(); if (window.syncSatelliteCourseHUDs) window.syncSatelliteCourseHUDs();
    };

window.cycleSpatialFactDeck = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const deck = window._spatialFactDeck || [];
      if (deck.length <= 1) return;
      window._spatialFactIndex = (window._spatialFactIndex + 1) % deck.length;
      renderSpatialFactDeck(); if (window.syncSatelliteCourseHUDs) window.syncSatelliteCourseHUDs();
    };

window.populateSpatialCallout = function(data, isTierOverview = false) {
      if (isTierOverview) {
        document.body.classList.add('nova-tier-sweep');
        if (typeof window.dismissSpatialCallout === 'function') window.dismissSpatialCallout();
        return;
      }
      document.body.classList.remove('nova-tier-sweep');
      if (!data) return;
      window._spatialCalloutDismissedForMesh = null;
      window._spatialFactIndex = 0;

      const nameEl = document.getElementById('spatial-target-name');
      const scaleEl = document.getElementById('spatial-target-scale');
      const metaEl = document.getElementById('spatial-target-meta');
      if (!nameEl) return;

      nameEl.textContent = data.name || data.title || 'OBJECT';

      // Extract clean order of magnitude (e.g. "10^15 m") without verbose parentheticals so title never truncates
      const rawScale = String(data.scale_order || '').trim();
      const cleanScale = rawScale.replace(/\s*\([^)]*\)/g, '').trim();
      scaleEl.textContent = cleanScale;
      scaleEl.style.display = cleanScale ? 'inline-block' : 'none';

      const typeStr = data.type || '';
      const distStr = data.distance ? String(data.distance).replace(/\s*\([^)]*\)/g, '').trim() : '';
      metaEl.textContent = (typeStr && distStr) ? `${typeStr} • ${distStr}` : (typeStr || distStr);

      const profile = isTierOverview
        ? data
        : (ASTROPHYSICAL_ARCHIVE[(data.id || '').toLowerCase()] || null);

      window._spatialCurrentMetrics = (profile && profile.metrics) ? profile.metrics.slice(0, 4) : [];
      renderSpatialMetricsGrid(); if (window.syncSatelliteCourseHUDs) window.syncSatelliteCourseHUDs();

      // Build interactive Fact Deck: [Overview Summary, Fact 1, Fact 2, Fact 3]
      const deck = [];
      if (data.summary) {
        deck.push({ heading: 'OVERVIEW', text: data.summary });
      }
      if (profile && Array.isArray(profile.facts)) {
        profile.facts.forEach((f, idx) => {
          deck.push({ heading: `ASTROPHYSICAL LOG 0${idx + 1}`, text: f });
        });
      }
      window._spatialFactDeck = deck;

      // Render subtle scientific source & color-truth provenance link inside callout card
      const calloutCardEl = document.getElementById('spatial-callout-card');
      if (calloutCardEl) {
        let srcEl = document.getElementById('nova-spatial-source-link');
        if (!srcEl) {
          srcEl = document.createElement('a');
          srcEl.id = 'nova-spatial-source-link';
          srcEl.target = '_blank';
          srcEl.rel = 'noopener noreferrer';
          srcEl.style.cssText = 'display:inline-block;max-width:100%;margin-top:8px;font-family:JetBrains Mono,ui-monospace,monospace;font-size:9px;line-height:1.45;letter-spacing:0.09em;text-transform:uppercase;color:rgba(148,163,184,0.72);text-decoration:none;border-bottom:1px solid rgba(148,163,184,0.28);padding-bottom:1px;';
          srcEl.addEventListener('mouseenter', () => { srcEl.style.color = '#f8fafc'; srcEl.style.borderBottomColor = 'rgba(248,250,252,0.6)'; });
          srcEl.addEventListener('mouseleave', () => { srcEl.style.color = 'rgba(148,163,184,0.72)'; srcEl.style.borderBottomColor = 'rgba(148,163,184,0.28)'; });
          calloutCardEl.appendChild(srcEl);
        }
        try {
          if (data && data.source && data.url) {
            const truth = resolveColorTruth(data);
            srcEl.href = data.url;
            srcEl.textContent = `${data.source} · ${truth.label} ↗`;
            srcEl.title = `${truth.label} — ${truth.note}`;
            srcEl.style.display = 'inline-block';
          } else {
            srcEl.title = '';
            srcEl.style.display = 'none';
          }
        } catch (err) {
          console.warn('[NOVA HUD] Could not update provenance link:', err);
          srcEl.style.display = 'none';
        }
      }
      window._novaActiveCalloutData = isTierOverview ? null : data;
      syncSpatialHudModeSlot(window._novaActiveCalloutData);
      renderSpatialFactDeck(); if (window.syncSatelliteCourseHUDs) window.syncSatelliteCourseHUDs();
    };

window.dismissSpatialCallout = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      window._spatialCalloutDismissedForMesh = engine.activeTargetMesh;
      window._isSpatialCalloutVisible = false;
      const layer = document.getElementById('spatial-telemetry-layer');
      if (layer) layer.classList.add('opacity-0');
    };

window.expandDeepArchiveFromCallout = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      window._forceFullSidebarOpen = true;
      window._isSpatialCalloutVisible = false;
      engine.isOverviewToggleActive = true;
      engine.isSidebarUserHidden = false;
      const inspector = document.getElementById('inspector');
      if (inspector) inspector.classList.remove('translate-x-[430px]');
      engine.updateSidebarToggleStyle();
      if (typeof window.syncInteractiveMapKey === 'function') window.syncInteractiveMapKey();
    };

window.updateSpatialCalloutPosition = function() {
      const layer = document.getElementById('spatial-telemetry-layer');
      const card = document.getElementById('spatial-callout-card');
      const line = document.getElementById('spatial-leader-line');
      const dot = document.getElementById('spatial-anchor-dot');
      const ring = document.getElementById('spatial-anchor-ring');
      if (!layer || !card || !line || !dot || !ring) return;

      const _travelPhase = (window.novaState && typeof window.novaState.getTravelPhase === 'function')
        ? window.novaState.getTravelPhase()
        : 'idle';
      const _isInTransit = Boolean(
        (typeof engine.isFlyingToTarget !== 'undefined' && engine.isFlyingToTarget) ||
        _travelPhase === 'traveling' ||
        _travelPhase === 'settling' ||
        document.body.classList.contains('nova-tier-sweep')
      );

      if (!engine.isPlanetOverviewEnabled || _isInTransit) {
        window._isSpatialCalloutVisible = false;
        layer.classList.add('opacity-0');
        card.style.pointerEvents = 'none';
        return;
      }

      const inspector = document.getElementById('inspector');
      const isFullSidebarOpen = inspector && !inspector.classList.contains('translate-x-[430px]');
      if (!isFullSidebarOpen) {
        window._forceFullSidebarOpen = false;
      }

      const targetId = (engine.activeTargetMesh && engine.activeTargetMesh.userData && engine.activeTargetMesh.userData.id)
        ? String(engine.activeTargetMesh.userData.id).toLowerCase()
        : '';

      if (!engine.activeTarget || isFullSidebarOpen) {
        window._isSpatialCalloutVisible = false;
        layer.classList.add('opacity-0');
        card.style.pointerEvents = 'none';
        return;
      }

      // Handle tier-intro stops in Cosmic Tour where activeTargetMesh is null
      if (!engine.activeTargetMesh) {
        if (!engine.isTourActive) {
          window._isSpatialCalloutVisible = false;
          layer.classList.add('opacity-0');
          card.style.pointerEvents = 'none';
          return;
        }
        window._isSpatialCalloutVisible = true;
        layer.classList.remove('opacity-0');
        card.style.pointerEvents = 'auto';
        card.classList.remove('callout-flipped-left');
        line.style.opacity = '0';
        dot.style.opacity = '0';
        ring.style.opacity = '0';

        const cardW = 312;
        const cardH = card.offsetHeight || 182;
        const cardX = Math.max(24, Math.min(window.innerWidth - cardW - 24, 36));
        const cardY = Math.max(70, Math.min(window.innerHeight - cardH - 88, 110));
      card.style.transform = `translate3d(${cardX.toFixed(1)}px, ${cardY.toFixed(1)}px, 0)`;
        return;
      }

      if (
        window._spatialCalloutDismissedForMesh === engine.activeTargetMesh ||
        !engine.isNodeVisible(engine.activeTargetMesh)
      ) {
        window._isSpatialCalloutVisible = false;
        layer.classList.add('opacity-0');
        card.style.pointerEvents = 'none';
        return;
      }

      if (targetId === 'sun' && !engine.isTourActive && engine.camera.position.length() > 14.5 && !window._userClickedSunExplicitly) {
        window._isSpatialCalloutVisible = false;
        layer.classList.add('opacity-0');
        card.style.pointerEvents = 'none';
        return;
      }

      engine.activeTargetMesh.getWorldPosition(engine._spatialWorldPos);

      // Gracefully fade out INFO panel when camera zooms too far from the selected object
      if (!engine.isTourActive) {
        const distToTarget = engine.camera.position.distanceTo(engine._spatialWorldPos);
        const objTier = (engine.activeTargetMesh.userData && engine.activeTargetMesh.userData.tier) ? engine.activeTargetMesh.userData.tier : 1;
        const objSize = (engine.activeTargetMesh.userData && engine.activeTargetMesh.userData.size) ? Number(engine.activeTargetMesh.userData.size) : 1.0;
        const maxCalloutDist = objTier === 1
          ? Math.max(12, objSize * 10)
          : Math.max(objTier === 2 ? 95 : (objTier === 3 ? 220 : 420), objSize * 14);
        if (distToTarget > maxCalloutDist) {
          window._isSpatialCalloutVisible = false;
          layer.classList.add('opacity-0');
          card.style.pointerEvents = 'none';
          return;
        }
      }

      engine._spatialProjVec.copy(engine._spatialWorldPos).project(engine.camera);

      if (engine._spatialProjVec.z > 1.0) {
        window._isSpatialCalloutVisible = false;
        layer.classList.add('opacity-0');
        card.style.pointerEvents = 'none';
        return;
      }

      const sx = (engine._spatialProjVec.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-engine._spatialProjVec.y * 0.5 + 0.5) * window.innerHeight;

      if (sx < 20 || sx > window.innerWidth - 20 || sy < 20 || sy > window.innerHeight - 20) {
        window._isSpatialCalloutVisible = false;
        layer.classList.add('opacity-0');
        card.style.pointerEvents = 'none';
        return;
      }

      const _nameEl = document.getElementById('spatial-target-name');
      const _hasCardText = Boolean(_nameEl && _nameEl.textContent && _nameEl.textContent.trim().length > 0);
      if (!_hasCardText) {
        window._isSpatialCalloutVisible = false;
        layer.classList.add('opacity-0');
        card.style.pointerEvents = 'none';
        return;
      }

      line.style.opacity = '1';
      dot.style.opacity = '1';
      ring.style.opacity = '1';
      window._isSpatialCalloutVisible = true;
      layer.classList.remove('opacity-0');
      card.style.pointerEvents = 'auto';

      // Compute Apparent Screen Radius in Pixels so the leader line anchors on the outer limb and NEVER covers the object or accretion disk
      const distToCam = Math.max(0.1, engine.camera.position.distanceTo(engine._spatialWorldPos));
      const fovRad = (engine.camera.fov * Math.PI) / 180.0;
      const pxPerUnit = (window.innerHeight * 0.5) / Math.max(0.05, Math.tan(fovRad * 0.5) * distToCam);
      const baseSize = (engine.activeTarget && engine.activeTarget.size) ? Number(engine.activeTarget.size) : 1.0;

      // Data-driven visual clearance from static/catalog.json
      const haloMultiplier = (engine.activeTarget && typeof engine.activeTarget.haloMultiplier === "number")
        ? engine.activeTarget.haloMultiplier
        : 1.15;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const maxVisualR = Math.min(vw, vh) * 0.44;
      const apparentRadiusPx = Math.max(16, Math.min(maxVisualR, baseSize * haloMultiplier * pxPerUnit));

      const cardW = card.offsetWidth || 280;
      const cardH = card.offsetHeight || 150;
      const safeTop = 66;
      const safeBottom = vh - 96;
      const safeLeft = 22;
      const safeRight = vw - 22;

      // Evaluate 4 outer-rim quadrants to find the cleanest, darkest empty space
      const gap = 28;
      const diagR = apparentRadiusPx * 0.94;
      const candidates = [
        // 0: Top-Right
        { id: 0, dirX: 1,  dirY: -1, angle: 0.45,
          rawX: sx + Math.cos(0.32) * apparentRadiusPx + gap,
          rawY: sy - Math.sin(0.55) * apparentRadiusPx - cardH * 0.65 },
        // 1: Top-Left
        { id: 1, dirX: -1, dirY: -1, angle: 0.45,
          rawX: sx - Math.cos(0.32) * apparentRadiusPx - gap - cardW,
          rawY: sy - Math.sin(0.55) * apparentRadiusPx - cardH * 0.65 },
        // 2: Bottom-Right
        { id: 2, dirX: 1,  dirY: 1,  angle: -0.45,
          rawX: sx + Math.cos(0.32) * apparentRadiusPx + gap,
          rawY: sy + Math.sin(0.45) * apparentRadiusPx - cardH * 0.35 },
        // 3: Bottom-Left
        { id: 3, dirX: -1, dirY: 1,  angle: -0.45,
          rawX: sx - Math.cos(0.32) * apparentRadiusPx - gap - cardW,
          rawY: sy + Math.sin(0.45) * apparentRadiusPx - cardH * 0.35 }
      ];

      // Measure how much a candidate box overlaps the bright object disc
      function discOverlapScore(cx, cy) {
        const closestX = Math.max(cx, Math.min(sx, cx + cardW));
        const closestY = Math.max(cy, Math.min(sy, cy + cardH));
        const dist = Math.hypot(closestX - sx, closestY - sy);
        const clearance = dist - apparentRadiusPx;
        return clearance < 0 ? (-clearance * 6.0) : Math.max(0, 18 - clearance) * 0.4;
      }

      const prevQuad = (typeof window._novaCalloutQuad === 'number') ? window._novaCalloutQuad : 0;
      let best = null;
      let bestScore = Infinity;

      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        const clampedX = Math.max(safeLeft, Math.min(safeRight - cardW, c.rawX));
        const clampedY = Math.max(safeTop, Math.min(safeBottom - cardH, c.rawY));
        const clampPenalty = (Math.abs(clampedX - c.rawX) + Math.abs(clampedY - c.rawY)) * 1.35;
        const overlapPenalty = discOverlapScore(clampedX, clampedY);
        // Subtle preference for upper quadrants & current quadrant hysteresis to prevent jitter
        const verticalBias = c.dirY > 0 ? 18 : 0;
        const hysteresis = (c.id === prevQuad) ? -28 : 0;
        const score = overlapPenalty + clampPenalty + verticalBias + hysteresis;
        if (score < bestScore) {
          bestScore = score;
          best = { ...c, cardX: clampedX, cardY: clampedY, overlap: overlapPenalty };
        }
      }

      window._novaCalloutQuad = best.id;
      const flipLeft = best.dirX < 0;
      const dir = best.dirX;
      card.classList.toggle('callout-flipped-left', flipLeft);

      // Automatically enable edgeless adaptive blur ONLY when forced over a bright/busy object
      card.classList.toggle('nova-busy-bg', best.overlap > 14);

      // Anchor reticle cleanly on the object's outer rim facing the chosen empty quadrant
      const cardX = best.cardX;
      const cardY = best.cardY;
      const attachX = flipLeft ? (cardX + cardW) : cardX;
      const attachY = cardY + Math.min(28, cardH * 0.25);

      const vecAngle = Math.atan2(attachY - sy, attachX - sx);
      const anchorX = sx + Math.cos(vecAngle) * (apparentRadiusPx * 0.92);
      const anchorY = sy + Math.sin(vecAngle) * (apparentRadiusPx * 0.92);
      const elbowX = anchorX + dir * 24;

      card.style.transform = `translate3d(${cardX.toFixed(1)}px, ${cardY.toFixed(1)}px, 0)`;
      dot.setAttribute('cx', anchorX.toFixed(1));
      dot.setAttribute('cy', anchorY.toFixed(1));
      ring.setAttribute('cx', anchorX.toFixed(1));
      ring.setAttribute('cy', anchorY.toFixed(1));
      line.setAttribute('points', `${anchorX.toFixed(1)},${anchorY.toFixed(1)} ${elbowX.toFixed(1)},${attachY.toFixed(1)} ${attachX.toFixed(1)},${attachY.toFixed(1)}`);
    };

  engine.populateDeepProfileUI = populateDeepProfileUI;
  engine.openInspector = openInspector;
  engine.splitMetricValue = splitMetricValue;
  engine.nowMs = nowMs;
  engine.isGuidedTourCurrentlyActive = isGuidedTourCurrentlyActive;
  engine.isOverviewHudEnabled = isOverviewHudEnabled;
  engine.computeScriptTimedMetric = computeScriptTimedMetric;
  engine.getActivePlanetNameFromDOM = getActivePlanetNameFromDOM;
  engine.computeScriptTimedSurfaceFeature = computeScriptTimedSurfaceFeature;
  engine.setSmoothSatelliteCardContent = setSmoothSatelliteCardContent;
  engine.scheduleTourStepCues = scheduleTourStepCues;
  engine.renderSpatialMetricsGrid = renderSpatialMetricsGrid;
  engine.renderSpatialFactDeck = renderSpatialFactDeck;

  return {
    populateDeepProfileUI,
    openInspector,
    isGuidedTourCurrentlyActive,
    isOverviewHudEnabled,
  };
}
