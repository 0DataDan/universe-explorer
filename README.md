# NOVA Observatory

**Live Application:** [nova-observatory.vercel.app](https://nova-observatory.vercel.app/)

**NOVA** is a **100% static, zero-backend 3D cosmic observatory** built with **Three.js**, **Vite**, **compiled Tailwind CSS**, and **on-device MediaPipe WASM** hand tracking. Explore four continuous cosmological scale tiers—from the Solar System and Orion Arm to the Local Group and Cosmic Web—with touchless spatial navigation, arrival-synced narrated tours, true-scale comparisons, and shareable coordinate deep links.

---

## Architecture Overview

NOVA runs entirely in the browser with **zero server runtime, zero databases, and zero user tracking**. All 3D shaders, orbital ephemerides, computer-vision inference, and pre-rendered narration assets execute locally on the client.

```text
Browser Client (100% Static — Vercel Edge CDN)
├── index.html & src/main.js          Bundled Vite entry + compiled Tailwind CSS
├── src/js/app.js                     WebGL bootstrap, pointer picking, labels & main RAF loop
├── src/js/scene-factory.js           2K satellite textures, 12k GPU-instanced asteroid belt & GLSL shaders
├── src/js/camera-controller.js       Orbital slewing, NASA jump timing, 3D attitude trackball & tier filter
├── src/js/spatial-hud.js             3D-to-2D telemetry projection, bright-surface scrims & surface hotspots
├── src/js/hand-control.js            On-device MediaPipe WASM hand tracking (GPU -> CPU fallback)
├── src/js/tour.js                    Arrival-synced static MP3 tour engine & interruptible camera sweeps
├── src/js/compare.js                 TRUE-SCALE COMPARISON stage (Tiers 1–4)
├── src/js/deeplink.js                Deterministic #target= / #tier= URL hash routing & COPY LINK
├── src/js/state.js                   Centralized EventTarget state machine & aria-live announcements
└── public/                           Static catalog.json, 2K planetary maps & pre-rendered MP3 narration
```

*(Local build-time helpers in `scripts/`—such as `fetch_nasa_textures.py`, `sync_nova_audio.py`, and `validate_catalog.py`—are strictly offline asset-generation tools and are never deployed or executed in production.)*

---

## Engineering Deep-Dives

### 1. Touchless Spatial Hand Control (`src/js/hand-control.js`)
- **On-Device WASM Inference:** Runs `@mediapipe/tasks-vision` Hand Landmarker directly in the browser with an automatic **`GPU → CPU` delegate fallback** and clear status separation between camera permission denials (`CAM DENIED`) and model/runtime errors (`MODEL LOAD FAILED`).
- **Signal Processing & Ergonomics:** Uses normalized pinch hysteresis, 2-frame gesture debounce with a zero-latency open-palm brake, 70/30 palm-pinch jitter damping, `dt`-independent exponential easing, and hoisted `THREE.Vector3` math to prevent per-frame GC churn.
- **Verifiable Local Privacy:** Camera frames never leave the device (`LOCAL CAMERA · NEVER UPLOADED` PiP badge and `Permissions-Policy: camera=(self)`).

### 2. Multi-Scale 3D Rendering & True-Scale Comparison (`scene-factory.js`, `compare.js`)
- **Logarithmic Scale Continuum:** Renders four cosmic tiers with a single-draw-call 12,000-rock GPU-instanced asteroid belt, custom GLSL solar & Fresnel atmosphere shaders, 2K planetary albedo/normal maps, and a logarithmic depth buffer (`0.005` to `95,000` units).
- **Pedagogical Clarity:** Pairs a clear logarithmic scale disclosure chip with an interactive **`COMPARE`** stage (`TRUE-SCALE COMPARISON`) so learners can inspect accurate relative sizes side by side.

### 3. Arrival-Synced Guided Tour & Accessibility (`tour.js`, `state.js`)
- **Zero-Latency Static Narration:** Pre-rendered MP3 narration clips in `public/audio/tour/` synchronize cleanly with camera arrivals and dwell timers.
- **Interruptible Camera Sweeps:** Dragging or scrolling during an intro or tier sweep immediately yields camera control back to the user while narration continues, backed by a floating top-center transport pill (`PAUSE / RESUME`, `NEXT`, `EXIT`).
- **Screen-Reader & Link Support:** Arrival transitions announce object telemetry via a polite `aria-live` region (`state.js`), and **`COPY LINK`** generates deterministic `#target=<id>` deep links gated on a `catalogReady` promise (`deeplink.js`).

### 4. Production Build & Security Hardening (`vite.config.js`, `vercel.json`)
- **Bundled Assets:** Three.js is split into a dedicated cached vendor chunk (`dist/assets/`), Tailwind CSS is compiled at build time, and critical obsidian-background CSS in `index.html` prevents initial white-flash FOUC.
- **Hardened HTTP Headers:** Deployed on Vercel with `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()`, and `Strict-Transport-Security`.

---

## Local Development

```bash
npm install
npm run dev
```

Build and preview the production bundle:

```bash
npm run build
npm run preview
```

## License

MIT
