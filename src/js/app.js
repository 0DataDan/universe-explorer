// NOVA Core 3D Engine & Observatory Entry Point
import * as THREE from 'three';
import TWEEN from './tween-setup.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ASTROPHYSICAL_ARCHIVE, TIER_INTROS } from './data/archive.js';
import { PRIMARY_CELESTIAL_NAMES } from './data/registries.js';
import { initCosmicTour } from './tour.js';
import { initDeepLinks } from './deeplink.js';
import { resolveCatalogReady, setActiveTarget } from './state.js';
import { initScaleCompare } from './compare.js';
import { initAndStepNovaDepthEngine } from './depth-engine.js';
import { buildVolumetricOortCloud, buildNASAHubbleCosmicWeb, buildDelicateAuroraCMB, updateCMBThermalAcoustics } from './cosmos.js';
import { createAnimatedSunMaterial, createAnimatedCoronaLayer } from './shaders/sun.js';
import { createSceneFactory } from './scene-factory.js';
import { createSpatialHud } from './spatial-hud.js';
import { createCameraController } from './camera-controller.js';
import { initPerfAndMobileGuard } from './perf-guard.js';
import { initTelemetry } from './telemetry.js';
import { buildCompanionMoons, updateCompanionMoons } from './companion-moons.js';

// Shared observatory engine state & cross-module registries
const engine = {
  scene: undefined,
  camera: undefined,
  renderer: undefined,
  controls: undefined,
  raycaster: undefined,
  mouse: undefined,
  catalog: [],
  celestialObjects: [],
  orbitingPlanets: [],
  earthMeshRef: null,
  moonMeshRef: null,
  moonOrbitRingRef: null,
  moonOrbitAngle: 0.8,
  isFlyingToTarget: false,
  lastTrackedTargetPos: new THREE.Vector3(),
  filamentFlowParticles: [],
  rotatableObjects: [],
  milkyWayGroup: undefined,
  andromedaGroup: undefined,
  triangulumGroup: undefined,
  cosmicWebGroup: undefined,
  cmbSphere: undefined,
  cmbColorsAttribute: undefined,
  cmbMaterial: undefined,
  celestialSkyboxGroup: undefined,
  asteroidBelt: undefined,
  oortCloudGroup: undefined,
  crabPulsarBeams: undefined,
  sunMeshRef: null,
  sagAGroup: null,
  sagAAccretionDisk: null,
  sagAPlasmaFlares: [],
  ton618AccretionDisk: null,
  ton618PlasmaFlares: [],
  siriusBarycenterGroup: null,
  siriusAMesh: null,
  siriusBMesh: null,
  siriusBinaryAngle: 0,
  alphaCentauriGroup: null,
  alphaCenAMesh: null,
  alphaCenBMesh: null,
  proximaMesh: null,
  alphaCenBinaryAngle: 0,
  proximaOrbitAngle: 0,
  halleyOrbitObj: null,
  oumuamuaOrbitObj: null,
  cenAJetGroup: null,
  cenAPlasmaKnots: [],
  andromedaBasePos: new THREE.Vector3(380, 105, -255),
  andromedaApproachDistance: 0.0,
  andromedaApproachDir: new THREE.Vector3(-240, -65, 160).normalize(),
  activeTarget: null,
  activeTargetMesh: null,
  manualTierLock: 0,
  isUserDraggingSlider: false,
  isCosmicWebVisible: true,
  isOrbitPaused: false,
  areLabelsVisible: true,
  isScreensaverActive: false,
  MINOR_CELESTIAL_LABEL_IDS: new Set([
      "moon", "ceres", "oumuamua", "halley-comet", "sedna",
      "toliman", "proxima-centauri", "sirius-b"
    ]),
  celestialLabelEntries: [],
  celestialLabelById: new Map(),
  hoveredCelestialMesh: null,
  _labelWorldPos: new THREE.Vector3(),
  _labelProjVec: new THREE.Vector3(),
  scaleSlider: document.getElementById('scale-slider'),
  odoMetric: document.getElementById('odo-metric'),
  odoDist: document.getElementById('odo-dist'),
  odoTier: document.getElementById('odo-tier'),
  resetAnimTimeout: null,
  UNIFIED_TOGGLE_ACTIVE_CLASS: "relative w-[25px] h-[25px] rounded-full flex items-center justify-center transition-transform duration-300 transform hover:scale-110 shrink-0 cursor-pointer p-0 bg-transparent border-0 shadow-none outline-none",
  UNIFIED_TOGGLE_INACTIVE_CLASS: "relative w-[25px] h-[25px] rounded-full flex items-center justify-center transition-transform duration-300 transform hover:scale-110 shrink-0 cursor-pointer p-0 bg-transparent border-0 shadow-none outline-none",
  isZenMode: false,
  isSidebarUserHidden: true,
  isOverviewToggleActive: false,
  isPlanetOverviewEnabled: true,
  mapKeyHoverTimer: null,
  _spatialWorldPos: new THREE.Vector3(),
  _spatialProjVec: new THREE.Vector3(),
  isTierMenuOpen: false,
  isDraggingSlider: false,
  minZoomDist: 4.0,
  maxZoomDist: 22000.0,
  isTourActive: false,
};


Object.defineProperty(window, "isFlyingToTarget", {
  get() { return engine.isFlyingToTarget; },
  set(v) { engine.isFlyingToTarget = Boolean(v); },
  configurable: true
});

// Wire cohesive observatory subsystems
const sceneFactory = createSceneFactory(engine);
const spatialHud = createSpatialHud(engine);
const cameraController = createCameraController(engine);

function cleanAstrophysicalText(txt) {
      if (!txt) return "";
      // Remove scale regime parentheticals and percentage/composition brackets if redundant
      return txt
        .replace(/\s*\(scale regime [^\)]+\)/gi, "")
        .replace(/\s*\(scale order [^\)]+\)/gi, "")
        .replace(/\s*\(approx\.\s*[^\)]+\)/gi, "")
        .replace(/\s{2,}/g, " ")
        .trim();
    }

Object.defineProperty(window, "activeTarget", {
      get() { return engine.activeTarget; },
      set(val) { engine.activeTarget = val; },
      configurable: true
    });

Object.defineProperty(window, "activeTargetMesh", {
      get() { return engine.activeTargetMesh; },
      set(val) { engine.activeTargetMesh = val; },
      configurable: true
    });

if (typeof engine.lastTrackedTargetPos !== 'undefined') engine.lastTrackedTargetPos.set(0, 0, 0);

window._finishNovaPreloader = () => {
      if (!document.documentElement.classList.contains("is-preloading") || window._novaPreloadFinishing) return;
      window._novaPreloadFinishing = true;
      requestAnimationFrame(() => {
        setTimeout(() => {
          document.documentElement.classList.add("is-preloading-fadeout");
          setTimeout(() => {
            document.documentElement.classList.remove("is-preloading", "is-preloading-fadeout");
            if (document.documentElement.classList.contains("is-booting")) document.documentElement.classList.add("nova-reveal-wordmark");
          }, 600);
        }, 350);
      });
    };

