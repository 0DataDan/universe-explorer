# NOVA Observatory

[![NOVA CI](https://github.com/0DataDan/universe-explorer/actions/workflows/ci.yml/badge.svg)](https://github.com/0DataDan/universe-explorer/actions/workflows/ci.yml)
![License: MIT](https://img.shields.io/badge/License-MIT-slate.svg)

**Live Application:** [nova-observatory.vercel.app](https://nova-observatory.vercel.app/)

![NOVA Observatory Preview](docs/preview.jpg)

**NOVA** is a **100% static, zero-backend 3D cosmic observatory** built with **Three.js**, **Vite**, **compiled Tailwind CSS**, and **on-device MediaPipe WASM** hand tracking. Explore 40 cataloged celestial bodies across four continuous cosmological scale tiers—from the Solar System and Orion Arm to the Local Group and Cosmic Web—with touchless spatial navigation, arrival-synced narrated tours (Quick Tour, 8 Planets, and Full Tour), true-scale comparisons, and clean `/object/:id` & `/compare/:a/:b` deep links with build-time OpenGraph social cards.

---

## Architecture Overview

NOVA originally started with a Python/FastAPI backend serving celestial data, and was refactored into a **100% static client-side architecture** on Vercel for zero-cost hosting, zero cold-start latency, and verifiable on-device webcam privacy.

```text
Browser Client (100% Static — Vercel Edge CDN)
├── index.html & src/main.js          Zero-FOUC critical paint seal + bundled Vite entry
├── src/js/app.js                     WebGL bootstrap, pointer picking, labels & RAF loop
├── src/js/scene-factory.js           2K planetary textures, 12k GPU-instanced asteroid belt & GLSL shaders
├── src/js/camera-controller.js       Orbital slewing, jump timing, 3D attitude trackball & tier filter
├── src/js/spatial-hud.js             3D-to-2D telemetry projection, bright-surface scrims & source citations
├── src/js/hand-control.js            On-device MediaPipe WASM hand tracking (GPU -> CPU fallback)
├── src/js/tour.js                    Arrival-synced static MP3 narration (Quick / 8 Planets / Full tours)
├── src/js/compare.js                 TRUE-SCALE COMPARISON stage across Tiers 1–4
├── src/js/deeplink.js                Clean /object/:id & /compare/:a/:b routing + COPY LINK
├── src/js/state.js                   Centralized EventTarget state machine & aria-live announcements
└── public/                           Static catalog.json (40 objects), 2K maps & pre-rendered MP3 audio
```

*(Offline build-time helpers in `scripts/`—`fetch_nasa_textures.py`, `sync_nova_audio.py`, `validate_catalog.py`, and `generate_og_routes.mjs`—are strictly local/CI tooling and are never deployed as a server.)*

---

## Performance & Asset Profile

Profiled in Chrome DevTools Performance panel on **Apple M1 (macOS, DPR 2, 300-frame continuous capture)**:

| Metric | Measured Result | Implementation Note |
| :--- | :--- | :--- |
| **Median Frame Time** | `16.70 ms` (60 Hz VSync) | `p95: 16.80 ms` during continuous orbital + HUD updates |
| **Draw Calls** | `44` | 12,000-rock asteroid belt batched into a single `THREE.InstancedMesh` |
| **Scene Geometry** | `176k` triangles · `31.5k` points | Logarithmic depth buffer (`0.005`–`95,000` scene units) |
| **Hosting & Runtime Cost** | `$0 / mo` | 100% static Vite bundle (`dist/`) + Vercel Edge CDN |
| **Camera Privacy** | `100% On-Device` | MediaPipe WASM inference; `Permissions-Policy: camera=(self)` |

---

## Engineering Deep-Dives

### 1. Touchless Spatial Hand Control (`src/js/hand-control.js`)
- **On-Device WASM Inference:** Runs `@mediapipe/tasks-vision` Hand Landmarker locally with an automatic **`GPU → CPU` delegate fallback** and explicit error separation (`CAM DENIED` vs `MODEL LOAD FAILED`).
- **Signal Processing:** Uses normalized pinch hysteresis, 2-frame debounce with a zero-latency open-palm brake, 70/30 palm-pinch jitter damping, `dt`-independent exponential easing, and hoisted `THREE.Vector3` math to avoid per-frame GC churn.

### 2. Multi-Scale 3D Rendering & True-Scale Comparison (`scene-factory.js`, `compare.js`)
- **Scale Honesty:** Displays a persistent logarithmic scale disclosure chip in the HUD paired with an interactive **`COMPARE`** stage (`TRUE-SCALE COMPARISON`) so users can inspect accurate relative radii side by side.
- **Custom Shaders:** Procedural GLSL solar convection shader, Fresnel planetary atmosphere shells, and 2K satellite albedo/normal maps.

### 3. Arrival-Synced Guided Tours & Deep Links (`tour.js`, `deeplink.js`, `state.js`)
- **Three Tour Modes:** 6-stop **Quick Tour**, 8-stop **Solar System (8 Planets) Tour**, and full **44-stop Cosmic Expedition** (40 bodies + 4 tier intros), with interruptible camera sweeps and interaction-aware dwell extension.
- **Clean URLs & Social Cards:** `scripts/generate_og_routes.mjs` emits per-object `/object/:id` and `/compare/:a/:b` HTML routes with OpenGraph metadata at build time.

---

## Things I Learned Along the Way

Because this was my first full 3D web application, most of the real engineering happened through debugging and refactoring:

1. **World vs. Local Coordinates (`getWorldPosition()`):** Planets and moons live inside nested orbital `THREE.Group` hierarchies, so pointing `OrbitControls` at `mesh.position` aimed at the local origin instead of the moving world-space body. Resolving coordinates via `getWorldPosition()` fixed camera targeting across all four tiers.
2. **Arrival-Synced Audio & Travel State Machine:** Early tour timers raced against camera flights and left stale HUD labels on screen. Replacing polling guards with a single `data-travel` state machine (`idle` / `traveling` / `arrived`) synchronized camera arrival, narration playback, and label visibility.
3. **Why Static Beat FastAPI Here:** Starting with FastAPI taught me API routing and data modeling, but moving the catalog and pre-rendered MP3s to static files cut hosting costs to `$0`, eliminated Render cold-start latency, and simplified deployment to a single `npm run build`.
4. **Zero-FOUC Deep-Link Reloads:** Moving from CDN Tailwind to Vite revealed a brief unstyled HUD flash on `/object/:id` reloads; adding a critical paint seal in `<head>` eliminated it cleanly.

---

## Known Limitations & Roadmap

- **Logarithmic Scale Exaggeration:** To keep planets and orbits visible simultaneously, body radii and orbital distances are compressed outside the `COMPARE` stage. A full True-Scale orbital distance toggle is deferred to a future release.
- **Pre-Rendered Synthetic Narration:** Tour audio clips are pre-rendered offline using `edge-tts` (`en-GB-SoniaNeural`) for zero-latency static playback; live closed captions (`CC`) and classroom reading-level toggles are planned for a future educational pass.
- **Low-Power Mobile / Chromebook Mode:** High-DPR shaders and MediaPipe WASM are tuned for modern desktop/mobile GPUs; adaptive quality stepping is on the roadmap.

---

## Data Sources & Attribution

- **Astronomical Data & Textures:** Catalog parameters, orbital facts, and imagery provenance are sourced from **NASA Solar System Exploration**, **NASA/JPL Small-Body Database**, **ESA Gaia / Hubble**, **NASA JWST**, **Event Horizon Telescope (EHT)**, and **NASA/IPAC Extragalactic Database (NED)**. Every entry in `public/catalog.json` includes `source`, `url`, `asOf`, and `imagery` (`observed`, `modeled`, or `illustrative`) fields validated in CI.
- **Tour Narration:** Audio clips in `public/audio/tour/` are synthetic speech generated offline via Microsoft Edge neural TTS (`edge-tts`) strictly for static educational playback.

---

## Local Development & Testing

```bash
npm install
npm run dev
```

Run catalog validation, automated Node tests, and the production build locally:

```bash
npm run validate
npm test
npm run build
npm run preview
```

## License

MIT — see [LICENSE](LICENSE).
