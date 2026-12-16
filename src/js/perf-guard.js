// NOVA Adaptive WebGL Performance Watchdog, Context-Loss Recovery & Mobile Touch UX

export function initPerfAndMobileGuard(engine) {
  const isTouchViewport =
    window.matchMedia('(max-width: 768px)').matches ||
    window.matchMedia('(pointer: coarse)').matches;

  // -----------------------------------------------------------------------
  // 1. Mobile Touch OrbitControls Tuning
  // -----------------------------------------------------------------------
  function tuneTouchControls() {
    if (!engine.controls || !engine.renderer) return;
    engine.renderer.domElement.style.touchAction = 'none';
    if (isTouchViewport) {
      engine.controls.enableDamping = true;
      engine.controls.dampingFactor = 0.08;
      engine.controls.rotateSpeed = 0.68;
      engine.controls.zoomSpeed = -0.85;
      engine.controls.enablePan = false;
    }
  }
  tuneTouchControls();

  // -----------------------------------------------------------------------
  // 2. WebGL Context Loss & Restoration Recovery
  // -----------------------------------------------------------------------
  engine._contextLost = false;
  let recoveryBanner = null;

  function ensureRecoveryBanner() {
    if (recoveryBanner) return recoveryBanner;
    const el = document.createElement('div');
    el.id = 'nova-webgl-recovery-banner';
    el.setAttribute('role', 'alert');
    el.innerHTML = `
      <div class="nova-recovery-inner">
        <span class="nova-recovery-dot"></span>
        <span class="nova-recovery-text">WebGL graphics context paused — restoring 3D observatory…</span>
        <button type="button" class="nova-recovery-btn" id="nova-recovery-reload-btn">Reload</button>
      </div>
    `;
    document.body.appendChild(el);
    const btn = el.querySelector('#nova-recovery-reload-btn');
    if (btn) btn.addEventListener('click', () => window.location.reload());
    recoveryBanner = el;
    return el;
  }

  const canvas = engine.renderer?.domElement;
  if (canvas) {
    canvas.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault();
        engine._contextLost = true;
        const banner = ensureRecoveryBanner();
        banner.classList.add('is-visible');
        window.dispatchEvent(new CustomEvent('nova:webgl-context-lost'));
      },
      false
    );

    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        engine._contextLost = false;
        if (recoveryBanner) recoveryBanner.classList.remove('is-visible');
        if (engine.renderer) {
          const targetDpr = window._novaPerfMode?.tier === 'adaptive-low'
            ? 1
            : Math.min(window.devicePixelRatio || 1, 2);
          engine.renderer.setPixelRatio(targetDpr);
          engine.renderer.setSize(window.innerWidth, window.innerHeight);
        }
        if (typeof engine.onWindowResize === 'function') {
          engine.onWindowResize();
        }
        window.dispatchEvent(new CustomEvent('nova:webgl-context-restored'));
      },
      false
    );
  }

  // -----------------------------------------------------------------------
  // 3. Adaptive WebGL Frame-Time Watchdog (first 2s after boot)
  // -----------------------------------------------------------------------
  const WATCHDOG_WINDOW_MS = 2000;
  const MIN_SAMPLES = 20;
  const THRESHOLD_MS = 33.3; // < 30 FPS

  let watchdogDone = false;
  let watchdogStartMs = 0;
  let lastFrameMs = 0;
  const frameDeltas = [];

  function applyAdaptiveLowPower(medianMs) {
    if (!engine.renderer) return;

    // 1) Drop pixel ratio to 1.0
    engine.renderer.setPixelRatio(1);

    // 2) Scale down instanced asteroid belt counts by 60%
    let scaledMeshes = 0;
    if (engine.asteroidBelt && typeof engine.asteroidBelt.traverse === 'function') {
      engine.asteroidBelt.traverse((obj) => {
        if (obj.isInstancedMesh && obj.count > 120) {
          obj.count = Math.max(120, Math.floor(obj.count * 0.4));
          scaledMeshes++;
        }
      });
    }

    // 3) Tone down secondary glow / volumetric layers
    if (engine.oortCloudGroup) {
      engine.oortCloudGroup.visible = false;
    }
    if (engine.scene && typeof engine.scene.traverse === 'function') {
      engine.scene.traverse((obj) => {
        if (obj.isSprite && obj.material && obj.material.transparent && obj.material.opacity > 0.35) {
          obj.material.opacity *= 0.65;
        }
      });
    }

    window._novaPerfMode = {
      tier: 'adaptive-low',
      medianMs: Number(medianMs.toFixed(1)),
      dpr: 1,
      scaledMeshes,
    };

    window.dispatchEvent(
      new CustomEvent('nova:perf-degraded', { detail: window._novaPerfMode })
    );
    console.info('[NOVA PerfGuard] Low-FPS detected (median ' + medianMs.toFixed(1) + 'ms) — applied adaptive WebGL scaling.');
  }

  function stepPerfWatchdog(now) {
    if (watchdogDone || engine._contextLost) return;
    if (document.documentElement.classList.contains('is-booting')) return;
    if (document.hidden) {
      lastFrameMs = 0;
      return;
    }

    if (!watchdogStartMs) {
      watchdogStartMs = now;
      lastFrameMs = now;
      return;
    }

    const dt = now - lastFrameMs;
    lastFrameMs = now;

    // Ignore tab-switch or GC stalls > 250ms
    if (dt > 2 && dt < 250) {
      frameDeltas.push(dt);
    }

    if (now - watchdogStartMs >= WATCHDOG_WINDOW_MS && frameDeltas.length >= MIN_SAMPLES) {
      watchdogDone = true;
      const sorted = frameDeltas.slice().sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      if (median > THRESHOLD_MS) {
        applyAdaptiveLowPower(median);
      } else {
        window._novaPerfMode = {
          tier: 'standard',
          medianMs: Number(median.toFixed(1)),
          dpr: engine.renderer?.getPixelRatio?.() || 1,
        };
      }
    }
  }

  // -----------------------------------------------------------------------
  // 4. Mobile Touch Telemetry Bottom-Sheet Controller (<= 768px)
  // -----------------------------------------------------------------------
  function initMobileBottomSheet() {
    const layer = document.getElementById('spatial-telemetry-layer');
    const card = document.getElementById('spatial-callout-card');
    if (!layer || !card) return;

    // Inject grab handle at top of card (styled to show only on <= 768px)
    if (!document.getElementById('nova-mobile-sheet-handle')) {
      const handle = document.createElement('button');
      handle.id = 'nova-mobile-sheet-handle';
      handle.type = 'button';
      handle.setAttribute('aria-label', 'Expand or collapse telemetry sheet');
      handle.innerHTML = '<span class="nova-sheet-pill"></span>';
      card.insertBefore(handle, card.firstChild);

      // Tap handle to toggle peek vs expanded
      handle.addEventListener('click', (e) => {
        e.stopPropagation();
        card.classList.toggle('is-mobile-peek');
      });

      // Vertical swipe on handle: swipe down -> peek -> dismiss; swipe up -> expand
      let startY = 0;
      let tracking = false;

      handle.addEventListener(
        'touchstart',
        (e) => {
          if (e.touches.length !== 1) return;
          startY = e.touches[0].clientY;
          tracking = true;
        },
        { passive: true }
      );

      handle.addEventListener(
        'touchend',
        (e) => {
          if (!tracking) return;
          tracking = false;
          const endY = e.changedTouches[0]?.clientY ?? startY;
          const dy = endY - startY;
          if (dy > 48) {
            if (card.classList.contains('is-mobile-peek')) {
              if (typeof window.dismissSpatialCallout === 'function') {
                window.dismissSpatialCallout();
              }
            } else {
              card.classList.add('is-mobile-peek');
            }
          } else if (dy < -36) {
            card.classList.remove('is-mobile-peek');
          }
        },
        { passive: true }
      );
    }

    // Sync body class so #bottom-hud tucks away cleanly while mobile sheet is open
    function syncSheetBodyState() {
      const isMobile = window.innerWidth <= 768;
      const isOpen = isMobile && !layer.classList.contains('opacity-0');
      document.body.classList.toggle('nova-mobile-sheet-open', isOpen);
      if (!isOpen) {
        card.classList.remove('is-mobile-peek');
      }
    }

    const obs = new MutationObserver(syncSheetBodyState);
    obs.observe(layer, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', syncSheetBodyState);
    syncSheetBodyState();
  }

  initMobileBottomSheet();

  return {
    stepPerfWatchdog,
    tuneTouchControls,
  };
}