function init() {
      engine.scene = new THREE.Scene();
      engine.scene.background = new THREE.Color(0x000000);

      engine.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.005, 95000);
      engine.camera.position.set(0, 22.5, 32);

      engine.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
        logarithmicDepthBuffer: true
      });
      engine.renderer.setClearColor(0x000000, 1.0);
      engine.renderer.setSize(window.innerWidth, window.innerHeight);
      engine.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      document.body.appendChild(engine.renderer.domElement);

      engine.controls = new OrbitControls(engine.camera, engine.renderer.domElement);
      engine.controls.enableDamping = true;
      engine.controls.dampingFactor = 0.05;
      engine.controls.maxDistance = 42000;
      engine.controls.minDistance = 0.08;
      engine.controls.zoomSpeed = -1.15;
      window.camera = engine.camera;
      window.controls = engine.controls;
      window.renderer = engine.renderer;
      engine._perfGuard = initPerfAndMobileGuard(engine);
      initTelemetry();

      engine.raycaster = new THREE.Raycaster();
      engine.mouse = new THREE.Vector2();

      const _buildSteps = [
        () => engine.buildUniformCelestialSkybox(),
        () => { ({ cosmicWebGroup: engine.cosmicWebGroup, filamentFlowParticles: engine.filamentFlowParticles } = buildNASAHubbleCosmicWeb(engine.scene, engine.createRoundParticleTexture, engine.isCosmicWebVisible)); },
        () => { ({ cmbSphere: engine.cmbSphere, cmbMaterial: engine.cmbMaterial, cmbColorsAttribute: engine.cmbColorsAttribute } = buildDelicateAuroraCMB(engine.scene)); },
        () => engine.buildAsteroidBelt(),
        () => { engine.oortCloudGroup = buildVolumetricOortCloud(engine.scene, engine.createRoundParticleTexture); }
      ];
      if (document.documentElement.classList.contains("is-booting") && localStorage.getItem("hasBootedSession") !== "true") {
        let _idx = 0;
        // Hold all 5 heavy background builders off the boot screen for locked 60fps cursor
        window._flushNova3DBuilders = () => {
          while (_idx < _buildSteps.length) _buildSteps[_idx++]();
        };
      } else {
        _buildSteps.forEach((fn) => fn());
      }

      engine.scaleSlider.addEventListener('pointerdown', () => { engine.isUserDraggingSlider = true; });
      window.addEventListener('pointerup', () => { engine.isUserDraggingSlider = false; });
      engine.scaleSlider.addEventListener('input', (e) => engine.onScaleSliderInput(e.target.value));

      window.addEventListener('resize', engine.onWindowResize);
      window.addEventListener('pointermove', onPointerMove);
      let _novaDownX = 0, _novaDownY = 0, _novaDownTime = 0;
      window.addEventListener('pointerdown', (e) => {
        _novaDownX = e.clientX;
        _novaDownY = e.clientY;
        _novaDownTime = performance.now();
      });
      window.addEventListener('pointerup', (e) => {
        const dist = Math.hypot(e.clientX - _novaDownX, e.clientY - _novaDownY);
        const dt = performance.now() - _novaDownTime;
        // Only trigger object select / fly-to on a genuine click, never on a drag-to-orbit
        if (dist < 6 && dt < 450) {
          onPointerDown(e);
        }
      });

      animate(0);
    }

window.toggleCosmicWeb = function() {
      engine.isCosmicWebVisible = !engine.isCosmicWebVisible;
      const btn = document.getElementById("btn-cosmic-web");
      const svg = document.getElementById("cosmic-web-svg");
      const pulse = document.getElementById("web-electric-pulse");

      if (engine.isCosmicWebVisible) {
        if (btn) btn.className = "relative w-8 h-8 rounded-full bg-cyan-950/65 border border-cyan-300/90 hover:border-white flex items-center justify-center text-white transition duration-300 transform hover:scale-110 shrink-0 cursor-pointer shadow-[0_0_12px_rgba(34,211,238,0.5),3px_-3px_10px_rgba(244,114,182,0.45),-3px_3px_10px_rgba(232,121,249,0.35),inset_0_0_8px_rgba(240,171,252,0.28)]";
        if (svg) svg.className.baseVal = "w-5 h-5 text-white transition-all duration-300 overflow-visible";
        if (pulse) pulse.classList.remove("hidden");
      } else {
        if (btn) btn.className = engine.UNIFIED_TOGGLE_INACTIVE_CLASS;
        if (svg) svg.className.baseVal = "w-5 h-5 text-slate-400 transition-all duration-300 overflow-visible opacity-70";
        if (pulse) pulse.classList.add("hidden");
      }

      if (engine.cosmicWebGroup) {
        engine.cosmicWebGroup.visible = engine.isCosmicWebVisible;
        if (engine.isCosmicWebVisible) {
          const camDist = engine.camera.position.distanceTo(engine.controls.target);
          const webOpacityFactor = Math.max(0.2, 1.0 - Math.min(1.0, (camDist - 600) / 4500));
          engine.cosmicWebGroup.traverse(child => {
            if (child.material) {
              child.material.transparent = true;
              if (child === engine.cosmicWebGroup && child.userData.baseOpacity) {
                child.material.opacity = child.userData.baseOpacity * webOpacityFactor;
              } else if (!child.userData.baseOpacity) {
                child.userData.baseOpacity = child.material.opacity || 0.6;
                child.material.opacity = child.userData.baseOpacity * webOpacityFactor;
              }
            }
          });
        }
      }
    };

window.toggleOrbitPause = function() {
      engine.isOrbitPaused = !engine.isOrbitPaused;
      const btn = document.getElementById("btn-orbits");
      const svg = document.getElementById("orbit-spinner-svg");
      const dot = document.getElementById("orbit-core-dot");
      if (btn && svg && dot) {
        if (!engine.isOrbitPaused) {
          btn.className = engine.UNIFIED_TOGGLE_ACTIVE_CLASS;
          svg.classList.remove("orbit-paused", "text-cyan-300/50", "text-amber-400/70", "text-slate-400");
          svg.classList.add("text-cyan-300");
          dot.className = "absolute w-1.5 h-1.5 rounded-full bg-cyan-300 shadow-[0_0_6px_#22d3ee] transition-all duration-300";
        } else {
          btn.className = engine.UNIFIED_TOGGLE_INACTIVE_CLASS;
          svg.classList.remove("text-cyan-300", "text-amber-400/70");
          svg.classList.add("orbit-paused", "text-slate-400");
          dot.className = "absolute w-1.5 h-1.5 rounded-full bg-slate-400 transition-all duration-300";
        }
      }
    };

window.toggleOrbits = window.toggleOrbitPause;

window.toggleLabels = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      engine.areLabelsVisible = !engine.areLabelsVisible;
      const layer = document.getElementById("celestial-labels-layer");
      const btn = document.getElementById("btn-toggle-labels");
      if (layer) {
        layer.style.display = engine.areLabelsVisible ? "block" : "none";
      }
      const callout = document.getElementById("labels-exterior-callout");
      const iconSvg = document.getElementById("labels-toggle-icon");
      if (btn) {
        if (engine.areLabelsVisible) {
          btn.title = "Toggle Celestial Name Labels On / Off";
          btn.className = "relative w-8 h-8 rounded-full bg-cyan-950/65 border border-cyan-300/90 hover:border-white flex items-center justify-center text-cyan-200 hover:text-white transition duration-300 transform hover:scale-110 shrink-0 cursor-pointer shadow-[0_0_14px_rgba(34,211,238,0.55),inset_0_0_8px_rgba(34,211,238,0.3)] overflow-visible";
          if (iconSvg) iconSvg.className.baseVal = "w-full h-full overflow-visible text-cyan-300 drop-shadow-[0_0_5px_rgba(34,211,238,0.85)]";
          if (callout) callout.style.opacity = "1";
        } else {
          btn.title = "Show Celestial Name Labels";
          btn.className = engine.UNIFIED_TOGGLE_INACTIVE_CLASS + " overflow-visible";
          if (iconSvg) iconSvg.className.baseVal = "w-full h-full overflow-visible text-slate-400";
          if (callout) callout.style.opacity = "0.35";
        }
      }
    };

Object.defineProperty(window, "isPlanetOverviewEnabled", {
      get() { return engine.isPlanetOverviewEnabled; },
      set(val) { engine.isPlanetOverviewEnabled = Boolean(val); },
      configurable: true
    });

window.openMapKey = function() {
      if (engine.mapKeyHoverTimer) {
        clearTimeout(engine.mapKeyHoverTimer);
        engine.mapKeyHoverTimer = null;
      }
      const drawer = document.getElementById("map-key-drawer");
      const summonBtn = document.getElementById("map-key-summon-btn");
      if (!drawer) return;
      drawer.classList.remove("translate-x-[300px]");
      if (summonBtn) summonBtn.classList.add("translate-x-20", "opacity-0", "pointer-events-none");
    };

window.closeMapKey = function() {
      if (engine.mapKeyHoverTimer) {
        clearTimeout(engine.mapKeyHoverTimer);
        engine.mapKeyHoverTimer = null;
      }
      const drawer = document.getElementById("map-key-drawer");
      const summonBtn = document.getElementById("map-key-summon-btn");
      if (!drawer) return;
      drawer.classList.add("translate-x-[300px]");
      if (summonBtn) summonBtn.classList.remove("translate-x-20", "opacity-0", "pointer-events-none");
    };

window.scheduleCloseMapKey = function(delayMs = 400) {
      if (engine.mapKeyHoverTimer) clearTimeout(engine.mapKeyHoverTimer);
      engine.mapKeyHoverTimer = setTimeout(() => {
        window.closeMapKey();
      }, delayMs);
    };

window.toggleMapKey = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const drawer = document.getElementById("map-key-drawer");
      if (!drawer) return;
      const isHidden = drawer.classList.contains("translate-x-[300px]");
      if (isHidden) {
        window.openMapKey();
      } else {
        window.closeMapKey();
      }
    };

