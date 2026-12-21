// NOVA Guided Cosmic Tour Engine & Autonomous Observatory Standby System
import * as THREE from 'three';
import TWEEN from './tween-setup.js';
import { getSpatialActive, setScreensaverActive, setTourActive, setTravelPhase } from './state.js';
import { TIER_INTROS } from './data/archive.js';
import { trackEvent } from './telemetry.js';

export function initCosmicTour(ctx) {
  const { animate, applyZenUI, fetchCatalog, isGuidedTourCurrentlyActive, updateSidebarToggleStyle } = ctx;

    // === STREAMLINED SIDEBAR-INTEGRATED GUIDED COSMIC TOUR ENGINE ===
    let isTourPaused = false;
    let tourPlaylist = [];
    let tourIndex = 0;
    let tourTimer = null;
    let tourProgressInterval = null;
    let tourStepStartTime = 0;
    let tourStepDuration = 16000;
    let activeTourTween = null;
    let inIntroSweep = false;
    let sweepInterruptedByUser = false;
    let trackedStop3ThisTour = false;
    let tourMode = 'highlights'; // 'highlights' (6-stop quick tour) | 'planets' (8-planet solar tour) | 'full' (42-stop expedition)

    function ensureTourTransportPill() {
      const stale = document.getElementById("nova-tour-transport-pill");
      if (stale) stale.remove();
      return null;
    }

    function syncTourTransportPill() {
      const stale = document.getElementById("nova-tour-transport-pill");
      if (stale) stale.remove();
    }

    function stopActiveTourTween() {
      if (activeTourTween) {
        try { activeTourTween.stop(); } catch (_) {}
        activeTourTween = null;
      }
    }

    function interruptSweepOnUserControl(e) {
      if (!activeTourTween || !ctx.isTourActive) return;
      if (e && e.target && e.target.closest && e.target.closest("button, a, input, select, #nova-tour-transport-pill, #spatial-tour-controls, #sidebar-tour-controls, #header-nav, #bottom-hud, #map-key-drawer")) {
        return;
      }
      // Yield camera control immediately while letting narration & tour pacing continue naturally
      stopActiveTourTween();
      sweepInterruptedByUser = true;
      ctx.isFlyingToTarget = false;
      if (typeof ctx.controls !== "undefined" && ctx.controls) {
        ctx.controls.enabled = true;
        ctx.controls.autoRotate = false;
      }
      syncTourTransportPill("FREE CAM · NARRATING");
    }

    window.addEventListener("pointerdown", interruptSweepOnUserControl, { capture: true, passive: true });
    window.addEventListener("wheel", interruptSweepOnUserControl, { capture: true, passive: true });

    const TIER_LABELS = {
      1: "",
      2: "",
      3: "",
      4: ""
    };

    // Explicit Solar System heliocentric order so Earth -> Moon -> Mars -> Ceres -> Jupiter is always natural
    const TIER_1_ORDER = [
      "sun", "mercury", "venus", "earth", "moon", "mars",
      "ceres", "jupiter", "saturn", "uranus", "neptune",
      "halley-comet", "oumuamua", "sedna"
    ];

    let highlightLeadTimer = null;

    function removeHighlightCards() {
      if (highlightLeadTimer) {
        clearTimeout(highlightLeadTimer);
        highlightLeadTimer = null;
      }
      const lead = document.getElementById("nova-highlight-leadin");
      if (lead) lead.remove();
      const done = document.getElementById("nova-highlight-complete");
      if (done) done.remove();
    }

    function finishHighlightTour() {
      const finishedMode = tourMode;
      if (typeof window.stopCosmicTour === 'function') window.stopCosmicTour();
      showHighlightCompleteCard(finishedMode);
    }

    function showHighlightCompleteCard(completedMode = tourMode) {
      removeHighlightCards();
      const isPlanets = completedMode === "planets";
      const kicker = isPlanets ? "SOLAR SYSTEM TOUR COMPLETE" : "QUICK TOUR COMPLETE";
      const headline = isPlanets ? "Eight worlds, one star." : "You crossed 93 billion light-years.";
      const catalogCount = (ctx.celestialObjects && ctx.celestialObjects.length) || 40;
      const fullStopCount = (typeof buildFullCosmicTourPlaylist === "function" ? buildFullCosmicTourPlaylist().length : catalogCount + 4);
      const subcopy = isPlanets
        ? `Continue across all ${catalogCount} cataloged cosmic objects, replay the 6-stop quick tour, or roam freely.`
        : `Tour the 8 planets of our solar system, dive into all ${catalogCount} cosmic objects, or roam freely.`;

      const el = document.createElement("div");
      el.id = "nova-highlight-complete";
      el.style.cssText = [
        "position:fixed",
        "inset:0",
        "z-index:92",
        "display:flex",
        "align-items:center",
        "justify-content:center",
        "padding:20px",
        "background:rgba(2,4,10,0.62)",
        "backdrop-filter:blur(6px)",
        "-webkit-backdrop-filter:blur(6px)",
        "pointer-events:auto"
      ].join(";");

      const btnBase = [
        "cursor:pointer",
        "background:rgba(255,255,255,0.03)",
        "border:1px solid rgba(255,255,255,0.14)",
        "color:rgba(241,245,249,0.88)",
        "border-radius:3px",
        "padding:9px 14px",
        "font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace",
        "font-size:10px",
        "letter-spacing:0.18em",
        "text-transform:uppercase",
        "transition:background 0.2s ease,border-color 0.2s ease,color 0.2s ease",
        "width:100%",
        "text-align:center"
      ].join(";");

      const btnPrimary = [
        "cursor:pointer",
        "background:rgba(255,255,255,0.09)",
        "border:1px solid rgba(255,255,255,0.32)",
        "color:#f8fafc",
        "border-radius:3px",
        "padding:10px 14px",
        "font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace",
        "font-size:10px",
        "letter-spacing:0.2em",
        "text-transform:uppercase",
        "font-weight:500",
        "transition:background 0.2s ease,border-color 0.2s ease",
        "width:100%",
        "text-align:center"
      ].join(";");

      el.innerHTML = `
        <div id="nova-complete-panel" style="width:min(92vw,390px);padding:26px 26px 22px;border-radius:4px;background:rgba(4,7,14,0.92);border:1px solid rgba(255,255,255,0.12);box-shadow:0 24px 64px rgba(0,0,0,0.82);font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;text-align:left;">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
            <span style="font-size:9.5px;letter-spacing:0.26em;color:rgba(255,255,255,0.48);text-transform:uppercase;">${kicker}</span>
            <button id="nova-done-close" type="button" aria-label="Close" style="cursor:pointer;background:transparent;border:none;color:rgba(255,255,255,0.42);font:inherit;font-size:12px;padding:2px 4px;line-height:1;">✕</button>
          </div>
          <div style="font-family:system-ui,-apple-system,sans-serif;font-size:18px;font-weight:500;letter-spacing:-0.01em;color:#f8fafc;margin-bottom:8px;">${headline}</div>
          <p style="font-family:system-ui,-apple-system,sans-serif;font-size:12.5px;color:rgba(203,213,225,0.72);line-height:1.55;margin:0 0 20px 0;">${subcopy}</p>
          <div style="display:grid;grid-template-columns:1fr;gap:8px;">
            <button id="nova-done-planets" type="button" style="${btnPrimary}">8 PLANETS TOUR</button>
            <button id="nova-done-full" type="button" style="${btnBase}">FULL ${fullStopCount}-STOP TOUR</button>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:2px;">
              <button id="nova-done-replay" type="button" style="${btnBase}">${isPlanets ? "QUICK TOUR" : "REPLAY"}</button>
              <button id="nova-done-free" type="button" style="${btnBase};color:rgba(148,163,184,0.85);border-color:rgba(255,255,255,0.09);">EXPLORE FREE</button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(el);

      el.querySelectorAll("button").forEach((btn) => {
        if (btn.id === "nova-done-close") return;
        btn.addEventListener("mouseenter", () => {
          btn.style.background = "rgba(255,255,255,0.14)";
          btn.style.borderColor = "rgba(255,255,255,0.42)";
          btn.style.color = "#ffffff";
        });
        btn.addEventListener("mouseleave", () => {
          const isPrimary = btn.id === "nova-done-planets";
          btn.style.background = isPrimary ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.03)";
          btn.style.borderColor = isPrimary ? "rgba(255,255,255,0.32)" : (btn.id === "nova-done-free" ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.14)");
          btn.style.color = isPrimary ? "#f8fafc" : (btn.id === "nova-done-free" ? "rgba(148,163,184,0.85)" : "rgba(241,245,249,0.88)");
        });
      });

      el.addEventListener("click", (ev) => {
        if (ev.target === el) removeHighlightCards();
      });
      el.querySelector("#nova-done-close").addEventListener("click", () => removeHighlightCards());
      el.querySelector("#nova-done-planets").addEventListener("click", () => {
        removeHighlightCards();
        if (typeof window.startCosmicTour === "function") window.startCosmicTour("planets");
      });
      el.querySelector("#nova-done-full").addEventListener("click", () => {
        removeHighlightCards();
        if (typeof window.startCosmicTour === "function") window.startCosmicTour("full");
      });
      el.querySelector("#nova-done-replay").addEventListener("click", () => {
        removeHighlightCards();
        if (typeof window.startCosmicTour === "function") window.startCosmicTour("highlights");
      });
      el.querySelector("#nova-done-free").addEventListener("click", () => {
        removeHighlightCards();
      });
    }

    const PLANETS_STOP_IDS = [
      "mercury",
      "venus",
      "earth",
      "mars",
      "jupiter",
      "saturn",
      "uranus",
      "neptune"
    ];

    const HIGHLIGHT_STOP_IDS = [
      "sun",
      "earth",
      "saturn",
      "betelgeuse",
      "sagittarius-a-star",
      "andromeda",
      "cosmic-web"
    ];

    function buildCosmicTourPlaylist(mode = tourMode) {
      if (mode === 'highlights') {
        const byId = new Map();
        for (const m of ctx.celestialObjects) {
          if (m && m.userData && m.userData.id) {
            byId.set(String(m.userData.id).toLowerCase(), m);
          }
        }
        const picked = [];
        for (const id of HIGHLIGHT_STOP_IDS) {
          const match = byId.get(id);
          if (match) picked.push(match);
        }
        // Fallback if any IDs differ: grab first 1-2 objects per tier
        if (picked.length < 4) {
          for (let t = 1; t <= 4; t++) {
            const tierMeshes = ctx.celestialObjects.filter(m => m && m.userData && Number(m.userData.tier) === t);
            for (const m of tierMeshes.slice(0, 2)) {
              if (!picked.includes(m)) picked.push(m);
            }
          }
        }
        return picked.slice(0, 6).map((mesh, idx) => ({
          kind: "object",
          tier: Number(mesh.userData.tier || 1),
          mesh,
          data: mesh.userData,
          badge: "QUICK TOUR",
          audioFile: null,
          dwellMs: 14000
        }));
      }
      if (mode === 'planets') {
        const byId = new Map();
        for (const m of ctx.celestialObjects) {
          if (m && m.userData && m.userData.id) {
            byId.set(String(m.userData.id).toLowerCase(), m);
          }
        }
        return PLANETS_STOP_IDS
          .map((id) => byId.get(id))
          .filter(Boolean)
          .map((mesh) => ({
            kind: "object",
            tier: 1,
            mesh,
            data: mesh.userData,
            badge: "8 PLANETS",
            audioFile: null,
            dwellMs: 14000
          }));
      }
      return buildFullCosmicTourPlaylist();
    }

    function buildFullCosmicTourPlaylist() {
      const list = [];
      for (let t = 1; t <= 4; t++) {
        const intro = TIER_INTROS[t];
        const tierMeshes = ctx.celestialObjects.filter(m => m && m.userData && Number(m.userData.tier) === t);

        tierMeshes.sort((a, b) => {
          if (t === 1) {
            const idxA = TIER_1_ORDER.indexOf(a.userData.id);
            const idxB = TIER_1_ORDER.indexOf(b.userData.id);
            if (idxA !== -1 && idxB !== -1) return idxA - idxB;
          }
          const posA = new THREE.Vector3();
          const posB = new THREE.Vector3();
          a.getWorldPosition(posA);
          b.getWorldPosition(posB);
          return posA.length() - posB.length();
        });

        list.push({
          kind: "tier-intro",
          tier: t,
          badge: "",
          data: intro,
          camPos: intro.camPos,
          targetPos: intro.targetPos,
          dwellMs: Math.max(intro.dwellMs || 0, 22000) // Ensures intros get at least 22 seconds
        });

        tierMeshes.forEach((mesh, idx) => {
          const d = mesh.userData;
          list.push({
            kind: "object",
            tier: t,
            mesh: mesh,
            data: d,
            badge: TIER_LABELS[t],
            dwellMs: 19000
          });
        });
      }
      return list;
    }

    function updateTourButtonStyle(active) {
      const btn = document.getElementById("btn-cosmic-tour");
      const ring = document.getElementById("tour-ring-outer");
      const svg = document.getElementById("tour-compass-svg");
      if (!btn || !ring || !svg) return;

      if (active) {
        btn.className = "relative w-8 h-8 rounded-full bg-cyan-900/70 border border-cyan-300 flex items-center justify-center cursor-pointer transition duration-300 hover:scale-110 shadow-[0_0_14px_rgba(34,211,238,0.75)] shrink-0";
        ring.className = "absolute inset-0 rounded-full border border-dashed border-cyan-300 animate-mycelial";
        svg.setAttribute("class", "w-4 h-4 text-white animate-pulse");
      } else {
        btn.className = "relative w-8 h-8 rounded-full bg-cyan-950/50 border border-cyan-500/40 flex items-center justify-center cursor-pointer transition duration-300 hover:scale-110 shadow-[0_0_10px_rgba(6,182,212,0.3)] shrink-0";
        ring.className = "absolute inset-0 rounded-full border border-dashed border-cyan-400/40 transition-all duration-300";
        svg.setAttribute("class", "w-4 h-4 text-cyan-400 transition-transform duration-500");
      }
    }

    function updatePauseButtonIcon(paused) {
      const btn = document.getElementById("btn-tour-pause");
      const icon = document.getElementById("icon-tour-pause");
      if (!btn || !icon) return;
      if (paused) {
        btn.className = "relative w-6 h-6 rounded-full bg-amber-950/60 border border-amber-400/60 hover:border-amber-300 flex items-center justify-center text-amber-300 transition transform hover:scale-110 shadow-[0_0_8px_rgba(251,191,36,0.35)] cursor-pointer";
        icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" d="M8 5v14l11-7z" />';
      } else {
        btn.className = "relative w-6 h-6 rounded-full bg-cyan-950/50 border border-cyan-500/50 hover:border-cyan-300 flex items-center justify-center text-cyan-300 transition transform hover:scale-110 shadow-[0_0_8px_rgba(6,182,212,0.3)] cursor-pointer";
        icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" d="M10 9v6m4-6v6" />';
      }
    }

    function clearTourTimers() {
      if (tourTimer) {
        clearTimeout(tourTimer);
        tourTimer = null;
      }
      if (tourProgressInterval) {
        clearInterval(tourProgressInterval);
        tourProgressInterval = null;
      }
    }

    function scheduleNextTourStep(dwellMs) {
      clearTourTimers();
      tourStepDuration = dwellMs;
      tourStepStartTime = performance.now();
      const bar = document.getElementById("tour-progress-bar");
      if (bar) bar.style.width = "0%";

      tourProgressInterval = setInterval(() => {
        if (!ctx.isTourActive || isTourPaused) return;
        const elapsed = performance.now() - tourStepStartTime;
        const pct = Math.min(100, (elapsed / tourStepDuration) * 100);
        if (bar) bar.style.width = `${pct}%`;
      }, 80);

      tourTimer = setTimeout(() => {
        if (!ctx.isTourActive || isTourPaused) return;
        if (typeof window.nextTourStep === "function") {
          window.nextTourStep();
        } else {
          tourIndex++;
          if (tourIndex === 2 && !trackedStop3ThisTour) { trackedStop3ThisTour = true; trackEvent('tour_reached_stop_3', { stop_id: tourPlaylist[tourIndex]?.id || 'stop_3' }); }
          if (tourIndex >= tourPlaylist.length) {
            window.stopCosmicTour();
            resetToSolCore();
          } else if (typeof window.executeTourStep === "function") {
            window.executeTourStep();
          }
        }
      }, dwellMs);
    }

    let isTourVoiceMuted = false;
    let currentTourAudio = null;
    const preloadedAudioUrls = new Map();

    function cleanNarrationText(rawText) {
      if (!rawText) return "";
      return rawText
        .replace(/\^\d+/g, "")
        .replace(/\*/g, "")
        .replace(/’/g, "'")
        .trim();
    }

    function formatSpokenTitle(rawTitle) {
      if (!rawTitle) return "";
      // Convert "Name (Alternate)" -> "Name, also known as Alternate"
      return rawTitle.replace(/\s*\(([^)]+)\)/g, ", also known as $1");
    }

    function getStepNarrationText(step) {
      if (!step || !step.data) return "";
      const rawPrefix = step.kind === "tier-intro" ? step.data.title : step.data.name;
      const spokenPrefix = step.kind === "tier-intro" ? rawPrefix : formatSpokenTitle(rawPrefix);
      // Clean, dynamic narration without repetitive distance boilerplate
      return cleanNarrationText(`${spokenPrefix}. ${step.data.summary || ""}`);
    }

    function preloadTourStepAudio(stepIndex) {
      if (!tourPlaylist || tourPlaylist.length === 0) return;
      const idx = (stepIndex + tourPlaylist.length) % tourPlaylist.length;
      const step = tourPlaylist[idx];
      const filename = step.audioFile || (step.kind === "tier-intro" ? `tier-${step.tier}` : (step.data.id || "").toLowerCase());
      if (!filename || preloadedAudioUrls.has(filename)) return;

      const url = `./audio/tour/${filename}.mp3`;
      preloadedAudioUrls.set(filename, url);
      fetch(url).catch(() => {});
    }

    // --- PACING CONFIGURATION ---
    const TOUR_ARRIVAL_DELAY_MS = 1800; // Wait 1.8s for camera fly-in before Sonia speaks
    const TOUR_POST_DWELL_MS    = 2200; // Wait 2.2s after Sonia finishes before gliding to the next stop
    const TOUR_INTERACT_HOLD_MS = 10000; // Reset timer to 10s whenever user clicks inside the HUD card
    let tourArrivalDelayTimer = null;

    function stopTourAudio() {
      if (tourArrivalDelayTimer) {
        clearTimeout(tourArrivalDelayTimer);
        tourArrivalDelayTimer = null;
      }
      if (window._tourAutoAdvance) {
        clearTimeout(window._tourAutoAdvance);
        window._tourAutoAdvance = null;
      }
      if (currentTourAudio) {
        currentTourAudio.onended = null;
        currentTourAudio.onerror = null;
        currentTourAudio.pause();
        currentTourAudio.currentTime = 0;
        currentTourAudio = null;
      }
    }

    function speakTourNarration(stepData, fallbackDwellMs = 19000) {
      stopTourAudio();
      clearTourTimers();

      // Preload next 3 stops in the background so audio is ready immediately
      if (ctx.isTourActive && tourPlaylist.length > 0) {
        preloadTourStepAudio(tourIndex + 1);
        preloadTourStepAudio(tourIndex + 2);
        preloadTourStepAudio(tourIndex + 3);
      }

      if (isTourVoiceMuted || !stepData) {
        if (ctx.isTourActive && !isTourPaused) {
          scheduleNextTourStep(fallbackDwellMs);
        }
        return;
      }

      const filename = stepData.audioFile || (stepData.kind === "tier-intro" ? `tier-${stepData.tier}` : (stepData.data.id || "").toLowerCase());
      const url = `./audio/tour/${filename}.mp3`;

      const audio = new Audio(url);
      audio.preload = "auto";
      currentTourAudio = audio;

      // Advance smoothly 6.0s AFTER narration finishes (giving breathing room to inspect)
      audio.onended = () => {
        if (currentTourAudio === audio && ctx.isTourActive && !isTourPaused) {
          scheduleNextTourStep(TOUR_POST_DWELL_MS);
        }
      };

      // Fallback timer if the MP3 is missing or fails to load
      audio.onerror = () => {
        if (currentTourAudio === audio && ctx.isTourActive && !isTourPaused) {
          scheduleNextTourStep(fallbackDwellMs);
        }
      };

      // Guard: if user clicked Pause while audio was still fetching, pause immediately on play
      audio.onplay = () => {
        if (isTourPaused && currentTourAudio === audio) {
          audio.pause();
        }
      };

      // Arrival-synced narration: wait for camera settle (data-travel="arrived") on object stops, 600ms on tier intros
      const startPlay = () => {
        if (!ctx.isTourActive || isTourPaused || currentTourAudio !== audio) return;
        audio.play().catch(() => {
          if (currentTourAudio === audio && ctx.isTourActive && !isTourPaused) {
            scheduleNextTourStep(fallbackDwellMs);
          }
        });
      };

      if (stepData.kind === "tier-intro") {
        tourArrivalDelayTimer = setTimeout(startPlay, 600);
      } else {
        const waitStartedAt = performance.now();
        const pollArrival = () => {
          if (!ctx.isTourActive || isTourPaused || currentTourAudio !== audio) return;
          const phase = document.documentElement.getAttribute("data-travel");
          const elapsed = performance.now() - waitStartedAt;
          if ((phase === "arrived" && elapsed >= 450) || elapsed >= 4500) {
            tourArrivalDelayTimer = setTimeout(startPlay, tourIndex === 0 ? 900 : 350);
          } else {
            tourArrivalDelayTimer = setTimeout(pollArrival, 120);
          }
        };
        tourArrivalDelayTimer = setTimeout(pollArrival, 450);
      }
    }

    // Extend dwell timer whenever the user interacts with the HUD surface/feature inspector
    document.addEventListener("pointerdown", (e) => {
      if (!ctx.isTourActive || isTourPaused) return;
      if (e.target.closest("#spatial-tour-controls")) return; // Ignore Next/Prev/Pause buttons
      const inHudPanel = e.target.closest("#spatial-callout, #info-panel, .spatial-callout, [id*='callout'], [id*='feature'], [class*='inspect'], button");
      if (inHudPanel && currentTourAudio && currentTourAudio.ended) {
        scheduleNextTourStep(TOUR_INTERACT_HOLD_MS);
      }
    });
    
    // Pre-warm the first 3 tour stops shortly after startup so first run has zero delay
    setTimeout(() => {
      try {
        const warmupList = buildCosmicTourPlaylist();
        [0, 1, 2].forEach(i => {
          if (warmupList[i]) {
            const prefix = warmupList[i].kind === "tier-intro" ? warmupList[i].data.title : warmupList[i].data.name;
            const txt = cleanNarrationText(`${prefix}. ${warmupList[i].data.summary}`);
            if (txt && !preloadedAudioUrls.has(txt)) {
            }
          }
        });
      } catch (e) {}
    }, 1500);

    window.toggleTourVoice = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      isTourVoiceMuted = !isTourVoiceMuted;
      const btn = document.getElementById("btn-tour-voice");
      const icon = document.getElementById("icon-tour-voice");
      if (isTourVoiceMuted) {
        stopTourAudio();
        if (btn) btn.className = "relative w-6 h-6 rounded-full bg-slate-900/60 border border-slate-600 hover:border-slate-400 flex items-center justify-center text-slate-400 hover:text-slate-200 transition transform hover:scale-110 cursor-pointer";
        if (icon) icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />';
      } else {
        if (btn) btn.className = "relative w-6 h-6 rounded-full bg-cyan-950/50 border border-cyan-500/50 hover:border-cyan-300 flex items-center justify-center text-cyan-300 transition transform hover:scale-110 shadow-[0_0_8px_rgba(6,182,212,0.3)] cursor-pointer";
        if (icon) icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />';
      }
    };


    // ==========================================
    // --- MASTER COSMIC TOUR CONTROLLER (FULL FEATURE SET) ---
    // ==========================================
    let isFirstTourRun = true;

    window.toggleCosmicTour = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      if (typeof ctx.isTourActive !== 'undefined' && ctx.isTourActive) {
        window.stopCosmicTour(e);
      } else {
        window.startCosmicTour();
      }
    };

    window.startCosmicTour = async function(requestedMode) {
      if (requestedMode === 'full' || requestedMode === 'highlights' || requestedMode === 'planets') {
        tourMode = requestedMode;
      } else if (!ctx.isTourActive) {
        tourMode = 'highlights';
      }
      if (typeof ctx.celestialObjects !== 'undefined' && ctx.celestialObjects.length === 0) {
        await fetchCatalog();
      }
      if (typeof buildCosmicTourPlaylist === 'function') {
        window.tourPlaylist = tourPlaylist = buildCosmicTourPlaylist(tourMode);
        if (!tourPlaylist || tourPlaylist.length === 0) return;
      }

      ctx.isTourActive = true;
      setTourActive(true);
      isTourPaused = false;
      window._preTourLabelsVisible = (typeof ctx.areLabelsVisible !== "undefined") ? Boolean(ctx.areLabelsVisible) : true;
      if (typeof ctx.areLabelsVisible !== "undefined" && ctx.areLabelsVisible) {
        if (typeof window.toggleLabels === "function") window.toggleLabels();
        if (typeof window.syncNovaVVisual === "function") window.syncNovaVVisual(false);
      }
      ctx.isSidebarUserHidden = false;
      ctx.isPlanetOverviewEnabled = true;
      window._spatialCalloutDismissedForMesh = null;
      setTravelPhase("traveling");
      const _staleSatLayer = document.getElementById("spatial-satellite-layer");
      const _staleSatSvg = document.getElementById("spatial-satellite-svg");
      if (_staleSatLayer) _staleSatLayer.classList.add("hidden");
      if (_staleSatSvg) _staleSatSvg.innerHTML = "";
      if (typeof updateSidebarToggleStyle === 'function') updateSidebarToggleStyle();
      tourIndex = 0;
      trackedStop3ThisTour = false;

      if (typeof applyZenUI === 'function') applyZenUI(true, true);
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }

      const spatialTourControls = document.getElementById("spatial-tour-controls");
      if (spatialTourControls) spatialTourControls.classList.remove("hidden");
      const sidebarTourCtrl = document.getElementById("sidebar-tour-controls");
      if (sidebarTourCtrl) sidebarTourCtrl.classList.remove("hidden");

      if (typeof updatePauseButtonIcon === 'function') updatePauseButtonIcon(false);
      if (typeof updateTourButtonStyle === 'function') updateTourButtonStyle(true);

      if (tourMode === 'full' && isFirstTourRun) {
        isFirstTourRun = false;
        inIntroSweep = true;
        sweepInterruptedByUser = false;
        syncTourTransportPill('NOVA · INTRO');
        if (typeof stopTourAudio === 'function') stopTourAudio();
        if (typeof clearTourTimers === 'function') clearTourTimers();

        const badgeEl = document.getElementById("tour-step-badge");
        const counterEl = document.getElementById("tour-step-counter");
        if (badgeEl) badgeEl.textContent = "NOVA";
        if (counterEl) counterEl.textContent = "INTRO";

        if (typeof TWEEN !== 'undefined' && typeof ctx.camera !== 'undefined' && typeof ctx.controls !== 'undefined') {
          stopActiveTourTween();
          ctx.isFlyingToTarget = true;
          ctx.controls.enabled = false; 

          const sweepStart = new THREE.Vector3(0, 1000, 1500);
          const sweepEnd = new THREE.Vector3(400, 600, 800); 
          
          ctx.camera.position.copy(sweepStart);
          const targetStart = new THREE.Vector3(0, 0, 0);
          ctx.controls.target.copy(targetStart);

          const tweenObj = { t: 0 };
          activeTourTween = new TWEEN.Tween(tweenObj)
            .to({ t: 1 }, 21000)
            .easing(TWEEN.Easing.Sinusoidal.InOut)
            .onUpdate(() => {
              ctx.camera.position.lerpVectors(sweepStart, sweepEnd, tweenObj.t);
              ctx.camera.lookAt(targetStart);
            })
            .onComplete(() => {
              activeTourTween = null;
              ctx.isFlyingToTarget = false;
              ctx.controls.enabled = true;
              if (typeof ctx.controls !== 'undefined' && ctx.controls) ctx.controls.autoRotate = true;
              if (typeof ctx.controls !== 'undefined' && ctx.controls) ctx.controls.autoRotateSpeed = 0.2;
            })
            .start();
        }

        const introAudio = new Audio('./audio/tour/intro.mp3');
        introAudio.preload = "auto";
        currentTourAudio = introAudio;

        introAudio.onended = () => {
          inIntroSweep = false;
          if (ctx.isTourActive && !isTourPaused && typeof window.executeTourStep === 'function') window.executeTourStep();
        };

        introAudio.onerror = (err) => {
          console.error("Failed to load intro audio.", err);
          if (ctx.isTourActive && !isTourPaused && typeof window.executeTourStep === 'function') window.executeTourStep();
        };

        introAudio.play().catch((err) => {
          if (ctx.isTourActive && !isTourPaused && typeof window.executeTourStep === 'function') window.executeTourStep();
        });
      } else {
        syncTourTransportPill();
        if (typeof window.executeTourStep === 'function') window.executeTourStep();
      }
    };

    window.stopCosmicTour = function(e) {
      removeHighlightCards();
      if (e && e.stopPropagation) e.stopPropagation();
      if (typeof stopTourAudio === 'function') stopTourAudio();
      ctx.isTourActive = false;
      inIntroSweep = false;
      sweepInterruptedByUser = false;
      setTourActive(false);
      syncTourTransportPill();
      isTourPaused = false;
      ctx.isSidebarUserHidden = false;
      if (typeof clearTourTimers === 'function') clearTourTimers();
      stopActiveTourTween();
      ctx.isFlyingToTarget = false;
      if (typeof ctx.controls !== 'undefined' && ctx.controls) {
        ctx.controls.enabled = true;
        if (typeof ctx.controls !== 'undefined' && ctx.controls) ctx.controls.autoRotate = false;
      }
      if (typeof updateTourButtonStyle === 'function') updateTourButtonStyle(false);

      const spatialTourControls = document.getElementById("spatial-tour-controls");
      if (spatialTourControls) spatialTourControls.classList.add("hidden");
      const sidebarTourCtrl = document.getElementById("sidebar-tour-controls");
      if (sidebarTourCtrl) sidebarTourCtrl.classList.add("hidden");

      if (typeof window._preTourLabelsVisible === "boolean" && typeof ctx.areLabelsVisible !== "undefined") {
        if (ctx.areLabelsVisible !== window._preTourLabelsVisible) {
          if (typeof window.toggleLabels === "function") window.toggleLabels();
          if (typeof window.syncNovaVVisual === "function") window.syncNovaVVisual(ctx.areLabelsVisible);
        }
        window._preTourLabelsVisible = null;
      }
      if (typeof window.dismissSpatialCallout === 'function') window.dismissSpatialCallout();
      if (typeof applyZenUI === 'function') applyZenUI(false);
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      if (typeof updateSidebarToggleStyle === 'function') updateSidebarToggleStyle();
    };

    window.nextTourStep = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      if (!ctx.isTourActive) return;
      stopActiveTourTween();
      inIntroSweep = false;
      sweepInterruptedByUser = false;
      isTourPaused = false;
      if (typeof updatePauseButtonIcon === 'function') updatePauseButtonIcon(false);
      if (typeof stopTourAudio === 'function') stopTourAudio();
      if (typeof clearTourTimers === 'function') clearTourTimers();
      if (typeof tourPlaylist !== 'undefined' && tourPlaylist.length > 0) {
        if ((tourMode === 'highlights' || tourMode === 'planets') && tourIndex + 1 >= tourPlaylist.length) {
          finishHighlightTour();
          return;
        }
        tourIndex = (tourIndex + 1) % tourPlaylist.length;
      }
      if (typeof window.executeTourStep === 'function') window.executeTourStep();
    };

    window.prevTourStep = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      if (!ctx.isTourActive) return;
      stopActiveTourTween();
      inIntroSweep = false;
      sweepInterruptedByUser = false;
      isTourPaused = false;
      if (typeof updatePauseButtonIcon === 'function') updatePauseButtonIcon(false);
      if (typeof stopTourAudio === 'function') stopTourAudio();
      if (typeof clearTourTimers === 'function') clearTourTimers();
      if (typeof tourPlaylist !== 'undefined' && tourPlaylist.length > 0) {
        tourIndex = (tourIndex - 1 + tourPlaylist.length) % tourPlaylist.length;
      }
      if (typeof window.executeTourStep === 'function') window.executeTourStep();
    };

    window.togglePauseCosmicTour = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      if (!ctx.isTourActive) return;
      isTourPaused = !isTourPaused;
      if (typeof updatePauseButtonIcon === 'function') updatePauseButtonIcon(isTourPaused);
      
      if (isTourPaused) {
        if (typeof clearTourTimers === 'function') clearTourTimers();
        if (currentTourAudio && !currentTourAudio.paused) currentTourAudio.pause();
      } else {
        if (currentTourAudio && currentTourAudio.paused && currentTourAudio.currentTime < (currentTourAudio.duration || Infinity)) {
          currentTourAudio.play().catch(() => {
            if (typeof scheduleNextTourStep === 'function') scheduleNextTourStep(5000);
          });
        } else if (inIntroSweep) {
          inIntroSweep = false;
          if (typeof window.executeTourStep === 'function') window.executeTourStep();
        } else {
          if (typeof scheduleNextTourStep === 'function') scheduleNextTourStep(2500);
        }
      }
      syncTourTransportPill();
    };

    // --- SYNCHRONIZED EXECUTE TOUR STEP ---
    window.executeTourStep = function() {
      removeHighlightCards();
      inIntroSweep = false;
      sweepInterruptedByUser = false;
      syncTourTransportPill();
      if (!ctx.isTourActive || isTourPaused) return;
      if (!tourPlaylist || tourPlaylist.length === 0) return;
      if (tourIndex >= tourPlaylist.length) {
        window.stopCosmicTour();
        return;
      }

      const step = tourPlaylist[tourIndex];
      if (typeof updateTourProgressUI === 'function') updateTourProgressUI();
      if (typeof clearTourTimers === 'function') clearTourTimers();

      // --- CRITICAL FIX 1: RESTORE UI PROGRESS TEXT ---
      // This string format ("1/35") is required to pass the isGuidedTourCurrentlyActive() 
      // regex check. Without it, the physical features panel and pointers shut down!
      const spatialTourControls = document.getElementById("spatial-tour-controls");
      if (spatialTourControls) spatialTourControls.classList.remove("hidden");
      
      const badgeEl = document.getElementById("tour-step-badge");
      const counterEl = document.getElementById("tour-step-counter");
      if (badgeEl) badgeEl.textContent = step.badge || "TOUR";
      if (counterEl) counterEl.textContent = (tourIndex + 1) + "/" + tourPlaylist.length;

      const setupAutoAdvance = () => {
        // Handled cleanly by speakTourNarration() -> scheduleNextTourStep(TOUR_POST_DWELL_MS)
      };

      if (step.kind === "tier-intro") {
        ctx.activeTargetMesh = null;
        ctx.activeTarget = step.data;
        if (typeof window.populateSpatialCallout === "function") window.populateSpatialCallout(step.data, true);
        if (typeof speakTourNarration === "function") speakTourNarration(step, step.dwellMs);
        setupAutoAdvance();
        
        if (typeof TWEEN !== 'undefined' && typeof ctx.camera !== 'undefined' && typeof ctx.controls !== 'undefined') {
          stopActiveTourTween();
          ctx.isFlyingToTarget = true;
          ctx.controls.enabled = false; 

          let startCam = ctx.camera.position.clone();
          if (tourIndex === 0 && !isFirstTourRun) {
             startCam = new THREE.Vector3(startCam.x, Math.max(startCam.y, 250), Math.max(startCam.z, 500));
          }
          
          const startTarget = ctx.controls.target.clone();
          const endTarget = step.targetPos ? new THREE.Vector3(step.targetPos.x, step.targetPos.y, step.targetPos.z) : new THREE.Vector3(0, 0, 0);
          const endCam = step.camPos ? new THREE.Vector3(step.camPos.x, step.camPos.y, step.camPos.z) : new THREE.Vector3(0, 1000, 1500);
          const cinematicDuration = step.dwellMs || 25000;

          const tweenObj = { t: 0 };
          activeTourTween = new TWEEN.Tween(tweenObj)
            .to({ t: 1 }, cinematicDuration)
            .easing(TWEEN.Easing.Sinusoidal.Out)
            .onUpdate(() => {
              ctx.camera.position.lerpVectors(startCam, endCam, tweenObj.t);
              ctx.camera.lookAt(startTarget.clone().lerp(endTarget, tweenObj.t));
            })
            .onComplete(() => {
              activeTourTween = null;
              ctx.isFlyingToTarget = false;
              ctx.controls.target.copy(endTarget); 
              ctx.controls.enabled = true; 
              if (typeof ctx.controls !== 'undefined' && ctx.controls) ctx.controls.autoRotate = true;
              if (typeof ctx.controls !== 'undefined' && ctx.controls) ctx.controls.autoRotateSpeed = 0.4;
            })
            .start();
        }

      } else if (step.kind === "object") {
        setTravelPhase("traveling");
        ctx.activeTarget = step.data;
        const targetMesh = step.mesh || (typeof ctx.celestialObjects !== 'undefined' ? ctx.celestialObjects.find(o => o.data?.name?.toLowerCase() === step.data?.name?.toLowerCase())?.mesh : null);
        ctx.activeTargetMesh = targetMesh;
        
        if (typeof window.populateSpatialCallout === "function") window.populateSpatialCallout(step.data, false);
        if (typeof speakTourNarration === "function") speakTourNarration(step, step.dwellMs);
        setupAutoAdvance();
        
        // --- CRITICAL FIX 2: USE NATIVE ZOOM FUNCTION ---
        // smoothFlyToTarget natively handles getWorldPosition() and calculates dynamic offsets perfectly!
        if (typeof window.smoothFlyToTarget === "function") {
          window.smoothFlyToTarget(2800);
        }
      }
    };

    // --- BULLETPROOF BUTTON BINDINGS ---
    const bindAllTourButtons = () => {
      const tourButton = document.getElementById("btn-cosmic-tour");
      if (tourButton && !tourButton.dataset.bound) {
        tourButton.dataset.bound = "true";
        tourButton.addEventListener("click", (e) => {
          e.preventDefault();
          window.toggleCosmicTour(e);
        });
      }

      const nxtBtn = document.getElementById("btn-tour-next");
      if (nxtBtn && !nxtBtn.dataset.bound) {
        nxtBtn.dataset.bound = "true";
        nxtBtn.addEventListener("click", (e) => {
          e.preventDefault();
          window.nextTourStep(e);
        });
      }

      const prvBtn = document.getElementById("btn-tour-prev");
      if (prvBtn && !prvBtn.dataset.bound) {
        prvBtn.dataset.bound = "true";
        prvBtn.addEventListener("click", (e) => {
          e.preventDefault();
          window.prevTourStep(e);
        });
      }
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", bindAllTourButtons);
    } else {
      bindAllTourButtons();
    }

    // === AUTONOMOUS OBSERVATORY STANDBY / SCREENSAVER SYSTEM ===
    let screensaverIdleTimer = null;
    let screensaverLingerTimer = null;
    let screensaverLastTargetIndex = -1;
    const SCREENSAVER_IDLE_TIMEOUT_MS = 60000; // 60s idle trigger

    function getScreensaverPool() {
      if (!ctx.celestialObjects || ctx.celestialObjects.length === 0) return [];
      return ctx.celestialObjects.filter(obj => {
        if (!obj || !obj.userData || !obj.userData.id) return false;
        const id = String(obj.userData.id).toLowerCase();
        return id !== "moon-orbit" && id !== "barycenter" && !id.includes("barycenter");
      });
    }

    function advanceScreensaverStep() {
      if (!ctx.isScreensaverActive) return;
      if (screensaverLingerTimer) {
        clearTimeout(screensaverLingerTimer);
        screensaverLingerTimer = null;
      }

      const pool = getScreensaverPool();
      if (pool.length === 0) return;

      let nextIdx = Math.floor(Math.random() * pool.length);
      if (pool.length > 1 && nextIdx === screensaverLastTargetIndex) {
        nextIdx = (nextIdx + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length;
      }
      screensaverLastTargetIndex = nextIdx;
      const targetMesh = pool[nextIdx];
      const targetData = targetMesh.userData;

      // Ensure all tiers visible so deep-space nodes render properly
      const tierNum = Number(targetData.tier) || 1;
      if (ctx.manualTierLock !== 0 && typeof filterTier === "function") {
        filterTier(0);
      }
      if (tierNum === 4 && !ctx.isCosmicWebVisible && typeof window.toggleCosmicWeb === "function") {
        window.toggleCosmicWeb();
      }

      ctx.activeTargetMesh = targetMesh;
      ctx.activeTarget = targetData;
      if (typeof window.dismissSpatialCallout === "function") {
        window.dismissSpatialCallout();
      }

      // Stop auto-rotation during cinematic flight
      if (typeof ctx.controls !== 'undefined' && ctx.controls) ctx.controls.autoRotate = false;

      // Slower, cinematic easing flight (5,200ms)
      const flightDuration = 5200;
      window.smoothFlyToTarget(flightDuration);

      // Linger and orbit slowly around the target for 12 seconds
      screensaverLingerTimer = setTimeout(() => {
        if (!ctx.isScreensaverActive) return;
        if (typeof ctx.controls !== 'undefined' && ctx.controls) ctx.controls.autoRotate = true;
        if (typeof ctx.controls !== 'undefined' && ctx.controls) ctx.controls.autoRotateSpeed = 0.42;

        // Schedule next random destination
        screensaverLingerTimer = setTimeout(() => {
          if (!ctx.isScreensaverActive) return;
          advanceScreensaverStep();
        }, 12000);
      }, flightDuration);
    }

    window.enterScreensaverMode = function() {
      if (ctx.isScreensaverActive) return;
      if (ctx.isTourActive) return;
      if (document.documentElement.classList.contains("is-booting")) return;

      ctx.isScreensaverActive = true;
      setScreensaverActive(true);
      document.documentElement.classList.add("screensaver-active");

      // Dismiss active spatial telemetry callout and close drawers
      if (typeof window.dismissSpatialCallout === "function") window.dismissSpatialCallout();
      if (typeof window.closeMapKey === "function") window.closeMapKey();
      const labelsLayer = document.getElementById("celestial-labels-layer");
      if (labelsLayer) labelsLayer.style.display = "none";

      advanceScreensaverStep();
    };

    window.exitScreensaverMode = function() {
      if (!ctx.isScreensaverActive) return;
      ctx.isScreensaverActive = false;
      setScreensaverActive(false);

      if (screensaverLingerTimer) {
        clearTimeout(screensaverLingerTimer);
        screensaverLingerTimer = null;
      }

      if (typeof ctx.controls !== 'undefined' && ctx.controls) ctx.controls.autoRotate = false;
      if (typeof window.dismissSpatialCallout === "function") {
        window.dismissSpatialCallout();
      }
      document.documentElement.classList.remove("screensaver-active");
      const labelsLayer = document.getElementById("celestial-labels-layer");
      if (labelsLayer && ctx.areLabelsVisible) labelsLayer.style.display = "block";

      if (typeof window.resetScreensaverTimer === "function") {
        window.resetScreensaverTimer();
      }
    };

    window.toggleScreensaverMode = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      if (ctx.isScreensaverActive) {
        window.exitScreensaverMode();
      } else {
        window.enterScreensaverMode();
      }
    };

    Object.defineProperty(window, "isScreensaverActive", {
      get() { return ctx.isScreensaverActive; },
      set(val) {
        if (val) window.enterScreensaverMode();
        else window.exitScreensaverMode();
      },
      configurable: true
    });

    window.resetScreensaverTimer = function() {
      if (screensaverIdleTimer) {
        clearTimeout(screensaverIdleTimer);
        screensaverIdleTimer = null;
      }
      if (!ctx.isScreensaverActive) {
        screensaverIdleTimer = setTimeout(() => {
          if (ctx.isTourActive) return;
          if (getSpatialActive()) return;
          if (document.documentElement.classList.contains("is-booting")) return;
          const mk = document.getElementById("map-key-drawer");
          if (mk && !mk.classList.contains("translate-x-[300px]")) return;
          if (typeof ctx.isTierMenuOpen !== "undefined" && ctx.isTierMenuOpen) return;

          window.enterScreensaverMode();
        }, SCREENSAVER_IDLE_TIMEOUT_MS);
      }
    };

    // Initialize idle timer
    window.resetScreensaverTimer();
}
