// NOVA Camera Controller — Orbital Slewing, NASA Jump Timing, Attitude Trackball, Tier Filter & Odometer
import * as THREE from 'three';
import TWEEN from './tween-setup.js';
import { NOVA_NASA_DIST_AU, NOVA_NASA_DIST_LY } from './data/registries.js';
import { setDeepLinkTarget, setDeepLinkTier } from './deeplink.js';

export function createCameraController(engine) {
window.resetToSolCore = function() {
      const fromId = window._novaLastTargetId || ((engine.activeTarget && engine.activeTarget.id) ? String(engine.activeTarget.id).toLowerCase() : "sun");
      const jump = (typeof computeNasaJumpDistance === "function")
        ? computeNasaJumpDistance(fromId, "sun")
        : { value: 0, unit: "AU" };
      const durationMs = (typeof computeTravelDurationMs === "function")
        ? computeTravelDurationMs(jump)
        : 1500;

      window._novaLastTargetId = "sun";
      window._novaTravelState = {
        active: jump.value > 0,
        current: 0,
        total: jump.value,
        unit: jump.unit
      };

      const resetBtn = document.getElementById("btn-reset-sol");
      if (resetBtn) {
        resetBtn.classList.remove("reset-animating");
        void resetBtn.offsetWidth;
        resetBtn.classList.add("reset-animating");
        if (engine.resetAnimTimeout) clearTimeout(engine.resetAnimTimeout);
        engine.resetAnimTimeout = setTimeout(() => {
          resetBtn.classList.remove("reset-animating");
        }, durationMs + 50);
      }

      window.filterTier(0);
      setTimeout(engine.applyCharacteristicTexturesToScene, 200);
      setTimeout(engine.applyCharacteristicTexturesToScene, 1000);
      if (engine.sunMeshRef) {
        engine.activeTargetMesh = engine.sunMeshRef;
        engine.activeTarget = engine.sunMeshRef.userData;
      }

      TWEEN.removeAll();
      const startCam = engine.camera.position.clone();
      const endCam = new THREE.Vector3(0, 9.0, 13.0);
      const startTarget = engine.controls.target.clone();
      const endTarget = new THREE.Vector3(0, 0, 0);
      const tweenObj = { t: 0 };

      if (window.novaState) window.novaState.setTravelPhase("traveling");
      new TWEEN.Tween(tweenObj)
        .to({ t: 1 }, durationMs)
        .easing(TWEEN.Easing.Cubic.InOut)
        .onUpdate(() => {
          engine.camera.position.lerpVectors(startCam, endCam, tweenObj.t);
          engine.controls.target.lerpVectors(startTarget, endTarget, tweenObj.t);
          if (window._novaTravelState) {
            window._novaTravelState.current = window._novaTravelState.total * tweenObj.t;
            window._novaTravelState.active = tweenObj.t < 0.995;
          }
          if (typeof updateScaleSliderFromCamera === "function") {
            updateScaleSliderFromCamera();
          }
        })
        .onComplete(() => {
          if (window._novaTravelState) {
            window._novaTravelState.current = window._novaTravelState.total;
            window._novaTravelState.active = false;
          }
          if (typeof engine.controls !== "undefined" && engine.controls) engine.controls.enabled = true;
          if (window.novaState) window.novaState.setTravelPhase("arrived");
        })
        .start();
    };

window.novaGetCatalog = function() {
      return (typeof engine.celestialObjects !== "undefined" && Array.isArray(engine.celestialObjects)) ? engine.celestialObjects : [];
    };

window.novaGetTelemetry = function() {
      if (typeof engine.camera === "undefined" || typeof engine.controls === "undefined" || !engine.camera || !engine.controls) return null;
      const offset = engine.camera.position.clone().sub(engine.controls.target);
      const dist = offset.length();
      // Azimuth (0 - 359.9 deg) and Elevation (-90 - +90 deg) relative to ecliptic plane
      let az = (Math.atan2(offset.x, offset.z) * 180) / Math.PI;
      if (az < 0) az += 360;
      const horiz = Math.hypot(offset.x, offset.z);
      const el = (Math.atan2(offset.y, horiz) * 180) / Math.PI;
      const tier = (typeof engine.activeTarget !== "undefined" && engine.activeTarget && engine.activeTarget.tier) ? engine.activeTarget.tier : 1;
      return { az, el, dist, tier };
    };

window.novaSlewToMesh = function(mesh, override) {
      if (!mesh || !mesh.userData) return false;
      if (typeof engine.controls !== "undefined" && engine.controls) engine.controls.enabled = true;
      engine.activeTargetMesh = mesh;
      if (mesh.userData.id) setDeepLinkTarget(mesh.userData.id);
      if (typeof engine.isPlanetOverviewEnabled !== "undefined" && engine.isPlanetOverviewEnabled && typeof engine.openInspector === "function") {
        engine.openInspector(mesh.userData);
      } else {
        engine.activeTarget = mesh.userData;
        if (typeof window.dismissSpatialCallout === "function") window.dismissSpatialCallout();
      }
      window._novaFlyOverride = override || null;
      window.smoothFlyToTarget();
      return true;
    };

function computeNasaJumpDistance(fromId, toId) {
      const f = (fromId || "sun").toLowerCase();
      const t = (toId || "sun").toLowerCase();
      if (f === t) return { value: 0, unit: "AU" };
      if ((f === "earth" && t === "moon") || (f === "moon" && t === "earth")) {
        return { value: 384400, unit: "km" };
      }
      const fAU = NOVA_NASA_DIST_AU[f];
      const tAU = NOVA_NASA_DIST_AU[t];
      if (fAU !== undefined && tAU !== undefined) {
        return { value: Math.abs(tAU - fAU), unit: "AU" };
      }
      const fLy = NOVA_NASA_DIST_LY[f] !== undefined ? NOVA_NASA_DIST_LY[f] : (fAU !== undefined ? fAU / 63241.077 : 0);
      const tLy = NOVA_NASA_DIST_LY[t] !== undefined ? NOVA_NASA_DIST_LY[t] : (tAU !== undefined ? tAU / 63241.077 : 0);
      return { value: Math.abs(tLy - fLy), unit: "ly" };
    }

window._novaLastTargetId = window._novaLastTargetId || "sun";

window._novaTravelState = window._novaTravelState || { active: false, current: 0, total: 0, unit: "AU" };

function computeTravelDurationMs(jump) {
      if (!jump || !jump.value || jump.value <= 0) return 1500;
      let distAU = jump.value;
      if (jump.unit === "km") distAU = jump.value / 149597870.7;
      else if (jump.unit === "ly") distAU = jump.value * 63241.077;
      const logAU = Math.log10(Math.max(distAU, 0.0025));
      // Normalize from lunar distance (~-2.6) to observable-universe edge (~15.0)
      const norm = Math.max(0, Math.min(1, (logAU + 2.6) / 17.6));
      return Math.round(1300 + Math.pow(norm, 1.5) * 6900);
    }

window.smoothFlyToTarget = function(durationMs) {
      if (!engine.activeTargetMesh) return;
      const nextId = (engine.activeTarget && engine.activeTarget.id) ? String(engine.activeTarget.id).toLowerCase() : "sun";
      const jump = computeNasaJumpDistance(window._novaLastTargetId, nextId);
      window._novaLastTargetId = nextId;
      window._novaTravelState = { active: jump.value > 0, current: 0, total: jump.value, unit: jump.unit };
      const effectiveDuration = (typeof durationMs === "number" && durationMs > 0)
        ? durationMs
        : computeTravelDurationMs(jump);

      TWEEN.removeAll();
      engine.isFlyingToTarget = true;
      if (window.novaState) window.novaState.setTravelPhase("traveling");

      const startCamPos = engine.camera.position.clone();
      const startTargetPos = engine.controls.target.clone();

      
      const objRadius = (engine.activeTarget && engine.activeTarget.size) ? engine.activeTarget.size : 1.0;
      const targetId = (engine.activeTarget && engine.activeTarget.id) ? engine.activeTarget.id.toLowerCase() : '';
      const targetType = (engine.activeTarget && engine.activeTarget.type) ? engine.activeTarget.type.toLowerCase() : '';
      const targetTier = (engine.activeTarget && engine.activeTarget.tier) ? engine.activeTarget.tier : 1;

      // Data-driven camera framing from catalog.json (R4)
      const multiplier = (engine.activeTarget && typeof engine.activeTarget.cameraMultiplier === 'number')
        ? engine.activeTarget.cameraMultiplier
        : (targetTier >= 3 ? 9.0 : 3.2);

      const baseDist = Math.max(objRadius * multiplier, 4.2);
      let offsetDist = baseDist;
      if (window._novaFlyOverride) {
        const ov = window._novaFlyOverride;
        window._novaFlyOverride = null;
        const minSafe = Math.max(objRadius * 1.45, 1.8);
        if (typeof ov.radii === "number" && ov.radii > 0) {
          offsetDist = Math.max(objRadius * ov.radii, minSafe);
        } else if (typeof ov.zoom === "number" && ov.zoom > 0) {
          offsetDist = Math.max(baseDist / ov.zoom, minSafe);
        }
      }



      const viewDir = startCamPos.clone().sub(startTargetPos);
      if (viewDir.lengthSq() < 0.001) viewDir.set(0.6, 0.3, 0.8);
      viewDir.normalize();

      // Data-driven framing elevation (head-on relativistic framing when configured in catalog.json)
      const offsetVec = (engine.activeTarget && engine.activeTarget.framingMode === 'head-on')
        ? new THREE.Vector3(0, offsetDist * 0.08, offsetDist)
        : new THREE.Vector3(
            viewDir.x * offsetDist,
            Math.max(offsetDist * 0.28, 1.4),
            viewDir.z * offsetDist
          );

      const tweenObj = { t: 0 };
      new TWEEN.Tween(tweenObj)
        .to({ t: 1 }, effectiveDuration)
        .easing(TWEEN.Easing.Cubic.InOut)
        .onUpdate(() => {
          if (!engine.activeTargetMesh) return;
          const currentWorldPos = new THREE.Vector3();
          engine.activeTargetMesh.getWorldPosition(currentWorldPos);

          const desiredEndCam = currentWorldPos.clone().add(offsetVec);
          engine.camera.position.lerpVectors(startCamPos, desiredEndCam, tweenObj.t);
          engine.controls.target.lerpVectors(startTargetPos, currentWorldPos, tweenObj.t);
          engine.lastTrackedTargetPos.copy(currentWorldPos);
          if (window._novaTravelState) {
            window._novaTravelState.current = window._novaTravelState.total * tweenObj.t;
            window._novaTravelState.active = tweenObj.t < 0.995;
          }
        })
        .onComplete(() => {
          engine.isFlyingToTarget = false;
          if (typeof engine.controls !== "undefined" && engine.controls) engine.controls.enabled = true;
          if (engine.activeTargetMesh) {
            engine.activeTargetMesh.getWorldPosition(engine.lastTrackedTargetPos);
          }
          if (window.novaState) window.novaState.setTravelPhase("arrived");
        })
        .start();
    };

function setTierMenuOpen(open) {
      engine.isTierMenuOpen = open;
      const menu = document.getElementById("tier-vertical-menu");
      const btn0 = document.getElementById("btn-t0");
      if (!menu) return;
      if (open) {
        menu.classList.remove("tier-menu-closed", "hidden", "opacity-0", "translate-y-2", "pointer-events-none");
        menu.classList.add("tier-menu-open");
        if (btn0) btn0.setAttribute("aria-expanded", "true");
      } else {
        menu.classList.remove("tier-menu-open", "opacity-100", "translate-y-0", "pointer-events-auto");
        menu.classList.add("tier-menu-closed");
        if (btn0) btn0.setAttribute("aria-expanded", "false");
      }
    }

window.closeTierMenu = function() {
      setTierMenuOpen(false);
    };

window.toggleTierMenu = function(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const nextOpen = !engine.isTierMenuOpen;
      setTierMenuOpen(nextOpen);
      window.filterTier(0);
    };

window.selectTierFromMenu = function(tier, e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const nextTier = (engine.manualTierLock === tier) ? 0 : tier;
      window.filterTier(nextTier);
    };

document.addEventListener("pointerdown", (e) => {
      if (!engine.isTierMenuOpen) return;
      const group = document.getElementById("bottom-tier-group");
      if (group && !group.contains(e.target)) {
        setTierMenuOpen(false);
      }
    });

window.filterTier = function(tier) {
      engine.manualTierLock = tier;
      setDeepLinkTier(tier);
      for (let i = 0; i <= 4; i++) {
        const btn = document.getElementById(`btn-t${i}`);
        if (!btn) continue;
        if (i === tier || (i === 0 && engine.isTierMenuOpen && tier === 0)) {
          btn.className = engine.UNIFIED_TOGGLE_ACTIVE_CLASS;
        } else {
          btn.className = "relative w-8 h-8 rounded-full bg-slate-900/70 border border-slate-700/80 hover:border-cyan-400/60 flex items-center justify-center text-slate-400 hover:text-cyan-300 transition duration-300 transform hover:scale-110 shrink-0 cursor-pointer shadow-lg";
        }
      }

      engine.celestialObjects.forEach(mesh => {
        const isMatch = (tier === 0 || mesh.userData.tier === tier);
        mesh.visible = isMatch;
        if (mesh.userData.orbitLine) {
          mesh.userData.orbitLine.visible = isMatch;
        }
      });

      if (engine.sagAGroup) engine.sagAGroup.visible = (tier === 0 || tier === 2);
      if (engine.siriusBarycenterGroup) engine.siriusBarycenterGroup.visible = (tier === 0 || tier === 2);
      if (engine.alphaCentauriGroup) engine.alphaCentauriGroup.visible = (tier === 0 || tier === 2);
      if (engine.asteroidBelt) engine.asteroidBelt.visible = (tier === 0 || tier === 1);
      if (engine.oortCloudGroup) engine.oortCloudGroup.visible = (tier === 0 || tier === 1);
      if (engine.milkyWayGroup) engine.milkyWayGroup.visible = (tier === 0 || tier === 2);
      if (engine.andromedaGroup) engine.andromedaGroup.visible = (tier === 0 || tier === 3);
      if (engine.triangulumGroup) engine.triangulumGroup.visible = (tier === 0 || tier === 3);

      if (engine.cosmicWebGroup) {
        engine.cosmicWebGroup.visible = engine.isCosmicWebVisible;
      }

      if (!engine.isTourActive && engine.activeTarget && engine.activeTargetMesh && !engine.isNodeVisible(engine.activeTargetMesh)) {
        window.closeInspector();
      }
    };

function onScaleSliderInput(val) {
      engine.isDraggingSlider = true;
      const sliderVal = parseFloat(val); // 1.0 (left: zoomed out) to 4.0 (right: zoomed in)
      // Inverted exponential scale mapping: dragging left-to-right zooms in, right-to-left zooms out
      const t = (4.0 - sliderVal) / 3.0;
      const targetDist = engine.minZoomDist * Math.pow(engine.maxZoomDist / engine.minZoomDist, t);

      const diff = engine.camera.position.clone().sub(engine.controls.target);
      if (diff.lengthSq() < 0.001) diff.set(0, 1, 1);
      const dir = diff.normalize();

      engine.camera.position.copy(engine.controls.target.clone().add(dir.multiplyScalar(targetDist)));
      engine.controls.update();
      setTimeout(() => { engine.isDraggingSlider = false; }, 120);
    }

function updateScaleSliderFromCamera() {
      if (engine.isDraggingSlider) return;
      const slider = document.getElementById("scale-slider");
      if (!slider) return;
      const currentDist = engine.camera.position.distanceTo(engine.controls.target);
      const clampedDist = Math.max(engine.minZoomDist, Math.min(engine.maxZoomDist, currentDist));
      const t = Math.log(clampedDist / engine.minZoomDist) / Math.log(engine.maxZoomDist / engine.minZoomDist);
      const sliderVal = 4.0 - t * 3.0;
      slider.value = sliderVal.toFixed(3);
    }

function onWindowResize() {
      engine.camera.aspect = window.innerWidth / window.innerHeight;
      engine.camera.updateProjectionMatrix();
      engine.renderer.setSize(window.innerWidth, window.innerHeight);
    }

function updateOdometerReadout(camDist, tVal) {
      if (camDist < 120) {
        engine.odoMetric.textContent = "10^9 to 10^13 m";
        engine.odoDist.textContent = `${Math.max(0.05, (camDist / 50)).toFixed(2)} AU (Heliosphere)`;
        engine.odoTier.textContent = "Tier 1: Solar System";
      } else if (camDist < 550) {
        engine.odoMetric.textContent = "10^16 to 10^21 m";
        engine.odoDist.textContent = `${(camDist * 60).toFixed(0)} ly (Orion Arm)`;
        engine.odoTier.textContent = "Tier 2: Stellar Neighborhood";
      } else if (camDist < 1400) {
        engine.odoMetric.textContent = "10^22 to 10^24 m";
        engine.odoDist.textContent = `${(camDist * 0.05).toFixed(2)} Mly (Local Group)`;
        engine.odoTier.textContent = "Tier 3: Galaxies & Superclusters";
      } else {
        engine.odoMetric.textContent = "10^25 to 10^26 m";
        engine.odoDist.textContent = `${(camDist * 0.02).toFixed(1)} Gly (Observable Radius)`;
        engine.odoTier.textContent = "Tier 4: Deep Web & Horizon";
      }
    }

function updateAdaptiveScale(camDist) {
      let tVal = 1.0;
      if (camDist <= 120) {
        tVal = 1.0 + Math.max(0, (camDist - 5.0) / 115.0);
      } else if (camDist <= 550) {
        tVal = 2.0 + ((camDist - 120.0) / 430.0);
      } else {
        tVal = 3.0 + ((camDist - 550.0) / 14500.0);
      }

      if (!engine.isUserDraggingSlider) {
        const clampedT = Math.min(4.0, Math.max(1.0, tVal));
        engine.scaleSlider.value = (5.0 - clampedT).toFixed(4);
        updateOdometerReadout(camDist, tVal);
      }

      if (engine.cmbMaterial) {
        if (camDist < 1200) {
          engine.cmbMaterial.opacity = 0.0;
        } else if (camDist >= 2600) {
          engine.cmbMaterial.opacity = 0.075;
        } else {
          const norm = (camDist - 1200) / (2600 - 1200);
          const smooth = norm * norm * (3 - 2 * norm);
          engine.cmbMaterial.opacity = 0.075 * smooth;
        }
      }

      if (engine.cosmicWebGroup) {
        engine.cosmicWebGroup.visible = engine.isCosmicWebVisible;
      }
    }

  engine.computeNasaJumpDistance = computeNasaJumpDistance;
  engine.computeTravelDurationMs = computeTravelDurationMs;
  engine.setTierMenuOpen = setTierMenuOpen;
  engine.onScaleSliderInput = onScaleSliderInput;
  engine.updateScaleSliderFromCamera = updateScaleSliderFromCamera;
  engine.onWindowResize = onWindowResize;
  engine.updateOdometerReadout = updateOdometerReadout;
  engine.updateAdaptiveScale = updateAdaptiveScale;

  function mountAttitudeSphere() {
(function initNovaAttitudeSphere() {
      const canvas = document.getElementById("nova-attitude-sphere");
      if (!canvas) return;
      const ctx = canvas.getContext("2d");

      let isDraggingSphere = false;
      let dragMovedDistance = 0;
      let lastPointerX = 0;
      let lastPointerY = 0;
      let resetPulseAlpha = 0;

      // Project a 3D unit point (x, y, z) rotated by camera inverse orientation onto the 2D canvas
      function renderAttitudeSphere() {
        if (!ctx || typeof engine.camera === "undefined" || typeof engine.controls === "undefined") return;
        const w = canvas.width;
        const h = canvas.height;
        const cx = w * 0.5;
        const cy = h * 0.5;
        const radius = w * 0.44;

        ctx.clearRect(0, 0, w, h);

        // 1. Deep Obsidian Matte Sphere Base with Subtle Specular Top-Left Sheen
        const baseGrad = ctx.createRadialGradient(cx - radius * 0.32, cy - radius * 0.35, radius * 0.08, cx, cy, radius);
        baseGrad.addColorStop(0, "#1e293b");
        baseGrad.addColorStop(0.38, "#090d16");
        baseGrad.addColorStop(0.85, "#030509");
        baseGrad.addColorStop(1, "#0a192f");
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = baseGrad;
        ctx.fill();

        // Compute camera spherical orientation relative to controls.target
        const offset = engine.camera.position.clone().sub(engine.controls.target);
        const dist = Math.max(0.0001, offset.length());
        // Yaw (theta) around Y axis, Pitch (phi) from Y axis
        const yaw = Math.atan2(offset.x, offset.z);
        const pitch = Math.asin(Math.max(-1, Math.min(1, offset.y / dist)));

        const cosY = Math.cos(-yaw), sinY = Math.sin(-yaw);
        const cosP = Math.cos(pitch), sinP = Math.sin(pitch);

        function project3D(vx, vy, vz) {
          // Rotate by -yaw around Y
          const x1 = vx * cosY + vz * sinY;
          const z1 = -vx * sinY + vz * cosY;
          const y1 = vy;
          // Rotate by pitch around X
          const y2 = y1 * cosP - z1 * sinP;
          const z2 = y1 * sinP + z1 * cosP;
          const x2 = x1;
          return {
            sx: cx + x2 * radius,
            sy: cy - y2 * radius,
            z: z2
          };
        }

        // Helper to draw a great/small circle curve on the sphere with front/back depth shading
        function drawSphereCurve(pointGenerator, steps, frontStroke, backStroke, frontWidth, backWidth) {
          for (let pass = 0; pass < 2; pass++) {
            const isFrontPass = (pass === 1);
            ctx.beginPath();
            let penDown = false;
            for (let i = 0; i <= steps; i++) {
              const t = (i / steps) * Math.PI * 2;
              const v = pointGenerator(t);
              const p = project3D(v.x, v.y, v.z);
              const isFront = p.z >= -0.05;
              if (isFront === isFrontPass) {
                if (!penDown) {
                  ctx.moveTo(p.sx, p.sy);
                  penDown = true;
                } else {
                  ctx.lineTo(p.sx, p.sy);
                }
              } else {
                penDown = false;
              }
            }
            ctx.strokeStyle = isFrontPass ? frontStroke : backStroke;
            ctx.lineWidth = isFrontPass ? frontWidth : backWidth;
            ctx.stroke();
          }
        }

        // 2. Longitude Meridians (3 great circles at 0, 60, 120 deg)
        for (let m = 0; m < 3; m++) {
          const mAngle = (m * Math.PI) / 3;
          const cosM = Math.cos(mAngle), sinM = Math.sin(mAngle);
          drawSphereCurve(
            (t) => ({
              x: Math.sin(t) * cosM,
              y: Math.cos(t),
              z: Math.sin(t) * sinM
            }),
            48,
            m === 0 ? "rgba(148, 163, 184, 0.42)" : "rgba(148, 163, 184, 0.24)",
            "rgba(71, 85, 105, 0.12)",
            1.1,
            0.8
          );
        }

        // 3. Sub-Ecliptic Latitude Rings (+45 deg and -45 deg)
        [-0.707, 0.707].forEach((latY) => {
          const rLat = Math.sqrt(1 - latY * latY);
          drawSphereCurve(
            (t) => ({
              x: Math.cos(t) * rLat,
              y: latY,
              z: Math.sin(t) * rLat
            }),
            40,
            "rgba(148, 163, 184, 0.22)",
            "rgba(71, 85, 105, 0.08)",
            0.9,
            0.7
          );
        });

        // 4. Primary Ecliptic Equator Ring (Glowing Bioluminescent Cyan)
        drawSphereCurve(
          (t) => ({
            x: Math.cos(t),
            y: 0,
            z: Math.sin(t)
          }),
          56,
          "rgba(34, 211, 238, 0.92)",
          "rgba(34, 211, 238, 0.22)",
          1.75,
          1.0
        );

        // 5. North / South Celestial Pole Nodes (Zenith = Cyan, Nadir = Slate/Amber)
        const northPole = project3D(0, 1, 0);
        if (northPole.z > 0) {
          ctx.beginPath();
          ctx.arc(northPole.sx, northPole.sy, 2.3, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.shadowColor = "#22d3ee";
          ctx.shadowBlur = 6;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
        const southPole = project3D(0, -1, 0);
        if (southPole.z > 0) {
          ctx.beginPath();
          ctx.arc(southPole.sx, southPole.sy, 1.9, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(251, 191, 36, 0.85)";
          ctx.fill();
        }

        // 6. Center Attitude Crosshair Reticle (Fixed HUD Reference on Glass Surface)
        ctx.strokeStyle = isDraggingSphere ? "rgba(255, 255, 255, 0.85)" : "rgba(255, 255, 255, 0.35)";
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
        ctx.stroke();

        // 7. Outer Fresnel Rim Highlight (Obsidian Glass Edge + Reset Pulse)
        ctx.beginPath();
        ctx.arc(cx, cy, radius - 0.6, 0, Math.PI * 2);
        if (resetPulseAlpha > 0.01) {
          ctx.strokeStyle = `rgba(34, 211, 238, ${Math.min(1, 0.45 + resetPulseAlpha).toFixed(3)})`;
          ctx.lineWidth = 2.0;
          resetPulseAlpha *= 0.90;
        } else {
          ctx.strokeStyle = isDraggingSphere ? "rgba(34, 211, 238, 0.85)" : "rgba(226, 232, 240, 0.28)";
          ctx.lineWidth = 1.25;
        }
        ctx.stroke();
      }

      window.updateNovaAttitudeSphere = renderAttitudeSphere;

      // Pointer drag -> Rotate 3D camera around controls.target
      canvas.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        isDraggingSphere = true;
        dragMovedDistance = 0;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        if (canvas.setPointerCapture) {
          try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        }
        if (typeof TWEEN !== "undefined") TWEEN.removeAll();
      });

      window.addEventListener("pointermove", (e) => {
        if (!isDraggingSphere) return;
        const dx = e.clientX - lastPointerX;
        const dy = e.clientY - lastPointerY;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        dragMovedDistance += Math.hypot(dx, dy);

        if (typeof engine.camera !== "undefined" && typeof engine.controls !== "undefined") {
          const offset = engine.camera.position.clone().sub(engine.controls.target);
          const spherical = new THREE.Spherical().setFromVector3(offset);
          const rotateSpeed = 0.016;
          spherical.theta -= dx * rotateSpeed;
          spherical.phi = Math.max(0.08, Math.min(Math.PI - 0.08, spherical.phi - dy * rotateSpeed));
          offset.setFromSpherical(spherical);
          engine.camera.position.copy(engine.controls.target).add(offset);
          engine.camera.lookAt(engine.controls.target);
          engine.controls.update(); window._novaCamRef = engine.camera; window._novaCtrlRef = engine.controls; if (typeof engine.scene !== 'undefined') window._novaSceneRef = engine.scene;
          renderAttitudeSphere();
        }
      });

      function endSphereDrag(e) {
        if (!isDraggingSphere) return;
        isDraggingSphere = false;
        if (e && canvas.releasePointerCapture) {
          try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
        }
        // If clicked without dragging (< 4px movement), trigger smooth Sol / Attitude Reset!
        if (dragMovedDistance < 4.0) {
          resetPulseAlpha = 1.0;
          if (typeof window.resetToSolCore === "function") {
            window.resetToSolCore();
          }
        }
      }

      window.addEventListener("pointerup", endSphereDrag);
      window.addEventListener("pointercancel", endSphereDrag);
    })();
  }

  return {
    mountAttitudeSphere,
    computeNasaJumpDistance,
    computeTravelDurationMs,
    setTierMenuOpen,
    onScaleSliderInput,
    updateScaleSliderFromCamera,
    onWindowResize,
    updateOdometerReadout,
    updateAdaptiveScale,
  };
}