window.togglePlanetOverview = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      engine.isPlanetOverviewEnabled = !engine.isPlanetOverviewEnabled;
      if (!engine.isPlanetOverviewEnabled) {
        window.dismissSpatialCallout();
      } else if (engine.activeTargetMesh && engine.activeTarget) {
        window._spatialCalloutDismissedForMesh = null;
        if (typeof window.populateSpatialCallout === 'function') {
          window.populateSpatialCallout(engine.activeTarget);
        }
      }
      updateSidebarToggleStyle();
      const _infoBtnEl = document.getElementById("btn-toggle-sidebar");
      if (_infoBtnEl) _infoBtnEl.setAttribute("data-nova-active", engine.isPlanetOverviewEnabled ? "true" : "false");
    };

window.switchInspectorTab = function(tabName) {
      const tabs = ["overview", "telemetry", "ask"];
      tabs.forEach(t => {
        const panel = document.getElementById(`inspector-tab-${t}`);
        const btn = document.getElementById(`tab-btn-${t}`);
        if (panel) {
          if (t === tabName) panel.classList.remove("hidden");
          else panel.classList.add("hidden");
        }
        if (btn) {
          if (t === tabName) {
            btn.className = "py-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 font-semibold transition cursor-pointer";
          } else {
            btn.className = "py-1.5 rounded-lg text-slate-400 hover:text-slate-200 border border-transparent transition cursor-pointer";
          }
        }
      });
    };

function updateSidebarToggleStyle() {
      const isVisible = engine.isPlanetOverviewEnabled;
      engine.isOverviewToggleActive = isVisible;

      const sbArcTop = document.getElementById("sb-arc-top");
      const sbArcBot = document.getElementById("sb-arc-bot");
      const sbClipRect = document.getElementById("sb-bg-clip-rect");
      const sbInnerBar = document.getElementById("sb-inner-bar");
      const sidebarBtn = document.getElementById("btn-toggle-sidebar");

      if (sidebarBtn) {
        sidebarBtn.setAttribute(
          "aria-label",
          isVisible ? "Disable Planet Overview Panels (Shortcut: I)" : "Enable Planet Overview Panels (Shortcut: I)"
        );
        sidebarBtn.setAttribute(
          "title",
          isVisible ? "Disable Planet Overview Panels (Shortcut: I)" : "Enable Planet Overview Panels (Shortcut: I)"
        );
        sidebarBtn.className = "relative w-8 h-8 rounded-full flex items-center justify-center transition duration-300 transform hover:scale-110 shrink-0 cursor-pointer p-0 bg-transparent border-0 " + (isVisible ? "shadow-[0_0_12px_rgba(34,211,238,0.35)]" : "shadow-[0_0_8px_rgba(34,211,238,0.15)]");
      }
      if (sbArcTop && sbArcBot && sbClipRect && sbInnerBar) {
        if (isVisible) {
          // TabToggleOn.png state: cyan arcs slide left from both top & bottom to form left half-circle (12 o'clock to 6 o'clock via 9 o'clock)
          sbArcTop.setAttribute("stroke-dasharray", "50 100");
          sbArcTop.setAttribute("stroke-dashoffset", "-50");
          sbArcBot.setAttribute("stroke-dasharray", "50 100");
          sbArcBot.setAttribute("stroke-dashoffset", "-50");
          sbClipRect.setAttribute("width", "16");
          sbInnerBar.style.opacity = "1";
          sbInnerBar.style.transform = "translateX(0px) scaleY(1)";
        } else {
          // TabToggleOff.png state: cyan arcs slide back to right edge
          sbArcTop.setAttribute("stroke-dasharray", "22 100");
          sbArcTop.setAttribute("stroke-dashoffset", "0");
          sbArcBot.setAttribute("stroke-dasharray", "22 100");
          sbArcBot.setAttribute("stroke-dashoffset", "0");
          sbClipRect.setAttribute("width", "0");
          sbInnerBar.style.opacity = "0";
          sbInnerBar.style.transform = "translateX(6px) scaleY(0.75)";
        }
      }
    }

window.toggleSidebarDrawerTab = window.togglePlanetOverview;

window.toggleSidebarVisibility = window.togglePlanetOverview;

function applyZenUI(zen, keepSidebarForTour = false) {
      engine.isZenMode = zen;
      const headerEl = document.querySelector("header");
      const odoGroup = document.getElementById("odometer-group");
      const inspector = document.getElementById("inspector");
      const bottomHud = document.getElementById("bottom-hud");
      const outerRing = document.getElementById("fullscreen-outer-ring");
      const bgClipRect = document.getElementById("fullscreen-bg-clip-rect");
      const innerDot = document.getElementById("fullscreen-inner-dot");
      const fsBtn = document.getElementById("btn-fullscreen-zen");

      if (zen) {
        if (headerEl) headerEl.classList.add("hidden");
        if (odoGroup) odoGroup.classList.add("hidden");
        if (inspector && !keepSidebarForTour && !engine.isTourActive) {
          inspector.classList.add("translate-x-[430px]");
        }
        if (bottomHud) {
          bottomHud.classList.remove("left-4", "right-4", "justify-between", "space-x-4", "space-x-6");
          bottomHud.classList.add("left-1/2", "-translate-x-1/2", "w-auto");
        }
        if (outerRing) {
          outerRing.setAttribute("stroke-dasharray", "100 100");
          outerRing.setAttribute("stroke-dashoffset", "0");
        }
        if (bgClipRect) {
          bgClipRect.setAttribute("height", "32");
        }
        if (innerDot) {
          innerDot.setAttribute("fill", "#1cb5d8");
        }
        if (fsBtn) {
          fsBtn.title = "Return to Standard Mode";
          fsBtn.className = "relative w-8 h-8 rounded-full flex items-center justify-center transition duration-300 transform hover:scale-110 shrink-0 cursor-pointer p-0 bg-transparent border-0 shadow-[0_0_12px_rgba(34,211,238,0.28)]";
        }
      } else {
        if (headerEl) headerEl.classList.remove("hidden");
        if (odoGroup) odoGroup.classList.remove("hidden");
        if (bottomHud) {
          bottomHud.classList.add("left-1/2", "-translate-x-1/2");
          bottomHud.classList.remove("left-4", "right-4", "justify-between", "space-x-4", "space-x-6");
        }
        if (outerRing) {
          outerRing.setAttribute("stroke-dasharray", "50 100");
          outerRing.setAttribute("stroke-dashoffset", "-25");
        }
        if (bgClipRect) {
          bgClipRect.setAttribute("height", "16");
        }
        if (innerDot) {
          innerDot.setAttribute("fill", "#293548");
        }
        if (fsBtn) {
          fsBtn.title = "Enter Fullscreen Mode";
          fsBtn.className = "relative w-8 h-8 rounded-full flex items-center justify-center transition duration-300 transform hover:scale-110 shrink-0 cursor-pointer p-0 bg-transparent border-0";
        }
      }
      updateSidebarToggleStyle();
    }

window.toggleFullscreenZen = function() {
      const nextZen = !engine.isZenMode;
      applyZenUI(nextZen);
      if (nextZen && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (!nextZen && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    };

document.addEventListener("fullscreenchange", () => {
      applyZenUI(!!document.fullscreenElement);
    });

async function fetchCatalog() {
      try {
        const res = await fetch('./catalog.json');
        engine.catalog = (await res.json()).filter(item => item.id !== 'voyager-1');
        engine.renderCatalogNodes(() => {
          resolveCatalogReady();
          initDeepLinks({ get celestialObjects() { return engine.celestialObjects; }, filterTier: window.filterTier, novaSlewToMesh: window.novaSlewToMesh });
          initScaleCompare({ celestialObjects: engine.celestialObjects, getActiveTarget: () => engine.activeTarget });
        });
      } catch (err) {
        console.error("Failed to fetch catalog:", err);
      }
    }

function getPrimaryCelestialName(data) {
      if (!data) return "";
      const id = (data.id || "").toLowerCase();
      if (PRIMARY_CELESTIAL_NAMES[id]) return PRIMARY_CELESTIAL_NAMES[id];
      const raw = data.name || data.title || "";
      return raw
        .replace(/\s*\([^)]*\)/g, "")
        .replace(/\s*&\s*Pulsar/gi, "")
        .replace(/^(?:The\s+|\d+\s+|\d+[A-Z]\/)/i, "")
        .trim()
        .toUpperCase();
    }

function buildCelestialObjectLabels() {
      const layer = document.getElementById("celestial-labels-layer");
      if (!layer) return;
      layer.innerHTML = "";
      engine.celestialLabelEntries = [];
      engine.celestialLabelById.clear();

      engine.celestialObjects.forEach((mesh) => {
        if (!mesh || !mesh.userData) return;
        const data = mesh.userData;
        const primaryName = getPrimaryCelestialName(data);
        if (!primaryName) return;

        const id = (data.id || "").toLowerCase();
        const el = document.createElement("div");
        el.className = engine.MINOR_CELESTIAL_LABEL_IDS.has(id)
          ? "celestial-label celestial-label--minor"
          : "celestial-label";
        el.style.display = "none";
        el.textContent = primaryName;
        el.dataset.objectId = id;

        el.addEventListener("pointerenter", () => {
          engine.hoveredCelestialMesh = mesh;
        });
        el.addEventListener("pointerleave", () => {
          if (engine.hoveredCelestialMesh === mesh) engine.hoveredCelestialMesh = null;
        });
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          engine.activeTargetMesh = mesh;
          if (engine.isPlanetOverviewEnabled) {
            engine.openInspector(data);
          } else {
            engine.activeTarget = data;
            window.dismissSpatialCallout();
          }
          window.smoothFlyToTarget();
        });

        layer.appendChild(el);
        const entry = {
          mesh: mesh,
          data: data,
          id: id,
          tier: Number(data.tier) || 1,
          el: el,
          visible: false,
          sx: 0,
          sy: 0,
          offsetX: 10,
          alpha: 1
        };
        engine.celestialLabelEntries.push(entry);
        engine.celestialLabelById.set(id, entry);
      });
      buildCompanionMoons(engine);
    }

function updateCelestialLabels(camDist) {
      if (engine.isScreensaverActive) return;
      engine.scene.updateMatrixWorld();

      // === 60FPS 3D-TO-2D SPATIAL HUD CALLOUT PROJECTION (Independent of LABELS toggle) ===
      if (typeof window.updateSpatialCalloutPosition === "function") {
        window.updateSpatialCalloutPosition();
      }

      if (!engine.areLabelsVisible || !engine.celestialLabelEntries.length) return;

      const halfW = window.innerWidth * 0.5;
      const halfH = window.innerHeight * 0.5;
      const fovTan = Math.tan(THREE.MathUtils.degToRad(engine.camera.fov) * 0.5);

      for (let i = 0; i < engine.celestialLabelEntries.length; i++) {
        const entry = engine.celestialLabelEntries[i];
        const mesh = entry.mesh;

        if (!isNodeVisible(mesh)) {
          if (entry.visible) {
            entry.el.style.display = "none";
            entry.visible = false;
          }
          continue;
        }

        mesh.getWorldPosition(engine._labelWorldPos);
        engine._labelProjVec.copy(engine._labelWorldPos).project(engine.camera);

        // Hide if behind the camera or outside screen bounds
        if (
          engine._labelProjVec.z > 1.0 ||
          engine._labelProjVec.z < -1.0 ||
          engine._labelProjVec.x < -1.06 ||
          engine._labelProjVec.x > 1.06 ||
          engine._labelProjVec.y < -1.06 ||
          engine._labelProjVec.y > 1.06
        ) {
          if (entry.visible) {
            entry.el.style.display = "none";
            entry.visible = false;
          }
          continue;
        }

        const distToCam = engine.camera.position.distanceTo(engine._labelWorldPos);
        const isFocusedOrHovered = (mesh !== engine.sunMeshRef) && (engine.activeTargetMesh === mesh || engine.hoveredCelestialMesh === mesh);

        // Compute scale-aware opacity so labels remain clean and uncluttered across zoom regimes
        let alpha = 0.9;
        if (engine.manualTierLock !== 0) {
          alpha = 0.92;
        } else if (entry.tier === 1) {
          if (entry.id === "sun") {
            alpha = camDist > 550 ? Math.max(0.0, 0.95 * (1.0 - (camDist - 550) / 550)) : 0.95;
          } else if (camDist <= 145) {
            alpha = 0.9;
          } else if (camDist < 235) {
            alpha = 0.9 * (1.0 - (camDist - 145) / 90.0);
          } else {
            alpha = 0.0;
          }
        } else if (entry.id === "toliman" || entry.id === "proxima-centauri" || entry.id === "sirius-b") {
          if (distToCam <= 230) {
            alpha = 0.85;
          } else if (distToCam < 340) {
            alpha = 0.85 * (1.0 - (distToCam - 230) / 110.0);
          } else {
            alpha = 0.0;
          }
        } else {
          // Tier 2, 3, 4 primary objects: band-pass depth fading so inner tiers clear as you pull out
          if (entry.tier === 2) {
            const fadeIn = THREE.MathUtils.clamp((camDist - 115) / 95, 0.0, 1.0);
            const fadeOut = THREE.MathUtils.clamp(1.0 - (camDist - 950) / 700, 0.0, 1.0);
            alpha = fadeIn * fadeOut * 0.85;
          } else if (entry.tier === 3) {
            const fadeIn = THREE.MathUtils.clamp((camDist - 310) / 190, 0.0, 1.0);
            const fadeOut = THREE.MathUtils.clamp(1.0 - (camDist - 2600) / 1600, 0.0, 1.0);
            alpha = fadeIn * fadeOut * 0.88;
          } else {
            const fadeIn = THREE.MathUtils.clamp((camDist - 900) / 700, 0.0, 1.0);
            alpha = fadeIn * 0.90;
          }
        }

        if (isFocusedOrHovered) {
          alpha = 1.0;
        }

        if (alpha <= 0.02) {
          if (entry.visible) {
            entry.el.style.display = "none";
            entry.visible = false;
          }
          continue;
        }

        const pxPerUnit = halfH / Math.max(0.1, fovTan * distToCam);
        const haloMult = (entry.data && typeof entry.data.haloMultiplier === "number") ? entry.data.haloMultiplier : 1.0;
        const apparentRadiusPx = (entry.data.size || 0.5) * haloMult * pxPerUnit;
        const maxLabelOffset = entry.id === "sun" ? 130 : (haloMult > 1.5 ? 84 : 42);
        entry.offsetX = Math.max(8, Math.min(maxLabelOffset, apparentRadiusPx + 10));
        entry.sx = (engine._labelProjVec.x * 0.5 + 0.5) * window.innerWidth;
        entry.sy = (-engine._labelProjVec.y * 0.5 + 0.5) * window.innerHeight;
        entry.alpha = alpha;

        if (!entry.visible) {
          entry.el.style.display = "block";
          entry.visible = true;
        }
        entry.el.classList.toggle("celestial-label--active", isFocusedOrHovered);
      }

      // Smoothly separate close orbital companion pairs (Earth/Moon, Alpha Centauri A/B, Sirius A/B) when passing at the same screen Y
      const companionPairs = [
        ["earth", "moon"],
        ["rigil-kentaurus", "toliman"],
        ["sirius", "sirius-b"]
      ];
      for (let p = 0; p < companionPairs.length; p++) {
        const primary = engine.celestialLabelById.get(companionPairs[p][0]);
        const companion = engine.celestialLabelById.get(companionPairs[p][1]);
        if (primary && companion && primary.visible && companion.visible) {
          const dx = Math.abs((companion.sx + companion.offsetX) - (primary.sx + primary.offsetX));
          const dy = Math.abs(companion.sy - primary.sy);
          if (dx < 76 && dy < 15) {
            const overlap = (1.0 - dx / 76.0) * (1.0 - dy / 15.0);
            primary.sy -= 5.5 * overlap;
            companion.sy += 6.5 * overlap;
          }
        }
      }

      // === POST-PROJECTION PRIORITY SCREEN-SPACE DECLUTTER ===
      const _focusTargetMesh = engine.hoveredCelestialMesh || engine.activeTargetMesh;
      const _activeVis = [];
      for (let i = 0; i < engine.celestialLabelEntries.length; i++) {
        const e = engine.celestialLabelEntries[i];
        if (e.visible && e.alpha > 0.02) _activeVis.push(e);
      }
      _activeVis.sort((a, b) => {
        const aFoc = (a.mesh === _focusTargetMesh) ? 1 : 0;
        const bFoc = (b.mesh === _focusTargetMesh) ? 1 : 0;
        if (aFoc !== bFoc) return bFoc - aFoc;
        if (Math.abs(b.alpha - a.alpha) > 0.15) return b.alpha - a.alpha;
        if (a.tier !== b.tier) return b.tier - a.tier;
        return ((b.data && b.data.size) || 0) - ((a.data && a.data.size) || 0);
      });
      const _placedBoxes = [];
      for (let i = 0; i < _activeVis.length; i++) {
        const e = _activeVis[i];
        const x1 = e.sx + e.offsetX - 4;
        const w = (e.el && e.el.offsetWidth) ? e.el.offsetWidth + 12 : 96;
        const x2 = x1 + w;
        const y1 = e.sy - 9;
        const y2 = e.sy + 9;
        let collides = false;
        if (e.mesh !== _focusTargetMesh) {
          for (let k = 0; k < _placedBoxes.length; k++) {
            const box = _placedBoxes[k];
            if (x1 < box.x2 && x2 > box.x1 && y1 < box.y2 && y2 > box.y1) {
              collides = true;
              break;
            }
          }
        }
        if (collides) {
          e.alpha = 0;
        } else {
          _placedBoxes.push({ x1, x2, y1, y2 });
        }
      }
      const _focusTargetId = (_focusTargetMesh && _focusTargetMesh.userData && _focusTargetMesh.userData.id)
        ? String(_focusTargetMesh.userData.id).toLowerCase()
        : "";
      const _hasPlanetFocus = Boolean(_focusTargetMesh && _focusTargetId && _focusTargetId !== "sun");

      for (let i = 0; i < engine.celestialLabelEntries.length; i++) {
        const entry = engine.celestialLabelEntries[i];
        if (!entry.visible) continue;
        const finalX = entry.sx + entry.offsetX;
        const finalY = entry.sy;
        const isEntryFocused = (entry.mesh === _focusTargetMesh);
        const isCalloutActiveOnMesh = Boolean(
          window._isSpatialCalloutVisible && engine.activeTargetMesh && entry.mesh === engine.activeTargetMesh
        );
        const occlusionVis = window._getScreenPointOcclusionFactor
          ? window._getScreenPointOcclusionFactor(entry.sx, entry.sy, finalX, finalY, entry.id, entry.mesh)
          : 1.0;

        const baseAlpha = _hasPlanetFocus
          ? (isEntryFocused ? 1.0 : entry.alpha * 0.52)
          : entry.alpha;

        const effectiveAlpha = isCalloutActiveOnMesh ? 0.0 : (baseAlpha * occlusionVis);
        entry.el.style.transform = `translate3d(${finalX.toFixed(1)}px, ${finalY.toFixed(1)}px, 0) translateY(-50%)`;
        entry.el.style.opacity = effectiveAlpha.toFixed(3);
        entry.el.style.pointerEvents = (isCalloutActiveOnMesh || effectiveAlpha < 0.15) ? "none" : "auto";
      }

      // Live Starlight Orbital Path Highlighting (Zero Cyan - Pure Optical Contrast + Smooth Proximity Fade)
      for (let i = 0; i < engine.celestialObjects.length; i++) {
        const mesh = engine.celestialObjects[i];
        if (!mesh || !mesh.userData || !mesh.userData.orbitLine) continue;
        const line = mesh.userData.orbitLine;
        line.frustumCulled = false;
        const mat = line.material;
        if (!mat) continue;

        mat.transparent = true;
        if (mat.userData === undefined) mat.userData = {};
        if (mat.userData.baseOpacity === undefined) mat.userData.baseOpacity = mat.opacity || 0.35;
        if (mat.userData.baseColorHex === undefined && mat.color) mat.userData.baseColorHex = mat.color.getHex();

        // Gently dissolve a body's orbit arc only when camera flies right down to its surface
        const bodySize = mesh.userData.size || 0.5;
        const distToBody = engine.camera.position.distanceTo(mesh.position);
        const proxFade = THREE.MathUtils.clamp((distToBody - bodySize * 1.6) / (bodySize * 3.8), 0.0, 1.0);

        const isMeshFocused = (mesh === _focusTargetMesh);
        let targetOpacity = mat.userData.baseOpacity;
        if (_hasPlanetFocus) {
          if (isMeshFocused) {
            mat.blending = THREE.AdditiveBlending;
            targetOpacity = 0.95 * proxFade;
            if (mat.color) mat.color.lerp(new THREE.Color(0xffffff), 0.15);
          } else {
            mat.blending = THREE.NormalBlending;
            targetOpacity = 0.12 * proxFade;
            if (mat.color && mat.userData.baseColorHex !== undefined) {
              mat.color.lerp(new THREE.Color(mat.userData.baseColorHex), 0.12);
            }
          }
        } else {
          mat.blending = THREE.NormalBlending;
          targetOpacity = mat.userData.baseOpacity * proxFade;
          if (mat.color && mat.userData.baseColorHex !== undefined) {
            mat.color.lerp(new THREE.Color(mat.userData.baseColorHex), 0.12);
          }
        }
        mat.opacity += (targetOpacity - mat.opacity) * 0.10;
      }
    }

function isNodeVisible(obj) {
      let cur = obj;
      while (cur) {
        if (cur.visible === false) return false;
        cur = cur.parent;
      }
      return true;
    }

function resolveTargetData(obj) {
      let cur = obj;
      while (cur) {
        if (cur.userData && cur.userData.id) {
          return { data: cur.userData, rootMesh: cur };
        }
        cur = cur.parent;
      }
      return null;
    }

function onPointerMove(event) {
      const bootOverlay = document.getElementById('nova-boot-overlay');
      if (document.documentElement.classList.contains('is-booting') || (bootOverlay && !bootOverlay.classList.contains('boot-completed') && bootOverlay.style.display !== 'none')) {
        engine.hoveredCelestialMesh = null;
        return;
      }
      // Do not strip hover if pointer is directly over a celestial label or interactive HUD element
      const overLabelOrHud = event.target && event.target.closest && event.target.closest('.celestial-label, button, a, input, select, [role="button"], .interactive, #nova-portal-o');
      if (overLabelOrHud) {
        document.body.classList.add('nova-cursor-hover');
        return;
      }

      const inspectorEl = document.getElementById('inspector');
      const isSidebarOpen = inspectorEl && !inspectorEl.classList.contains('translate-x-[430px]');
      const rightLimit = isSidebarOpen ? window.innerWidth - 410 : window.innerWidth;

      engine.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
      engine.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

      engine.raycaster.setFromCamera(engine.mouse, engine.camera);

      const visibleCandidates = engine.celestialObjects.filter(obj => isNodeVisible(obj));
      const intersects = engine.raycaster.intersectObjects(visibleCandidates, true);

      if (event.clientX < rightLimit) {
        for (let i = 0; i < intersects.length; i++) {
          const resolved = resolveTargetData(intersects[i].object);
          if (resolved && resolved.data && resolved.data.name) {
            engine.hoveredCelestialMesh = resolved.rootMesh;
            document.body.classList.add('nova-cursor-hover');
            return;
          }
        }

        // Screen-space proximity fallback so small/distant 3D bodies (Mercury, Ceres, Oumuamua, Uranus, stars) always highlight reliably
        let closestMesh = null;
        let closestDist = 18; // 18px screen hit radius around any visible object center
        const projVec = new THREE.Vector3();
        for (let i = 0; i < visibleCandidates.length; i++) {
          const obj = visibleCandidates[i];
          const resolved = resolveTargetData(obj);
          if (!resolved || !resolved.data || !resolved.data.name) continue;
          obj.getWorldPosition(projVec);
          projVec.project(engine.camera);
          if (projVec.z > -1 && projVec.z < 1) {
            const sx = (projVec.x * 0.5 + 0.5) * window.innerWidth;
            const sy = (-projVec.y * 0.5 + 0.5) * window.innerHeight;
            const d = Math.hypot(event.clientX - sx, event.clientY - sy);
            if (d < closestDist) {
              closestDist = d;
              closestMesh = resolved.rootMesh;
            }
          }
        }
        if (closestMesh) {
          engine.hoveredCelestialMesh = closestMesh;
          document.body.classList.add('nova-cursor-hover');
          return;
        }
      }

      engine.hoveredCelestialMesh = null;
      document.body.classList.remove('nova-cursor-hover');
    }

function onPointerDown(event) {
      const bootOverlay = document.getElementById('nova-boot-overlay');
      if (document.documentElement.classList.contains('is-booting') || (bootOverlay && !bootOverlay.classList.contains('boot-completed') && bootOverlay.style.display !== 'none')) return;
      if (event.target && event.target.closest && event.target.closest('#nova-boot-overlay, #nova-portal-o, header, footer, aside, #cosmic-tour-hud, button, input, .celestial-label')) return;
      const inspectorEl = document.getElementById('inspector');
      const isSidebarOpen = inspectorEl && !inspectorEl.classList.contains('translate-x-[430px]');
      if (event.clientY < 60 || (isSidebarOpen && event.clientX > window.innerWidth - 410)) return;

      engine.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
      engine.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

      engine.raycaster.setFromCamera(engine.mouse, engine.camera);

      const visibleCandidates = engine.celestialObjects.filter(obj => isNodeVisible(obj));
      const intersects = engine.raycaster.intersectObjects(visibleCandidates, true);

      for (let i = 0; i < intersects.length; i++) {
        const resolved = resolveTargetData(intersects[i].object);
        if (resolved && resolved.data && resolved.data.id) {
          engine.activeTargetMesh = resolved.rootMesh;
          if (engine.isPlanetOverviewEnabled) {
            engine.openInspector(resolved.data);
          } else {
            engine.activeTarget = resolved.data;
            window.dismissSpatialCallout();
          }
          window.smoothFlyToTarget();
          return;
        }
      }

      if (engine.hoveredCelestialMesh) {
        const resolved = resolveTargetData(engine.hoveredCelestialMesh);
        if (resolved && resolved.data && resolved.data.id) {
          engine.activeTargetMesh = resolved.rootMesh;
          if (engine.isPlanetOverviewEnabled) {
            engine.openInspector(resolved.data);
          } else {
            engine.activeTarget = resolved.data;
            window.dismissSpatialCallout();
          }
          window.smoothFlyToTarget();
        }
      }
    }

(function installStabilizedTourControls() {
      if (window._stabilizedTourInstalled) return;
      window._stabilizedTourInstalled = true;

      const origPerfNow = performance.now.bind(performance);
      const origDateNow = Date.now.bind(Date);
      let virtualPerf = origPerfNow();
      let lastRealPerf = origPerfNow();
      let virtualDate = origDateNow();
      let lastRealDate = origDateNow();

      window._realNow = function() {
        return origPerfNow();
      };

      // Freeze both performance.now() and Date.now() to 0% orbital drift when Guided Tour is settled on an object!
      // IMPORTANT: Keep 100% speed during the first 2.2s of a tour step so the camera fly-to tween finishes normally!
      function getSimTimeScale() {
        if (!window._isTourActiveCached) return 1.0;
        if (window._isZoomingSurfaceAnim) return 1.0;
        const elapsedSinceStep = (origPerfNow() - (window._tourBeatState.stepStartTime || 0)) / 1000.0;
        if (elapsedSinceStep < 2.3) return 1.0; // Allow camera fly-to animation to run at full speed
        return 0.0; // Freeze orbital motion once camera arrives at the tour stop so planet & camera stay 100% still!
      }

      Date.now = function() {
        const real = origDateNow();
        const dt = real - lastRealDate;
        lastRealDate = real;
        virtualDate += dt * getSimTimeScale();
        return Math.round(virtualDate);
      };

      // Prevent clicking on the 3D canvas object during the Guided Tour from triggering a new camera fly-to / orbit spin!
      window.addEventListener("pointerdown", function(e) {
        if (!window._isTourActiveCached) return;
        const t = e.target;
        if (t && t.tagName && t.tagName.toLowerCase() === "canvas") {
          window._canvasDownPos = { x: e.clientX, y: e.clientY };
        }
      }, true);

      window.addEventListener("click", function(e) {
        if (!window._isTourActiveCached) return;
        const t = e.target;
        if (t && t.tagName && t.tagName.toLowerCase() === "canvas") {
          const down = window._canvasDownPos || { x: e.clientX, y: e.clientY };
          const moveDist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
          // If it was a click (not a drag), block the raycaster click handler so the camera doesn't zoom/spin around the object!
          if (moveDist < 8) {
            e.stopPropagation();
            e.stopImmediatePropagation();
          }
        }
      }, true);

      window.addEventListener("mouseup", function(e) {
        if (!window._isTourActiveCached) return;
        const t = e.target;
        if (t && t.tagName && t.tagName.toLowerCase() === "canvas") {
          const down = window._canvasDownPos || { x: e.clientX, y: e.clientY };
          const moveDist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
          if (moveDist < 6) {
            // Prevent mouseup raycast re-focus during tour while keeping OrbitControls state clean
            e.stopPropagation();
          }
        }
      }, true);
    })();

(function startSelfContainedLoop() {
      function step() {
        requestAnimationFrame(step);
        if (window.updateSatelliteCourseHUDPositions) {
          window.updateSatelliteCourseHUDPositions();
        }
      }
      requestAnimationFrame(step);
    })();

function animate(time = performance.now()) {
      requestAnimationFrame(animate);
      if (
        document.documentElement.classList.contains("is-booting") &&
        !document.documentElement.classList.contains("is-wormhole-zooming")
      ) {
        window._novaBootWarmupFrames = (window._novaBootWarmupFrames || 0) + 1;
        if (window._novaBootWarmupFrames > 2) return;
      }
      TWEEN.update(time);

      const timeSec = time * 0.001;
      if (window.sunShaderUniforms) {
        window.sunShaderUniforms.uTime.value = timeSec;
      }
      if (engine.sunMeshRef && (!engine.sunMeshRef.material || engine.sunMeshRef.material.type !== 'ShaderMaterial') && typeof createAnimatedSunMaterial === 'function') {
        engine.sunMeshRef.material = createAnimatedSunMaterial();
        if (!engine.sunMeshRef.getObjectByName("sun-chromosphere-spicules")) {
          engine.sunMeshRef.add(createAnimatedCoronaLayer((engine.sunMeshRef.userData && engine.sunMeshRef.userData.size) ? engine.sunMeshRef.userData.size : 2.5));
        }
      }
      const camDist = engine.camera.position.distanceTo(engine.controls.target);
      engine.updateAdaptiveScale(camDist);

      if (engine.celestialSkyboxGroup) {
        engine.celestialSkyboxGroup.position.copy(engine.camera.position);
      }

      engine.rotatableObjects.forEach(obj => {
        if (obj.userData?.id !== 'earendel' && obj.name !== 'earendel') obj.rotation.y += (obj === engine.sunMeshRef) ? 0.0006 : 0.003;
      });

      if (engine.crabPulsarBeams) {
        engine.crabPulsarBeams.rotation.y += 0.045;
      }

      if (!engine.isOrbitPaused) {
        engine.orbitingPlanets.forEach(p => {
          p.angle -= p.speed;
          p.mesh.position.x = Math.cos(p.angle) * p.radius;
          p.mesh.position.z = Math.sin(p.angle) * p.radius;
        });

        if (engine.ton618AccretionDisk) {
          engine.ton618AccretionDisk.rotation.z += 0.018;
          if (engine.ton618AccretionDisk.children && engine.ton618AccretionDisk.children[0]) {
            engine.ton618AccretionDisk.children[0].rotation.z -= 0.007; // Differential shear between inner & outer plasma layers
          }
        }
        // Live Keplerian orbital acceleration for black hole gravitational star-swarms
        [window._ton618Swarm, window._sagASwarm].forEach((swarm) => {
          if (!swarm || !swarm.userData || !swarm.userData.swarmMeta) return;
          const posAttr = swarm.geometry.attributes.position;
          const arr = posAttr.array;
          const meta = swarm.userData.swarmMeta;
          for (let k = 0; k < meta.length; k++) {
            const m = meta[k];
            m.ang += m.speed;
            arr[k * 3]     = Math.cos(m.ang) * m.rad;
            arr[k * 3 + 1] = Math.sin(m.ang) * m.rad * Math.sin(m.incl);
            arr[k * 3 + 2] = Math.sin(m.ang) * m.rad * Math.cos(m.incl);
          }
          posAttr.needsUpdate = true;
        });
        if (false) {
        }
        engine.ton618PlasmaFlares.forEach(flare => {
          flare.angle += flare.speed;
          flare.mesh.position.set(
            Math.cos(flare.angle) * flare.radius,
            -Math.sin(flare.angle) * flare.radius * 0.203,
            Math.sin(flare.angle) * flare.radius * 0.979
          );
        });

        if (engine.sagAAccretionDisk) {
          engine.sagAAccretionDisk.rotation.z += 0.012;
        }
        engine.sagAPlasmaFlares.forEach(flare => {
          flare.angle += flare.speed;
          flare.mesh.position.set(
            Math.cos(flare.angle) * flare.angle * 0 + Math.cos(flare.angle) * flare.radius,
            -Math.sin(flare.angle) * flare.radius * 0.203,
            Math.sin(flare.angle) * flare.radius * 0.979
          );
        });

        if (engine.siriusAMesh && engine.siriusBMesh) {
          engine.siriusBinaryAngle += 0.0045;
          const sepA = 7.0;
          const sepB = 15.5;
          engine.siriusAMesh.position.set(
            -Math.cos(engine.siriusBinaryAngle) * sepA,
            Math.sin(engine.siriusBinaryAngle) * (sepA * 0.3),
            -Math.sin(engine.siriusBinaryAngle) * (sepA * 0.6)
          );
          engine.siriusBMesh.position.set(
            Math.cos(engine.siriusBinaryAngle) * sepB,
            -Math.sin(engine.siriusBinaryAngle) * (sepB * 0.3),
            Math.sin(engine.siriusBinaryAngle) * (sepB * 0.6)
          );
        }

        if (engine.alphaCenAMesh && engine.alphaCenBMesh && engine.proximaMesh) {
          engine.alphaCenBinaryAngle += 0.0035;
          const rA = 5.5;
          const rB = 7.5;
          engine.alphaCenAMesh.position.set(
            -Math.cos(engine.alphaCenBinaryAngle) * rA,
            Math.sin(engine.alphaCenBinaryAngle) * (rA * 0.25),
            -Math.sin(engine.alphaCenBinaryAngle) * rA
          );
          engine.alphaCenBMesh.position.set(
            Math.cos(engine.alphaCenBinaryAngle) * rB,
            -Math.sin(engine.alphaCenBinaryAngle) * (rB * 0.25),
            Math.sin(engine.alphaCenBinaryAngle) * rB
          );

          engine.proximaOrbitAngle -= 0.0005;
          engine.proximaMesh.position.set(
            Math.cos(engine.proximaOrbitAngle) * 46.0,
            Math.sin(engine.proximaOrbitAngle) * 8.0,
            Math.sin(engine.proximaOrbitAngle) * 40.0
          );
        }

        engine.cenAPlasmaKnots.forEach(knot => {
          knot.progress = (knot.progress + knot.speed) % 1.0;
          const currentY = knot.progress * knot.maxDist * (knot.isTop ? 1 : -1);
          knot.mesh.position.set(0, currentY, 0);
          knot.mesh.scale.setScalar(0.7 + knot.progress * 0.9);
        });

        if (engine.andromedaGroup) {
          engine.andromedaApproachDistance = (engine.andromedaApproachDistance + 0.004) % 35.0;
          engine.andromedaGroup.position.copy(engine.andromedaBasePos).addScaledVector(engine.andromedaApproachDir, engine.andromedaApproachDistance);
          engine.andromedaGroup.rotation.y += 0.0008;
        }

        if (engine.halleyOrbitObj) {
          const distToSol = Math.max(2.0, engine.halleyOrbitObj.mesh.position.length());
          const keplerSpeed = 0.05 / Math.pow(distToSol, 0.75);
          engine.halleyOrbitObj.angle += keplerSpeed;

          const hx = engine.halleyOrbitObj.cx + Math.cos(engine.halleyOrbitObj.angle) * engine.halleyOrbitObj.a;
          const hz = Math.sin(engine.halleyOrbitObj.angle) * engine.halleyOrbitObj.b;
          engine.halleyOrbitObj.mesh.position.set(hx, hz * 0.35, hz);
        }

        if (engine.oumuamuaOrbitObj) {
          engine.oumuamuaOrbitObj.t += engine.oumuamuaOrbitObj.speed;
          if (engine.oumuamuaOrbitObj.t > 2.2) engine.oumuamuaOrbitObj.t = -2.2;

          const pos = engine.getOumuamuaPosition(engine.oumuamuaOrbitObj.t);
          engine.oumuamuaOrbitObj.mesh.position.copy(pos);
          // Realistic non-principal-axis tumbling motion that showcases both the elongated shard profile and scalloped dorsal crater
          engine.oumuamuaOrbitObj.mesh.rotation.y += 0.006;
          engine.oumuamuaOrbitObj.mesh.rotation.x = 0.28 + 0.22 * Math.sin(timeSec * 0.55);
          engine.oumuamuaOrbitObj.mesh.rotation.z = -0.14 + 0.18 * Math.cos(timeSec * 0.38);
        }
      }

      // === DEEP-SPACE DISCOVERABLE BEACON PULSE & TOUR STATE SYNC ===
      
      if (typeof window.updateDeepSpaceDiscoveryPulse === "function") {
        try {
          window.updateDeepSpaceDiscoveryPulse(performance.now() * 0.001, engine.camera, engine.celestialObjects, engine.activeTargetMesh, THREE);
        } catch (err) {}
      }

      const _camDistDepth = engine.camera.position.length();

      // === PHASE 2: SCALE-GATED 3D TIER VISIBILITY (True Cosmic Depth) ===
      if (typeof engine.manualTierLock !== "undefined" && engine.manualTierLock === 0 && Array.isArray(engine.celestialObjects)) {
        for (let i = 0; i < engine.celestialObjects.length; i++) {
          const obj = engine.celestialObjects[i];
          if (!obj || !obj.userData) continue;
          const tNum = obj.userData.tier || 1;
          if (tNum <= 1) continue;
          const isSameSystem = Boolean(
            engine.activeTargetMesh && obj.parent && engine.activeTargetMesh.parent === obj.parent && obj.parent !== engine.scene
          );
          const isActiveTier = Boolean(
            engine.activeTargetMesh && engine.activeTargetMesh.userData && (engine.activeTargetMesh.userData.tier || 1) === tNum
          );
          const isPinnedTarget = (obj === engine.activeTargetMesh || obj === engine.hoveredCelestialMesh || isSameSystem || isActiveTier);
          let shouldShow = true;
          if (!isPinnedTarget) {
            if (tNum === 2) shouldShow = _camDistDepth >= 160;
            else if (tNum === 3) shouldShow = _camDistDepth >= 420;
            else if (tNum >= 4) shouldShow = _camDistDepth >= 1150;
          }
          if (obj.visible !== shouldShow) {
            obj.visible = shouldShow;
          }
          if (obj.userData.id === "sagittarius-a-star" && engine.sagAGroup && engine.sagAGroup.visible !== shouldShow) {
            engine.sagAGroup.visible = shouldShow;
          }
        }
      }

      if (engine.isCosmicWebVisible && window._cosmicMaterials) {
        // Depth-fade Cosmic Web out inside the Solar System so filaments don't wrap behind Earth/Venus
        const webDepthFade = (typeof engine.manualTierLock !== "undefined" && engine.manualTierLock >= 3)
          ? 1.0
          : THREE.MathUtils.clamp((_camDistDepth - 340) / 960, 0.0, 1.0);

        if (engine.cosmicWebGroup) engine.cosmicWebGroup.visible = webDepthFade > 0.01;

        if (webDepthFade > 0.01) {
          const t = performance.now() * 0.001;
          const webScale = (0.85 + 0.10 * Math.sin(t * 0.8) + 0.05 * Math.sin(t * 2.0)) * webDepthFade;

          window._cosmicMaterials.core.opacity = 0.24 * webScale;
          window._cosmicMaterials.outer.opacity = 0.14 * webScale;
          window._cosmicMaterials.branch.opacity = 0.095 * webScale;

          engine.filamentFlowParticles.forEach(item => {
            item.progress = (item.progress + item.speed) % 1.0;
            const pt = item.curve.getPoint(item.progress);
            item.mesh.position.set(pt.x, pt.y, pt.z);
            if (item.sparkMat) item.sparkMat.opacity = 0.15 * webScale;
            if (item.haloMat) item.haloMat.opacity = 0.075 * webScale;
            if (item.progress < 0.99) {
              const lookPt = item.curve.getPoint(item.progress + 0.01);
              item.mesh.lookAt(lookPt);
            }
          });
        }
      }

      if (engine.asteroidBelt) {
        if (window._novaGpuBeltUniforms && !(typeof engine.isOrbitPaused !== "undefined" && engine.isOrbitPaused)) {
          window._novaGpuBeltUniforms.uTime.value += 0.045;
        }
        engine.asteroidBelt.rotation.y += 0.00025;
      }
      if (engine.oortCloudGroup) engine.oortCloudGroup.rotation.y += 0.0002;
      if (engine.milkyWayGroup) engine.milkyWayGroup.rotation.y += 0.0006;
      if (engine.triangulumGroup) engine.triangulumGroup.rotation.y += 0.0007;

      if (engine.celestialSkyboxGroup && engine.camera) {
        engine.celestialSkyboxGroup.position.copy(engine.camera.position);
        const skyDist = engine.camera.position.length();

        // Fade Milky Way band & galactic stars out smoothly as camera exits the Milky Way (380 -> 1400)
        const galT = Math.max(0.0, Math.min(1.0, (skyDist - 380.0) / 1020.0));
        const galFade = 1.0 - (galT * galT * (3.0 - 2.0 * galT));

        // Dim isotropic background stars into subtle deep-field specks in intergalactic space & outside CMB
        const webT = Math.max(0.0, Math.min(1.0, (skyDist - 1400.0) / 5200.0));
        const cmbT = Math.max(0.0, Math.min(1.0, (skyDist - 10000.0) / 12000.0));
        const deepFade = (1.0 - 0.72 * (webT * webT * (3.0 - 2.0 * webT))) * (1.0 - 0.75 * (cmbT * cmbT * (3.0 - 2.0 * cmbT)));

        if (engine.celestialSkyboxDomeMat && engine.celestialSkyboxDomeMat.uniforms) {
          engine.celestialSkyboxDomeMat.uniforms.uGalacticFade.value = galFade;
        }
        if (engine.celestialSkyboxStarMat && engine.celestialSkyboxStarMat.uniforms) {
          engine.celestialSkyboxStarMat.uniforms.uTime.value = timeSec;
          engine.celestialSkyboxStarMat.uniforms.uGalacticFade.value = galFade;
          engine.celestialSkyboxStarMat.uniforms.uDeepFieldFade.value = deepFade;
        }
      }
      if (engine.zodiacalGlowMat && engine.camera) {
        const camDist = engine.camera.position.length();
        const nearFade = Math.max(0.0, Math.min(1.0, (camDist - 12.0) / 14.0));
        const farFade = Math.max(0.0, Math.min(1.0, 1.0 - (camDist - 55.0) / 140.0));
        const zFade = nearFade * farFade;
        engine.zodiacalGlowMat.uniforms.uOpacity.value = zFade;
        if (engine.zodiacalGlowMesh) engine.zodiacalGlowMesh.visible = zFade > 0.01;
      }

      if (engine.cmbSphere) {
        engine.cmbSphere.rotation.y += 0.00015;
        updateCMBThermalAcoustics(timeSec);
      }

      // === NOVA UPGRADE: J2000 KEPLERIAN EPHEMERIS SOLVER ===
      if (typeof window.updateKeplerianOrbits === "function" && typeof engine.orbitingPlanets !== "undefined" && Array.isArray(engine.orbitingPlanets)) {
        window.updateKeplerianOrbits(engine.orbitingPlanets, typeof engine.isOrbitPaused !== "undefined" ? Boolean(engine.isOrbitPaused) : false);
      }

      const eMesh = window.earthMeshRef || engine.earthMeshRef;
      const mMesh = window.moonMeshRef || engine.moonMeshRef;
      if (eMesh && mMesh) {
        if (!engine.isOrbitPaused) {
          engine.moonOrbitAngle -= 0.0016;
        }
        const orbitRadius = 1.35;
        mMesh.position.set(
          eMesh.position.x + Math.cos(engine.moonOrbitAngle) * orbitRadius,
          eMesh.position.y + Math.sin(engine.moonOrbitAngle) * 0.12,
          eMesh.position.z + Math.sin(engine.moonOrbitAngle) * orbitRadius
        );
        // Tidally locked to Earth (same lunar hemisphere stays oriented inward)
        mMesh.rotation.y = -engine.moonOrbitAngle + Math.PI;
        mMesh.visible = eMesh.visible;
        if (engine.moonOrbitRingRef) {
          engine.moonOrbitRingRef.position.copy(eMesh.position);
          engine.moonOrbitRingRef.visible = eMesh.visible;
        }
      }
      updateCompanionMoons(engine);

      if (engine.activeTargetMesh && !engine.isFlyingToTarget) {
        const currentWorldPos = new THREE.Vector3();
        engine.activeTargetMesh.getWorldPosition(currentWorldPos);
        if (engine.lastTrackedTargetPos.lengthSq() > 0) {
          const deltaMove = currentWorldPos.clone().sub(engine.lastTrackedTargetPos);
          if (deltaMove.lengthSq() > 0 && deltaMove.lengthSq() < 100) {
            engine.camera.position.add(deltaMove);
            engine.controls.target.add(deltaMove);
          }
        }
        engine.lastTrackedTargetPos.copy(currentWorldPos);
      }

      engine.controls.update();
      if (window._novaBeforeRender) window._novaBeforeRender(engine.scene, engine.camera, engine.celestialObjects, engine.celestialLabelEntries, engine.activeTargetMesh);
      updateCelestialLabels(camDist);
      if (!window._texturesInitialized && engine.celestialObjects.length > 5) {
        engine.applyCharacteristicTexturesToScene();
        window._texturesInitialized = true;
      }

      if (typeof window.updateNovaAttitudeSphere === "function") {
        window.updateNovaAttitudeSphere();
      }
      if (engine._perfGuard) engine._perfGuard.stepPerfWatchdog(time);
      if (!engine._contextLost) engine.renderer.render(engine.scene, engine.camera); if (window._novaAfterRender) window._novaAfterRender();
    }

// Register core engine helpers on shared context
engine.cleanAstrophysicalText = cleanAstrophysicalText;
engine.init = init;
engine.updateSidebarToggleStyle = updateSidebarToggleStyle;
engine.applyZenUI = applyZenUI;
engine.fetchCatalog = fetchCatalog;
engine.getPrimaryCelestialName = getPrimaryCelestialName;
engine.buildCelestialObjectLabels = buildCelestialObjectLabels;
engine.updateCelestialLabels = updateCelestialLabels;
engine.isNodeVisible = isNodeVisible;
engine.resolveTargetData = resolveTargetData;
engine.onPointerMove = onPointerMove;
engine.onPointerDown = onPointerDown;
engine.animate = animate;

// Mount 3D Obsidian Attitude Trackball
cameraController.mountAttitudeSphere();

// Initialize Guided Cosmic Tour & Autonomous Standby System
initCosmicTour({
      get isTourActive() { return engine.isTourActive; }, set isTourActive(v) { engine.isTourActive = v; },
      get isScreensaverActive() { return engine.isScreensaverActive; }, set isScreensaverActive(v) { engine.isScreensaverActive = v; },
      get isFlyingToTarget() { return engine.isFlyingToTarget; }, set isFlyingToTarget(v) { engine.isFlyingToTarget = v; },
      get isSidebarUserHidden() { return engine.isSidebarUserHidden; }, set isSidebarUserHidden(v) { engine.isSidebarUserHidden = v; },
      get isPlanetOverviewEnabled() { return engine.isPlanetOverviewEnabled; }, set isPlanetOverviewEnabled(v) { engine.isPlanetOverviewEnabled = v; },
      get activeTarget() { return engine.activeTarget; }, set activeTarget(v) { engine.activeTarget = v; setActiveTarget(v); },
      get activeTargetMesh() { return engine.activeTargetMesh; }, set activeTargetMesh(v) { engine.activeTargetMesh = v; },
      get areLabelsVisible() { return engine.areLabelsVisible; }, set areLabelsVisible(v) { engine.areLabelsVisible = v; },
      get isCosmicWebVisible() { return engine.isCosmicWebVisible; }, set isCosmicWebVisible(v) { engine.isCosmicWebVisible = v; },
      get isTierMenuOpen() { return engine.isTierMenuOpen; }, set isTierMenuOpen(v) { engine.isTierMenuOpen = v; },
      get manualTierLock() { return engine.manualTierLock; }, set manualTierLock(v) { engine.manualTierLock = v; },
      animate,
      applyZenUI,
      get camera() { return engine.camera; },
      celestialObjects: engine.celestialObjects,
      get controls() { return engine.controls; },
      fetchCatalog,
      isGuidedTourCurrentlyActive: engine.isGuidedTourCurrentlyActive,
      updateSidebarToggleStyle,
    });

// Boot 3D WebGL engine & celestial catalog
if (document.documentElement.classList.contains("is-booting") && localStorage.getItem("hasBootedSession") !== "true") {
      const startDeferred3D = () => {
        if (window._nova3DInitialized) return;
        window._nova3DInitialized = true;
        init();
        fetchCatalog();
      };
      window._ensureNova3DInit = startDeferred3D;
      // Start immediately after first paint while preloader is visible
      requestAnimationFrame(() => setTimeout(startDeferred3D, 30));
      // Safety fallback so preloader can never hang
      setTimeout(() => { if (window._finishNovaPreloader) window._finishNovaPreloader(); }, 4500);
    } else {
      window._nova3DInitialized = true;
      init();
      fetchCatalog();
    }
