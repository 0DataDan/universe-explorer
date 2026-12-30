// NOVA 3D Scene Factory — Procedural & Satellite Textures, GPU Asteroid Belt, Shaders & Catalog Nodes
import * as THREE from 'three';
import {
  nasaTexCache, nasaBumpCache, noise3D, fbm3D, ridgedFbm3D,
  colorRamp, buildNASACanvasTexture, classifyMeshTextureKind
} from './textures.js';
import { createAnimatedSunMaterial, createAnimatedCoronaLayer } from './shaders/sun.js';
import { createRelativisticBlackHoleMaterial, createRelativisticJetMaterial } from './shaders/blackhole.js';
import { buildVolumetricCelestialStructures, createProceduralCloudTexture, createFbmNebulaTexture } from './volumetrics.js';
import { enforceSceneDepthOcclusion } from './depth-engine.js';

export function createSceneFactory(engine) {
function createRoundParticleTexture() {
      const canvas = document.createElement('canvas');
      canvas.width = 32;
      canvas.height = 32;
      const ctx = canvas.getContext('2d');
      const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 32, 32);
      return new THREE.CanvasTexture(canvas);
    }

function buildUniformCelestialSkybox() {
      engine.celestialSkyboxGroup = new THREE.Group();

      // Galactic-to-Ecliptic inclination (~60.2 deg) oriented so the band sweeps across the default view
      const galacticQuat = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0.38, -0.35, 0.62, 'YXZ')
      );
      const invGalacticMat = new THREE.Matrix3().setFromMatrix4(
        new THREE.Matrix4().makeRotationFromQuaternion(galacticQuat.clone().invert())
      );

      // 1. Procedural Observatory Sky Dome: subtle 3D fBm Milky Way band + Great Rift dust lane
      const domeGeo = new THREE.SphereGeometry(500, 48, 32);
      const domeMat = new THREE.ShaderMaterial({
        uniforms: {
          uInvGalacticMat: { value: invGalacticMat },
          uGalacticFade: { value: 1.0 }
        },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vDir;
          uniform mat3 uInvGalacticMat;
          uniform float uGalacticFade;

          float hash31(vec3 p) {
            p = fract(p * 0.1031);
            p += dot(p, p.yzx + 33.33);
            return fract((p.x + p.y) * p.z);
          }

          float noise3(vec3 x) {
            vec3 i = floor(x);
            vec3 f = fract(x);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
                  mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
              mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
                  mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
              f.z
            );
          }

          float fbm(vec3 p) {
            float v = 0.0;
            float a = 0.5;
            for (int i = 0; i < 4; i++) {
              v += a * noise3(p);
              p = p * 2.04 + vec3(13.7, -7.3, 5.1);
              a *= 0.5;
            }
            return v;
          }

          void main() {
            // Rotate view ray into galactic coordinates (100% locked to starfield quaternion)
            vec3 g = normalize(uInvGalacticMat * normalize(vDir));

            float lat = abs(g.y);
            // Wide diffuse galactic haze + tighter star-cloud core band
            float wideBand = exp(-lat * lat * 9.0);
            float coreBand = exp(-lat * lat * 32.0);

            // Multi-scale turbulent starlight clouds & dark Great Rift dust lane
            float clouds = fbm(g * 3.8 + vec3(0.0, g.y * 2.4, 0.0));
            float fineDetail = fbm(g * 10.5 + vec3(4.2, -1.8, 2.7));
            float dustNoise = fbm(g * 6.5 + vec3(-3.1, 1.4, 7.9));
            float rift = smoothstep(0.44, 0.70, dustNoise) * exp(-lat * lat * 62.0);

            // Subtle warmer Galactic Center direction
            float coreDir = pow(max(0.0, dot(normalize(vec3(g.x, g.y * 0.4, g.z)), normalize(vec3(0.22, 0.0, -0.97)))), 2.8);

            // Deep obsidian base -> muted dark-teal/indigo outer band -> faint warm core
            vec3 baseSpace = vec3(0.005, 0.009, 0.020);
            vec3 outerNebula = vec3(0.036, 0.078, 0.122);
            vec3 midClouds = vec3(0.078, 0.126, 0.182);
            vec3 bulgeTint = vec3(0.175, 0.138, 0.095);

            float nebulaMask = wideBand * (0.38 + 0.62 * clouds) + coreBand * fineDetail * 0.75;
            vec3 col = baseSpace;
            col += outerNebula * nebulaMask * 0.95;
            col += midClouds * coreBand * smoothstep(0.30, 0.76, clouds) * 0.85;
            col += bulgeTint * coreBand * coreDir * (0.45 + 0.55 * fineDetail) * 0.72;

            // Carve crisp dark Great Rift dust filaments across the galactic equator
            col *= (1.0 - rift * 0.65);

            // Ultra-faint high-latitude deep-space dust variation
            col += vec3(0.006, 0.011, 0.020) * smoothstep(0.45, 0.84, clouds) * (1.0 - wideBand * 0.6);

            // Fade Milky Way band and deep-sky haze smoothly to true void upon exiting the galaxy
            col *= uGalacticFade;

            gl_FragColor = vec4(col, 1.0);
          }
        `,
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false
      });

      const skyDome = new THREE.Mesh(domeGeo, domeMat);
      skyDome.renderOrder = -100;
      skyDome.frustumCulled = false;
      skyDome.raycast = () => {};
      engine.celestialSkyboxDomeMat = domeMat;
      engine.celestialSkyboxGroup.add(skyDome);

      // 2. Multi-Magnitude Observatory Starfield (24,000 stars: galactic band + full sky)
      const starCount = 24000;
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(starCount * 3);
      const col = new Float32Array(starCount * 3);
      const sizes = new Float32Array(starCount);
      const alphas = new Float32Array(starCount);
      const phases = new Float32Array(starCount);
      const isGalactic = new Float32Array(starCount);

      const radius = 480.0;
      const tmpVec = new THREE.Vector3();

      for (let i = 0; i < starCount; i++) {
        const i3 = i * 3;
        const inGalacticPlane = i < starCount * 0.54;

        let gx, gy, gz;
        if (inGalacticPlane) {
          // Gaussian concentration along the Milky Way equator
          const lon = Math.random() * Math.PI * 2;
          const u1 = Math.max(1e-6, Math.random());
          const u2 = Math.random();
          const gauss = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
          const lat = Math.max(-1.25, Math.min(1.25, gauss * 0.17));
          const cosLat = Math.cos(lat);
          gx = Math.cos(lon) * cosLat;
          gy = Math.sin(lat);
          gz = Math.sin(lon) * cosLat;
        } else {
          // Isotropic all-sky background
          const theta = Math.random() * Math.PI * 2;
          const phi = Math.acos(2.0 * Math.random() - 1.0);
          gx = Math.sin(phi) * Math.cos(theta);
          gy = Math.cos(phi);
          gz = Math.sin(phi) * Math.sin(theta);
        }

        // Rotate galactic star direction into ecliptic world space
        tmpVec.set(gx, gy, gz).applyQuaternion(galacticQuat).multiplyScalar(radius);
        pos[i3] = tmpVec.x;
        pos[i3 + 1] = tmpVec.y;
        pos[i3 + 2] = tmpVec.z;

        // Realistic stellar magnitude hierarchy (power-law brightness & size)
        const mag = Math.random();
        let sz, alpha;
        if (mag > 0.972) {
          // ~2.8% bright observatory anchor stars with soft radial halo
          sz = 3.2 + Math.random() * 2.1;
          alpha = 0.84 + Math.random() * 0.16;
        } else if (mag > 0.82) {
          // ~15% crisp medium stars
          sz = 1.9 + Math.random() * 1.1;
          alpha = 0.55 + Math.random() * 0.30;
        } else {
          // ~82% faint pinpoint background starlight
          sz = 1.0 + Math.random() * 0.85;
          alpha = 0.18 + Math.random() * 0.36;
        }
        sizes[i] = sz;
        alphas[i] = alpha;
        phases[i] = Math.random() * Math.PI * 2;
        isGalactic[i] = inGalacticPlane ? 1.0 : 0.0;

        // Blackbody spectral temperature tints (O/B blue-white, A/F white, G ivory, K/M warm amber)
        const spec = Math.random();
        if (spec < 0.16) {
          col[i3] = 0.68; col[i3 + 1] = 0.84; col[i3 + 2] = 1.00; // O/B blue-white
        } else if (spec < 0.48) {
          col[i3] = 0.90; col[i3 + 1] = 0.95; col[i3 + 2] = 1.00; // A/F crisp white
        } else if (spec < 0.78) {
          col[i3] = 1.00; col[i3 + 1] = 0.97; col[i3 + 2] = 0.90; // G solar ivory
        } else {
          col[i3] = 1.00; col[i3 + 1] = 0.82; col[i3 + 2] = 0.64; // K/M pale amber
        }
      }

      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
      geo.setAttribute('aIsGalactic', new THREE.BufferAttribute(isGalactic, 1));

      const starMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0.0 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
          uGalacticFade: { value: 1.0 },
          uDeepFieldFade: { value: 1.0 }
        },
        vertexShader: `
          attribute float aSize;
          attribute float aAlpha;
          attribute float aPhase;
          attribute float aIsGalactic;
          uniform float uTime;
          uniform float uPixelRatio;
          uniform float uGalacticFade;
          uniform float uDeepFieldFade;
          varying vec3 vColor;
          varying float vAlpha;
          varying float vHalo;

          void main() {
            vColor = color;
            float shimmer = 0.90 + 0.10 * sin(uTime * 1.15 + aPhase);
            float scaleFade = mix(uDeepFieldFade, uGalacticFade, aIsGalactic);
            vAlpha = aAlpha * shimmer * scaleFade;
            vHalo = smoothstep(2.4, 4.5, aSize);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_Position.z = gl_Position.w * 0.9999;
            gl_PointSize = aSize * uPixelRatio;
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          varying float vAlpha;
          varying float vHalo;

          void main() {
            vec2 uv = gl_PointCoord - vec2(0.5);
            float d = length(uv);
            if (d > 0.5) discard;

            float core = exp(-d * d * 26.0);
            float halo = exp(-d * d * 7.5) * 0.42 * vHalo;
            float alpha = clamp((core + halo) * vAlpha, 0.0, 1.0);
            gl_FragColor = vec4(vColor * (1.0 + core * 0.25), alpha);
          }
        `,
        transparent: true,
        vertexColors: true,
        blending: THREE.AdditiveBlending,
        depthTest: true,
        depthWrite: false
      });

      const pts = new THREE.Points(geo, starMat);
      pts.renderOrder = -99;
      pts.frustumCulled = false;
      pts.raycast = () => {};
      engine.celestialSkyboxGroup.add(pts);
      engine.celestialSkyboxStarMat = starMat;
      engine.scene.add(engine.celestialSkyboxGroup);

      // 3. Subtle Inner Solar System Zodiacal Dust Glow (warm ecliptic presence around the Sun)
      const zGeo = new THREE.PlaneGeometry(165, 165);
      const zMat = new THREE.ShaderMaterial({
        uniforms: {
          uOpacity: { value: 1.0 }
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec2 vUv;
          uniform float uOpacity;
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            if (r > 1.0) discard;
            float inner = exp(-r * r * 16.0) * 0.19;
            float outer = exp(-r * r * 4.2) * 0.042;
            vec3 col = mix(vec3(0.75, 0.42, 0.14), vec3(1.0, 0.68, 0.28), exp(-r * 3.2));
            float alpha = (inner + outer) * smoothstep(1.0, 0.55, r) * uOpacity;
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });

      const zodiacalPlane = new THREE.Mesh(zGeo, zMat);
      zodiacalPlane.rotation.x = -Math.PI / 2;
      zodiacalPlane.position.set(0, -0.35, 0);
      zodiacalPlane.raycast = () => {};
      engine.zodiacalGlowMesh = zodiacalPlane;
      engine.zodiacalGlowMat = zMat;
      engine.scene.add(zodiacalPlane);
    }

function createProceduralTexture(type) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');

      if (type === 'sun') {
        const grad = ctx.createLinearGradient(0, 0, 512, 256);
        grad.addColorStop(0, '#f59e0b');
        grad.addColorStop(0.5, '#fbbf24');
        grad.addColorStop(1, '#ea580c');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 256);
        for (let i = 0; i < 400; i++) {
          ctx.fillStyle = Math.random() > 0.5 ? 'rgba(254, 240, 138, 0.3)' : 'rgba(217, 119, 6, 0.25)';
          ctx.beginPath();
          ctx.arc(Math.random() * 512, Math.random() * 256, Math.random() * 12, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (type === 'stephenson') {
        const grad = ctx.createRadialGradient(256, 128, 10, 256, 128, 256);
        grad.addColorStop(0, '#f87171');
        grad.addColorStop(0.4, '#dc2626');
        grad.addColorStop(0.8, '#991b1b');
        grad.addColorStop(1, '#450a0a');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 256);
        for (let i = 0; i < 600; i++) {
          ctx.fillStyle = Math.random() > 0.6 ? 'rgba(254, 202, 202, 0.25)' : 'rgba(127, 29, 29, 0.35)';
          ctx.beginPath();
          ctx.arc(Math.random() * 512, Math.random() * 256, Math.random() * 16, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (type === 'sombrero') {
        const grad = ctx.createRadialGradient(256, 128, 5, 256, 128, 220);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.25, '#fef08a');
        grad.addColorStop(0.65, '#e2e8f0');
        grad.addColorStop(1, '#0f172a');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 256);
      } else if (type === 'earth') {
        ctx.fillStyle = '#0369a1';
        ctx.fillRect(0, 0, 512, 256);
        ctx.fillStyle = '#15803d';
        for (let i = 0; i < 28; i++) {
          ctx.beginPath();
          ctx.ellipse(Math.random() * 512, Math.random() * 256, 30 + Math.random() * 50, 15 + Math.random() * 30, Math.random(), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        for (let j = 0; j < 35; j++) {
          ctx.beginPath();
          ctx.arc(Math.random() * 512, Math.random() * 256, 12 + Math.random() * 25, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (type === 'jupiter') {
        for (let y = 0; y < 256; y += 8) {
          const bandColor = (y % 16 === 0) ? '#c2410c' : (y % 24 === 0) ? '#fef08a' : '#d97706';
          ctx.fillStyle = bandColor;
          ctx.fillRect(0, y, 512, 8);
        }
        ctx.fillStyle = '#991b1b';
        ctx.beginPath();
        ctx.ellipse(320, 165, 32, 18, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (type === 'mars') {
        ctx.fillStyle = '#b45309';
        ctx.fillRect(0, 0, 512, 256);
        ctx.fillStyle = '#78350f';
        for (let i = 0; i < 30; i++) {
          ctx.beginPath();
          ctx.arc(Math.random() * 512, Math.random() * 256, 15 + Math.random() * 30, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, 512, 18);
        ctx.fillRect(0, 238, 512, 18);
      } else if (type === 'uranus') {
        // True-color pale icy-cyan with subtle polar hood (preserving original banding)
        const grad = ctx.createLinearGradient(0, 0, 0, 256);
        grad.addColorStop(0, '#d8ecee');
        grad.addColorStop(0.3, '#b4dce3');
        grad.addColorStop(0.7, '#99ccd8');
        grad.addColorStop(1, '#cce5ea');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 256);
        for (let y = 60; y < 200; y += 18) {
          ctx.fillRect(0, y, 512, 3);
        }
      } else if (type === 'neptune') {
        // True-color muted azure/periwinkle (1989 Voyager 2 Great Dark Spot removed; methane cirrus streaks preserved)
        const grad = ctx.createLinearGradient(0, 0, 0, 256);
        grad.addColorStop(0, '#5b7db8');
        grad.addColorStop(0.5, '#7698d4');
        grad.addColorStop(1, '#5878b2');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 256);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        for (let i = 0; i < 18; i++) {
          const cx = Math.random() * 450;
          const cy = 100 + Math.random() * 110;
          ctx.fillRect(cx, cy, 35 + Math.random() * 45, 2);
        }
      }

      return new THREE.CanvasTexture(canvas);
    }

function makeFractalNodeSprite(colorHex, sizeMultiplier = 3.5) {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, 128, 128);

      const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, colorHex);
      gradient.addColorStop(0.35, colorHex);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);

      const texture = new THREE.CanvasTexture(canvas);
      const mat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        opacity: 0.85
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(sizeMultiplier, sizeMultiplier, 1.0);
      sprite.raycast = () => {};
      return sprite;
    }

function buildAsteroidBelt() {
      engine.asteroidBelt = new THREE.Group();
      const dpr = Math.min(2.2, window.devicePixelRatio || 1.0);

      // Creates a crisp, visible, neutral-toned floating asteroid/Kuiper belt with organic spacing
      function addVolumetricBeltLayer(parentGroup, grainCount, boulderCount, innerR, outerR, thickY, shadowHex, litHex, highlightHex, baseOpacity, boulderScale) {
        const geom = new THREE.BufferGeometry();
        const positions = new Float32Array(grainCount * 3);
        const aVisual = new Float32Array(grainCount * 4); // pointSize, brightness, shapeSeed, featherAlpha

        const spanR = outerR - innerR;

        for (let i = 0; i < grainCount; i++) {
          const i3 = i * 3;
          const i4 = i * 4;

          // Smooth bell-curve radial spread with subtle Kirkwood gaps and feathered stragglers
          let u = (Math.random() + Math.random()) * 0.5;
          if (Math.abs(u - 0.36) < 0.03 || Math.abs(u - 0.68) < 0.03) {
            u += (Math.random() - 0.5) * 0.16;
          }

          const radius = innerR + u * spanR + (Math.random() - 0.5) * (spanR * 0.14);
          const angle = Math.random() * Math.PI * 2.0;

          // 3D vertical floating thickness (core ecliptic layer + inclined floating halo)
          const isHalo = Math.random() < 0.25;
          const vSpread = isHalo ? thickY * 2.1 : thickY;
          const y = (Math.random() - 0.5) * 2.0 * vSpread * (0.35 + 0.65 * Math.random());

          positions[i3]     = Math.cos(angle) * radius;
          positions[i3 + 1] = y;
          positions[i3 + 2] = Math.sin(angle) * radius;

          // Visible multi-scale rock sizes: fine pebbles (2.2px) up to distinct craggy fragments (8.5px)
          const sizeRoll = Math.pow(Math.random(), 2.8);
          aVisual[i4]     = (2.1 + sizeRoll * 6.4) * dpr;
          aVisual[i4 + 1] = 0.78 + Math.random() * 0.45; // High albedo so neutral grey pops against black space!
          aVisual[i4 + 2] = Math.random() * 6.283185;

          // Keep center 80% strong (0.65 - 1.0) and gently feather only the outer 20% fringes
          const edgeDist = Math.min(u, 1.0 - u) * 2.0;
          const feather = Math.min(1.0, 0.38 + edgeDist * 0.95);
          const perRockAlpha = 0.55 + Math.random() * 0.45;
          aVisual[i4 + 3] = feather * perRockAlpha * (isHalo ? 0.72 : 1.0);
        }

        geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geom.setAttribute("aVisual", new THREE.BufferAttribute(aVisual, 4));

        const grainMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          depthTest: true,
          uniforms: {
            uShadowColor: { value: new THREE.Color(shadowHex) },
            uLitColor: { value: new THREE.Color(litHex) },
            uHighlightColor: { value: new THREE.Color(highlightHex) },
            uBaseOpacity: { value: baseOpacity }
          },
          vertexShader: [
            "attribute vec4 aVisual;",
            "varying vec3 vWorldPos;",
            "varying float vBrightness;",
            "varying float vSeed;",
            "varying float vFeather;",
            "void main() {",
            "  vec4 wp = modelMatrix * vec4(position, 1.0);",
            "  vWorldPos = wp.xyz;",
            "  vBrightness = aVisual.y;",
            "  vSeed = aVisual.z;",
            "  vFeather = aVisual.w;",
            "  vec4 mvPos = viewMatrix * wp;",
            "  gl_Position = projectionMatrix * mvPos;",
            "  float dist = max(2.0, -mvPos.z);",
            "  gl_PointSize = clamp(aVisual.x * (46.0 / pow(dist, 0.78)), 1.65, 9.5);",
            "}"
          ].join("\n"),
          fragmentShader: [
            "uniform vec3 uShadowColor;",
            "uniform vec3 uLitColor;",
            "uniform vec3 uHighlightColor;",
            "uniform float uBaseOpacity;",
            "varying vec3 vWorldPos;",
            "varying float vBrightness;",
            "varying float vSeed;",
            "varying float vFeather;",
            "void main() {",
            "  vec2 uv = gl_PointCoord * 2.0 - 1.0;",
            "  float c = cos(vSeed);",
            "  float s = sin(vSeed);",
            "  vec2 ruv = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y);",
            "  float ang = atan(ruv.y, ruv.x);",
            "  // Irregular faceted asteroid silhouette",
            "  float rockBoundary = 0.80 + 0.14 * cos(ang * 3.0 + vSeed) + 0.08 * sin(ang * 5.0 - vSeed * 2.0);",
            "  float rad = length(ruv) / max(0.38, rockBoundary);",
            "  if (rad > 1.0) discard;",
            "  vec3 sunDir = normalize(-vWorldPos);",
            "  vec2 sunScreen = normalize(vec2(sunDir.x + sunDir.z * 0.4, sunDir.y + 0.25));",
            "  float diff = clamp(0.48 + 0.68 * dot(-ruv, sunScreen), 0.22, 1.25);",
            "  float specRim = pow(clamp(1.0 - rad * 0.6, 0.0, 1.0), 1.8) * max(0.0, dot(-ruv, sunScreen));",
            "  float camDist = length(cameraPosition - vWorldPos);",
            "  float sunCamDist = length(cameraPosition);",
            "  // Keep far-side rocks legible (min 0.48) while foreground rocks pop at 1.15",
            "  float depthFade = clamp(1.25 - (camDist / max(12.0, sunCamDist * 1.75)) * 0.45, 0.48, 1.15);",
            "  float macroFade = 1.0 - smoothstep(280.0, 560.0, camDist);",
            "  // Subtle in standard overview (camDist ~25-45), full crispness when zoomed near Ceres/belt (camDist < 14)",
            "  float closeupBoost = mix(1.85, 1.0, smoothstep(7.0, 24.0, camDist));",
            "  vec3 col = mix(uShadowColor, uLitColor, clamp(diff * 0.85, 0.0, 1.0)) + uHighlightColor * specRim * 0.55;",
            "  col *= vBrightness * depthFade;",
            "  float edgeSoft = smoothstep(1.0, 0.52, rad);",
            "  float alpha = clamp(uBaseOpacity * closeupBoost * vFeather * depthFade * edgeSoft * macroFade, 0.0, 0.95);",
            "  if (alpha <= 0.004) discard;",
            "  gl_FragColor = vec4(col, alpha);",
            "}"
          ].join("\n")
        });

        const pts = new THREE.Points(geom, grainMat);
        pts.raycast = () => {};
        parentGroup.add(pts);

        // 2. Floating 3D Faceted Chondrite Boulders (InstancedMesh with neutral mineral sheen)
        const rockGeo = new THREE.IcosahedronGeometry(1.0, 1);
        const rockMat = new THREE.MeshStandardMaterial({
          color: highlightHex,
          emissive: litHex,
          emissiveIntensity: 0.28,
          roughness: 0.78,
          metalness: 0.15,
          flatShading: true,
          transparent: true,
          opacity: Math.min(0.82, baseOpacity * 0.95)
        });
        const instRocks = new THREE.InstancedMesh(rockGeo, rockMat, boulderCount);
        instRocks.raycast = () => {};
        const dummy = new THREE.Object3D();
        for (let b = 0; b < boulderCount; b++) {
          const u = (Math.random() + Math.random()) * 0.5;
          const r = innerR + u * spanR + (Math.random() - 0.5) * (spanR * 0.14);
          const a = Math.random() * Math.PI * 2.0;
          const y = (Math.random() - 0.5) * 2.1 * thickY;
          dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
          dummy.rotation.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
          const s = boulderScale * (0.45 + Math.pow(Math.random(), 2.2) * 1.25);
          dummy.scale.set(
            s * (0.65 + Math.random() * 0.70),
            s * (0.48 + Math.random() * 0.60),
            s * (0.65 + Math.random() * 0.70)
          );
          dummy.updateMatrix();
          instRocks.setMatrixAt(b, dummy.matrix);
        }
        instRocks.instanceMatrix.needsUpdate = true;
        parentGroup.add(instRocks);
      }

      // Layer A: MAIN ASTEROID BELT (Subtle dust veil behind 3D GPU rocks)
      addVolumetricBeltLayer(
        engine.asteroidBelt,
        900,           // Sparse background dust grains
        24,            // Minimal legacy boulders
        36.8, 47.4,    // Scaled 1.45x span between Mars (33.1) & Jupiter (54.4), centered on Ceres (42.1)
        4.20,          // Volumetric 3D vertical scatter enveloping Ceres's 10.59 deg inclination
        0x1e293b,      // Deep charcoal shadow
        0x64748b,      // Muted slate body
        0x94a3b8,      // Subtle sunlit edge
        0.11,          // Very subtle base opacity
        0.042
      );

      // Layer B: OUTER KUIPER BELT (Sparse outer dust veil)
      addVolumetricBeltLayer(
        engine.asteroidBelt,
        1100,          // Sparse outer planetesimal dust
        24,            // Minimal legacy boulders
        111.0, 144.0,  // Scaled 1.45x scattered zone beyond Neptune (105.9)
        4.50,          // High vertical inclination scatter
        0x1e293b,      // Deep charcoal shadow
        0x475569,      // Muted cool slate
        0x94a3b8,      // Soft silver rim
        0.16,          // Subtle legibility without visual clutter
        0.062
      );

      // === NOVA UPGRADE: 12,000-ROCK SINGLE-DRAW-CALL GPU INSTANCED ASTEROID FIELD ===
      (function addGPUInstancedAsteroids() {
        const TOTAL_ROCKS = 4200;
        const MAIN_COUNT = 2600;

        // Smoothly sculpted organic asteroid boulder geometry (indexed for seamless smooth shading)
        const rockGeo = new THREE.SphereGeometry(1.0, 14, 10);
        const posAttr = rockGeo.attributes.position;
        for (let i = 0; i < posAttr.count; i++) {
          const vx = posAttr.getX(i), vy = posAttr.getY(i), vz = posAttr.getZ(i);
          const len = Math.hypot(vx, vy, vz) || 1.0;
          const nx = vx / len, ny = vy / len, nz = vz / len;
          const macro = fbm3D(nx * 1.45 + 2.1, ny * 1.45 - 1.3, nz * 1.45 + 0.7, 3);
          const ridge = ridgedFbm3D(nx * 2.6 - 0.8, ny * 2.6 + 1.9, nz * 2.6 - 1.1, 2);
          const radius = 0.72 + macro * 0.42 + (ridge - 0.5) * 0.14;
          posAttr.setXYZ(i, nx * radius * 1.14, ny * radius * 0.78, nz * radius * 0.92);
        }
        rockGeo.computeVertexNormals();

        // Per-instance orbital & tumble attributes (computed 100% on GPU)
        const aOrbit  = new Float32Array(TOTAL_ROCKS * 4); // radius, startAngle, yOffset, angularSpeed
        const aTumble = new Float32Array(TOTAL_ROCKS * 4); // scale, tumbleX, tumbleY, albedo

        for (let i = 0; i < TOTAL_ROCKS; i++) {
          const isMain = i < MAIN_COUNT;
          const innerR = isMain ? 36.4 : 110.5;
          const outerR = isMain ? 47.8 : 145.0;
          const thickY = isMain ? 4.40 : 4.80;
          const baseScale = isMain ? 0.026 : 0.044;

          let u = (Math.random() + Math.random()) * 0.5;
          if (isMain && (Math.abs(u - 0.36) < 0.03 || Math.abs(u - 0.68) < 0.03)) {
            u += (Math.random() - 0.5) * 0.14;
          }
          const r = innerR + u * (outerR - innerR);
          const angle = Math.random() * Math.PI * 2.0;
          const yOff = (Math.random() - 0.5) * 2.0 * thickY * (0.3 + 0.7 * Math.random());

          // Kepler's 3rd Law differential angular speed (inner rocks orbit faster)
          const angSpeed = 1.65 / Math.pow(r, 1.5);

          const i4 = i * 4;
          aOrbit[i4]     = r;
          aOrbit[i4 + 1] = angle;
          aOrbit[i4 + 2] = yOff;
          aOrbit[i4 + 3] = angSpeed;

          const sizeRoll = Math.pow(Math.random(), 2.4);
          aTumble[i4]     = baseScale * (0.45 + sizeRoll * 2.35);
          aTumble[i4 + 1] = (Math.random() - 0.5) * 2.4;
          aTumble[i4 + 2] = (Math.random() - 0.5) * 2.4;
          aTumble[i4 + 3] = 0.55 + Math.random() * 0.55;
        }

        rockGeo.setAttribute("aOrbit",  new THREE.InstancedBufferAttribute(aOrbit, 4));
        rockGeo.setAttribute("aTumble", new THREE.InstancedBufferAttribute(aTumble, 4));

        const gpuBeltUniforms = {
          uTime: { value: 0.0 }
        };
        window._novaGpuBeltUniforms = gpuBeltUniforms;

        const gpuRockMat = new THREE.ShaderMaterial({
          uniforms: gpuBeltUniforms,
          vertexShader: `
            #include <common>
            #include <logdepthbuf_pars_vertex>
            attribute vec4 aOrbit;
            attribute vec4 aTumble;
            uniform float uTime;
            varying vec3 vWorldNormal;
            varying vec3 vWorldPos;
            varying vec3 vLocalPos;
            varying float vAlbedo;

            mat3 rotX(float a) {
              float c = cos(a), s = sin(a);
              return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c);
            }
            mat3 rotY(float a) {
              float c = cos(a), s = sin(a);
              return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
            }

            void main() {
              float r = aOrbit.x;
              float theta = aOrbit.y + uTime * aOrbit.w;
              vec3 center = vec3(cos(theta) * r, aOrbit.z, sin(theta) * r);

              // Per-instance triaxial proportions so nearby rocks never look identical
              vec3 shapeScale = vec3(
                0.78 + 0.44 * fract(sin(aOrbit.y * 19.1) * 43758.5453),
                0.74 + 0.42 * fract(sin(aTumble.y * 37.3 + aOrbit.x) * 24634.6345),
                0.78 + 0.44 * fract(sin(aTumble.z * 53.7 + aOrbit.y) * 19453.2134)
              );

              mat3 tumbleMat = rotY(uTime * aTumble.z + aOrbit.y) * rotX(uTime * aTumble.y);
              vec3 localPos = tumbleMat * (position * shapeScale * aTumble.x);
              vec3 worldPos = center + localPos;

              vWorldPos = worldPos;
              vWorldNormal = normalize(tumbleMat * (normal / shapeScale));
              vLocalPos = position + vec3(aOrbit.y * 3.7, aTumble.y * 5.1, aOrbit.x * 0.43);
              vAlbedo = aTumble.w;

              gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
              #include <logdepthbuf_vertex>
            }
          `,
          fragmentShader: `
            #include <common>
            #include <logdepthbuf_pars_fragment>
            varying vec3 vWorldNormal;
            varying vec3 vWorldPos;
            varying vec3 vLocalPos;
            varying float vAlbedo;

            float hash31(vec3 p) {
              p = fract(p * 0.1031);
              p += dot(p, p.yzx + 33.33);
              return fract((p.x + p.y) * p.z);
            }
            float vNoise(vec3 x) {
              vec3 i = floor(x), f = fract(x);
              f = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
                    mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
                mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
                    mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z
              );
            }

            void main() {
              #include <logdepthbuf_fragment>
              // Multi-scale procedural regolith pitting & mineral grit
              vec3 p = vLocalPos * 4.2;
              float n1 = vNoise(p);
              float n2 = vNoise(p * 2.6 + vec3(4.2, -1.9, 7.1));
              float n3 = vNoise(p * 6.2 - vec3(2.3, 5.4, -3.1));
              float craters = smoothstep(0.24, 0.52, n1 * 0.65 + n2 * 0.35);
              float grit = n2 * 0.55 + n3 * 0.45;

              vec3 grad = vec3(
                vNoise(p + vec3(0.08, 0.0, 0.0)) - n1,
                vNoise(p + vec3(0.0, 0.08, 0.0)) - n1,
                vNoise(p + vec3(0.0, 0.0, 0.08)) - n1
              );
              vec3 N = normalize(vWorldNormal + grad * 1.45);
              vec3 L = normalize(-vWorldPos); // Sun at origin
              vec3 V = normalize(cameraPosition - vWorldPos);

              float diff = smoothstep(-0.04, 0.92, dot(N, L));
              float ao = 0.58 + 0.42 * craters;

              // Matte C-type carbonaceous / S-type silicate asteroid regolith with deep vacuum shadow
              vec3 shadowCol = vec3(0.014, 0.016, 0.022) * ao;
              vec3 litCol    = mix(vec3(0.24, 0.23, 0.22), vec3(0.42, 0.39, 0.36), grit) * vAlbedo * ao;
              vec3 col = mix(shadowCol, litCol, 0.03 + 0.97 * diff);

              gl_FragColor = vec4(col, 1.0);
            }
          `
        });

        const gpuBeltMesh = new THREE.InstancedMesh(rockGeo, gpuRockMat, TOTAL_ROCKS);
        gpuBeltMesh.frustumCulled = false;
        gpuBeltMesh.raycast = () => {};
        engine.asteroidBelt.add(gpuBeltMesh);
      })();

      engine.scene.add(engine.asteroidBelt);
    }

function getOumuamuaPosition(t) {
      const x = 6.8 * Math.sinh(t);
      const z = 9.2 * Math.cosh(t) - 1.2;
      const y = x * 0.65 + Math.sin(t) * 2.8;
      return new THREE.Vector3(x, y, z);
    }

function renderCatalogNodes(onComplete) {
      let _nodeIdx = 0;
      let _finalized = false;

      // Reusable crisp JWST 6-point hexagonal diffraction-spike star sprite
      let _jwstSpikeTex = null;
      function createJWSTStarSprite(hexColor, size, opacity = 0.96) {
        if (!_jwstSpikeTex) {
          const c = document.createElement('canvas');
          c.width = 256;
          c.height = 256;
          const ctx = c.getContext('2d');
          const cx = 128, cy = 128;

          // Tight blazing pinpoint core + soft Airy halo
          const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 46);
          core.addColorStop(0.0,  'rgba(255,255,255,1.0)');
          core.addColorStop(0.10, 'rgba(255,255,255,0.95)');
          core.addColorStop(0.28, 'rgba(225,240,255,0.42)');
          core.addColorStop(0.65, 'rgba(180,215,255,0.08)');
          core.addColorStop(1.0,  'rgba(0,0,0,0.0)');
          ctx.fillStyle = core;
          ctx.fillRect(0, 0, 256, 256);

          // 6 primary hexagonal mirror diffraction spikes (60° apart) + 2 faint horizontal strut spikes
          const drawSpike = (angleRad, len, halfW, alpha) => {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(angleRad);
            const g = ctx.createLinearGradient(-len, 0, len, 0);
            g.addColorStop(0.0,  'rgba(255,255,255,0.0)');
            g.addColorStop(0.35, `rgba(230,242,255,${alpha * 0.35})`);
            g.addColorStop(0.5,  `rgba(255,255,255,${alpha})`);
            g.addColorStop(0.65, `rgba(230,242,255,${alpha * 0.35})`);
            g.addColorStop(1.0,  'rgba(255,255,255,0.0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(-len, 0);
            ctx.lineTo(0, -halfW);
            ctx.lineTo(len, 0);
            ctx.lineTo(0, halfW);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          };
          drawSpike(0, 118, 1.5, 0.88);
          drawSpike(Math.PI / 3, 118, 1.5, 0.88);
          drawSpike((2 * Math.PI) / 3, 118, 1.5, 0.88);
          drawSpike(Math.PI / 2, 62, 1.0, 0.34);

          _jwstSpikeTex = new THREE.CanvasTexture(c);
          _jwstSpikeTex.colorSpace = THREE.SRGBColorSpace;
          _jwstSpikeTex.needsUpdate = true;
        }
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: _jwstSpikeTex,
          color: new THREE.Color(hexColor),
          transparent: true,
          opacity,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        }));
        sp.scale.set(size, size, 1);
        sp.raycast = () => {};
        return sp;
      }

      // Reusable 3D volumetric FBM-warped shader for nebulae, Magellanic clouds, and cosmic filaments
      function createVolumetricCloudMaterial(opts = {}) {
        const sharedTime = (window.sunShaderUniforms && window.sunShaderUniforms.uTime)
          ? window.sunShaderUniforms.uTime
          : { value: 0.0 };
        return new THREE.ShaderMaterial({
          uniforms: {
            uTime:    sharedTime,
            uColCore: { value: new THREE.Color(opts.core !== undefined ? opts.core : 0xfff1f2) },
            uColMid:  { value: new THREE.Color(opts.mid  !== undefined ? opts.mid  : 0xec4899) },
            uColEdge: { value: new THREE.Color(opts.edge !== undefined ? opts.edge : 0x312e81) },
            uDensity: { value: opts.density !== undefined ? opts.density : 0.68 },
            uScale:   { value: opts.scale   !== undefined ? opts.scale   : 3.4 },
            uSeed:    { value: opts.seed    !== undefined ? opts.seed    : 1.0 }
          },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          vertexShader: `
            #include <common>
            #include <logdepthbuf_pars_vertex>
            varying vec3 vLocalPos;
            varying vec3 vWorldNormal;
            varying vec3 vViewDir;
            void main() {
              vLocalPos = normalize(position + vec3(1e-4));
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vWorldNormal = normalize(mat3(modelMatrix) * normal);
              vViewDir = normalize(cameraPosition - wp.xyz);
              gl_Position = projectionMatrix * viewMatrix * wp;
              #include <logdepthbuf_vertex>
            }
          `,
          fragmentShader: `
            #include <common>
            #include <logdepthbuf_pars_fragment>
            uniform float uTime;
            uniform vec3 uColCore;
            uniform vec3 uColMid;
            uniform vec3 uColEdge;
            uniform float uDensity;
            uniform float uScale;
            uniform float uSeed;
            varying vec3 vLocalPos;
            varying vec3 vWorldNormal;
            varying vec3 vViewDir;

            float hash31(vec3 p) {
              p = fract(p * vec3(443.897, 441.423, 437.195));
              p += dot(p, p.yzx + 19.19);
              return fract((p.x + p.y) * p.z);
            }
            float noise3(vec3 p) {
              vec3 i = floor(p), f = fract(p);
              f = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(mix(hash31(i), hash31(i+vec3(1,0,0)), f.x), mix(hash31(i+vec3(0,1,0)), hash31(i+vec3(1,1,0)), f.x), f.y),
                mix(mix(hash31(i+vec3(0,0,1)), hash31(i+vec3(1,0,1)), f.x), mix(hash31(i+vec3(0,1,1)), hash31(i+vec3(1,1,1)), f.x), f.y),
                f.z
              );
            }
            float fbm3(vec3 p) {
              float v = 0.0, a = 0.52;
              for (int i = 0; i < 4; i++) {
                v += a * noise3(p);
                p = p * 2.07 + vec3(9.2, -6.4, 5.7);
                a *= 0.5;
              }
              return v;
            }
            void main() {
              #include <logdepthbuf_fragment>
              float t = uTime * 0.04;
              vec3 p = vLocalPos * uScale + vec3(uSeed * 3.1, -uSeed * 1.9, uSeed * 2.3);
              vec3 q = vec3(
                fbm3(p + vec3(t, 0.0, -t)),
                fbm3(p + vec3(4.2, -t * 0.7, 1.8)),
                fbm3(p + vec3(-2.6, 3.1, t * 0.8))
              );
              float wisps = fbm3(p + q * 1.85);
              float ridges = pow(clamp(1.0 - abs(wisps * 2.0 - 1.0), 0.0, 1.0), 1.65);
              float ndotv = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
              float edgeSoft = pow(clamp(ndotv, 0.0, 1.0), 1.45);
              vec3 col = mix(uColEdge, uColMid, smoothstep(0.18, 0.68, wisps));
              col = mix(col, uColCore, smoothstep(0.62, 0.96, wisps * 0.7 + ridges * 0.35));
              float alpha = clamp((wisps * 0.62 + ridges * 0.38) * edgeSoft * uDensity, 0.0, 0.90);
              gl_FragColor = vec4(col * (0.76 + 0.52 * ridges), alpha);
            }
          `
        });
      }

      function buildSingleCatalogNode(item, index) {
        if (item.id === "oort-cloud") return;

        let material;
        let geometry = new THREE.SphereGeometry(item.size, 32, 32);

        if (item.id === "sun") {
          material = new THREE.MeshBasicMaterial({ map: createProceduralTexture('sun') });
        } else if (item.id === "stephenson-2-18") {
          material = new THREE.MeshBasicMaterial({ map: createProceduralTexture('stephenson') });
        } else if (item.id === "sombrero-galaxy") {
          material = new THREE.MeshBasicMaterial({ map: createProceduralTexture('sombrero') });
        } else if (item.id === "messier-87") {
          material = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.0, depthWrite: false });
        } else if (item.id === "ton-618") {
          item.size = Math.max(item.size || 65.0, 65.0);
          geometry = new THREE.SphereGeometry(item.size, 64, 64);
          material = new THREE.MeshBasicMaterial({
            color: 0x000000,
            depthWrite: true,
            depthTest: true
          });
        } else if (item.id === "earendel" || item.id === "smacs-0723") {
          material = new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.0, depthWrite: false });
        } else if (item.id === "earth") {
          material = new THREE.MeshBasicMaterial({ map: createProceduralTexture('earth') });
        } else if (item.id === "jupiter") {
          material = new THREE.MeshBasicMaterial({ map: createProceduralTexture('jupiter') });
        } else if (item.id === "mars") {
          material = new THREE.MeshBasicMaterial({ map: createProceduralTexture('mars') });
        } else if (item.id === "uranus") {
          material = new THREE.MeshBasicMaterial({ map: createProceduralTexture('uranus') });
        } else if (item.id === "neptune") {
          material = new THREE.MeshBasicMaterial({ map: createProceduralTexture('neptune') });
        } else if (item.id === "ceres") {
          material = new THREE.MeshBasicMaterial({ color: 0xd1d5db });
        } else if (item.id === "oumuamua") {
          geometry = new THREE.SphereGeometry(1.0, 96, 64);
          const posAttr = geometry.attributes.position;
          const S = item.size; // 0.28
          for (let i = 0; i < posAttr.count; i++) {
            const ux = posAttr.getX(i);
            const uy = posAttr.getY(i);
            const uz = posAttr.getZ(i);

            // Azimuth around the horizontal XZ perimeter for scalloped lobes (Screenshot 6.17.13 PM)
            const az = Math.atan2(uz, ux);
            const rHoriz = Math.sqrt(ux * ux + uz * uz);

            // 7 deep V-shaped radial clefts carving rounded lobes around the perimeter (Screenshot 6.17.13 PM)
            const lobeWave = Math.abs(Math.sin(az * 3.5 + 0.35 * Math.sin(az * 2.0)));
            const cleftGroove = (1.0 - Math.pow(lobeWave, 0.48)) * 0.22 * Math.pow(rHoriz, 0.75);

            // Asymmetric tapering along major X axis: chiseled prow (-X) & terraced tail (+X) (Screenshot 6.17.48 PM)
            const prowTaper = (ux < 0)
              ? (1.0 - 0.32 * Math.pow(-ux, 1.65))
              : (1.0 - 0.24 * Math.pow(ux, 1.35) - 0.06 * Math.floor(ux * 3.5));

            // Longitudinal striated ridges & diagonal side crevasses (Screenshot 6.17.48 PM)
            const striations = Math.sin(uz * 22.0 + ux * 6.0 + Math.sin(ux * 10.0) * 1.4) * 0.048;
            const crag1 = Math.sin(ux * 9.5 + uy * 7.2) * Math.cos(uz * 11.0 - ux * 5.4) * 0.065;
            const crag2 = Math.sin(ux * 21.0 - uz * 19.0 + uy * 15.0) * 0.028;
            const diagCrevasse = Math.exp(-Math.pow((ux * 0.85 + uy * 0.55 + 0.18) * 9.5, 2.0)) * 0.11
                               + Math.exp(-Math.pow((ux * 0.75 - uy * 0.60 - 0.22) * 10.5, 2.0)) * 0.09;

            // Prominent dorsal impact crater basin with raised rim on upper +Y surface (both screenshots)
            let craterDisp = 0.0;
            if (uy > 0.05) {
              const dxC = (ux + 0.12) / 0.28;
              const dzC = (uz - 0.03) / 0.24;
              const dC = Math.sqrt(dxC * dxC + dzC * dzC);
              if (dC < 0.88) {
                const nC = dC / 0.88;
                craterDisp = -(1.0 - nC * nC) * 0.38;
              } else if (dC < 1.32) {
                const rimPhase = ((dC - 0.88) / 0.44) * Math.PI;
                craterDisp = Math.sin(rimPhase) * 0.11;
              }
            }

            const radialMod = Math.max(0.42, 1.0 - cleftGroove + striations + crag1 + crag2 - diagCrevasse);
            const px = ux * S * 3.35 * (0.88 + 0.12 * radialMod);
            const pz = uz * S * 1.52 * prowTaper * radialMod;
            const py = (uy * (0.82 + 0.24 * radialMod) + craterDisp) * S * 0.54 * prowTaper;

            posAttr.setXYZ(i, px, py, pz);
          }
          geometry.computeVertexNormals();
          material = new THREE.MeshBasicMaterial({ color: 0xb93822 });
        } else if (item.id === "eagle-nebula") {
          material = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.85 });
        } else if (item.id === "sagittarius-a-star") {
          material = new THREE.MeshBasicMaterial({ color: 0x000000 });
        } else if (item.id === "crab-nebula") {
          material = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
        } else if (item.id === "bootes-void") {
          material = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            side: THREE.FrontSide,
            blending: THREE.AdditiveBlending,
            vertexShader: `
              #include <common>
              #include <logdepthbuf_pars_vertex>
              varying vec3 vWorldNormal;
              varying vec3 vViewDir;
              varying vec3 vLocalPos;
              void main() {
                vLocalPos = normalize(position);
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vWorldNormal = normalize(mat3(modelMatrix) * normal);
                vViewDir = normalize(cameraPosition - wp.xyz);
                gl_Position = projectionMatrix * viewMatrix * wp;
                #include <logdepthbuf_vertex>
              }
            `,
            fragmentShader: `
              #include <common>
              #include <logdepthbuf_pars_fragment>
              varying vec3 vWorldNormal;
              varying vec3 vViewDir;
              varying vec3 vLocalPos;
              void main() {
                #include <logdepthbuf_fragment>
                float ndotv = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
                float rim = pow(clamp(1.0 - ndotv, 0.0, 1.0), 3.4);
                float ripple = 0.72 + 0.28 * sin(vLocalPos.x * 11.0 + vLocalPos.y * 9.0) * cos(vLocalPos.z * 10.0);
                vec3 col = mix(vec3(0.16, 0.20, 0.42), vec3(0.36, 0.46, 0.88), rim);
                gl_FragColor = vec4(col, rim * ripple * 0.34);
              }
            `
          });
        } else {
          material = new THREE.MeshBasicMaterial({ color: item.color });
        }

        const mesh = new THREE.Mesh(geometry, material);
        mesh.userData = item;

        if (item.id === "sun") {
          engine.sunMeshRef = mesh;

          // === NOVA UPGRADE: JPL ECLIPTIC COORDINATE GRID ===
          if (!window._novaEclipticGrid) {
            const gridGroup = new THREE.Group();
            gridGroup.position.y = -0.04;
            const ringRadii = [12, 24, 42, 68, 105, 160, 240];
            ringRadii.forEach((r, idx) => {
              const pts = [];
              const segs = 128;
              for (let s = 0; s <= segs; s++) {
                const theta = (s / segs) * Math.PI * 2;
                pts.push(new THREE.Vector3(Math.cos(theta) * r, 0, Math.sin(theta) * r));
              }
              const rGeo = new THREE.BufferGeometry().setFromPoints(pts);
              const rMat = new THREE.LineBasicMaterial({
                color: idx % 2 === 0 ? 0xe2e8f0 : 0xfbbf24,
                transparent: true,
                opacity: idx % 2 === 0 ? 0.055 : 0.04,
                depthWrite: false
              });
              const rLine = new THREE.Line(rGeo, rMat);
              rLine.raycast = () => {};
              gridGroup.add(rLine);
            });

            // 15-degree radial azimuth ticks (optical instrument reticle)
            const tickPts = [];
            for (let deg = 0; deg < 360; deg += 15) {
              const rad = (deg * Math.PI) / 180;
              const isCardinal = deg % 90 === 0;
              const innerR = isCardinal ? 12 : 152;
              const outerR = 240;
              tickPts.push(
                new THREE.Vector3(Math.cos(rad) * innerR, 0, Math.sin(rad) * innerR),
                new THREE.Vector3(Math.cos(rad) * outerR, 0, Math.sin(rad) * outerR)
              );
            }
            const tickGeo = new THREE.BufferGeometry().setFromPoints(tickPts);
            const tickMat = new THREE.LineBasicMaterial({
              color: 0xcbd5e1,
              transparent: true,
              opacity: 0.045,
              depthWrite: false
            });
            const tickLines = new THREE.LineSegments(tickGeo, tickMat);
            tickLines.raycast = () => {};
            gridGroup.add(tickLines);

            window._novaEclipticGrid = gridGroup;
            engine.scene.add(gridGroup);
          }
        }

        // === NOVA UPGRADE: PHYSICALLY FEATHERED RAYLEIGH & DUST ATMOSPHERIC LIMBS ===
        const _fresnelAtmos = {
          earth:   { inner: 0x60a5fa, outer: 0x38bdf8, intensity: 0.95, scale: 1.075, power: 4.4, nightFloor: 0.03 },
          venus:   { inner: 0xfef3c7, outer: 0xfbbf24, intensity: 0.82, scale: 1.070, power: 3.8, nightFloor: 0.06 },
          mars:    { inner: 0xf4b686, outer: 0x9ec5fe, intensity: 0.78, scale: 1.055, power: 3.4, nightFloor: 0.02 },
          jupiter: { inner: 0xfef3c7, outer: 0xd6b88c, intensity: 0.34, scale: 1.042, power: 5.2, nightFloor: 0.02 },
          saturn:  { inner: 0xfef9c3, outer: 0xd9c28b, intensity: 0.32, scale: 1.042, power: 5.2, nightFloor: 0.02 },
          uranus:  { inner: 0xcffafe, outer: 0x67e8f9, intensity: 0.58, scale: 1.062, power: 4.5, nightFloor: 0.03 },
          neptune: { inner: 0x93c5fd, outer: 0x2563eb, intensity: 0.72, scale: 1.068, power: 4.3, nightFloor: 0.03 }
        };
        if (_fresnelAtmos[item.id]) {
          const cfg = _fresnelAtmos[item.id];
          const atmoGeo = new THREE.SphereGeometry(item.size * cfg.scale, 64, 48);
          const limbNdotV = Math.sqrt(Math.max(0.01, 1.0 - 1.0 / (cfg.scale * cfg.scale)));
          const atmoMat = new THREE.ShaderMaterial({
            uniforms: {
              uInnerColor: { value: new THREE.Color(cfg.inner) },
              uOuterColor: { value: new THREE.Color(cfg.outer) },
              uIntensity:  { value: cfg.intensity },
              uLimbNorm:   { value: limbNdotV },
              uFalloffPow: { value: cfg.power },
              uNightFloor: { value: cfg.nightFloor }
            },
            vertexShader: `
              #include <common>
              #include <logdepthbuf_pars_vertex>
              varying vec3 vWorldNormal;
              varying vec3 vWorldPos;
              void main() {
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vWorldPos = wp.xyz;
                vWorldNormal = normalize(mat3(modelMatrix) * normal);
                gl_Position = projectionMatrix * viewMatrix * wp;
                #include <logdepthbuf_vertex>
              }
            `,
            fragmentShader: `
              #include <common>
              #include <logdepthbuf_pars_fragment>
              uniform vec3 uInnerColor;
              uniform vec3 uOuterColor;
              uniform float uIntensity;
              uniform float uLimbNorm;
              uniform float uFalloffPow;
              uniform float uNightFloor;
              varying vec3 vWorldNormal;
              varying vec3 vWorldPos;
              void main() {
                #include <logdepthbuf_fragment>
                vec3 N = normalize(vWorldNormal);
                vec3 V = normalize(cameraPosition - vWorldPos);
                vec3 L = normalize(-vWorldPos); // Sun at origin
                // BackSide sphere: ndotv peaks right at planet horizon (uLimbNorm) and decays smoothly to 0 at outer edge
                float ndotv = abs(dot(N, V));
                float radial = clamp(ndotv / max(0.05, uLimbNorm), 0.0, 1.0);
                float halo = pow(radial, uFalloffPow);
                float ndotl = dot(N, L);
                float sunSide = smoothstep(-0.28, 0.50, ndotl);
                float twilightBand = smoothstep(-0.26, 0.04, ndotl) * (1.0 - smoothstep(0.04, 0.34, ndotl));
                vec3 col = mix(uOuterColor, uInnerColor, pow(radial, 1.4));
                float alpha = halo * (uNightFloor + (1.0 - uNightFloor) * sunSide + twilightBand * 0.16) * uIntensity;
                gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
              }
            `,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.BackSide
          });
          const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
          atmoMesh.name = item.id + "-atmosphere-shell";
          atmoMesh.raycast = () => {};
          mesh.add(atmoMesh);
        }

        if (item.id === "uranus") {
          mesh.rotation.z = (97.77 * Math.PI) / 180;
          const uInner = item.size * 1.38;
          const uOuter = item.size * 2.15;
          const uranusRingGeo = new THREE.RingGeometry(uInner, uOuter, 128);
          const uranusRingMat = new THREE.ShaderMaterial({
            uniforms: {
              uInnerR: { value: uInner },
              uOuterR: { value: uOuter }
            },
            vertexShader: `
              varying vec3 vLocalPos;
              void main() {
                vLocalPos = position;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: `
              uniform float uInnerR;
              uniform float uOuterR;
              varying vec3 vLocalPos;

              float ringStrand(float t, float center, float width, float strength) {
                return exp(-pow((t - center) / width, 2.0)) * strength;
              }

              void main() {
                float r = length(vLocalPos.xy);
                float t = clamp((r - uInnerR) / (uOuterR - uInnerR), 0.0, 1.0);
                float angle = atan(vLocalPos.y, vLocalPos.x);

                // Multi-stranded razor-thin, low-albedo Uranus ring system (6, 5, 4, alpha, beta, eta, gamma, delta, epsilon)
                float strands = 0.0;
                strands += ringStrand(t, 0.14, 0.012, 0.09);
                strands += ringStrand(t, 0.24, 0.010, 0.11);
                strands += ringStrand(t, 0.36, 0.009, 0.14);
                strands += ringStrand(t, 0.48, 0.011, 0.13);
                strands += ringStrand(t, 0.62, 0.009, 0.17);
                strands += ringStrand(t, 0.74, 0.010, 0.15);
                // Subtle, slightly asymmetric outer Epsilon ring
                float epsVar = 0.72 + 0.28 * sin(angle * 1.0 + 0.8);
                strands += ringStrand(t, 0.89, 0.015, 0.30 * epsVar);

                // Ultra-faint dark dust sheet between strands
                float dust = smoothstep(0.05, 0.25, t) * (1.0 - smoothstep(0.85, 1.0, t)) * 0.025;

                vec3 warmDust = vec3(0.34, 0.31, 0.30);
                vec3 icyRim   = vec3(0.42, 0.46, 0.50);
                vec3 col = mix(warmDust, icyRim, smoothstep(0.55, 0.95, t));

                float alpha = clamp(strands + dust, 0.0, 0.34);
                if (alpha < 0.006) discard;
                gl_FragColor = vec4(col, alpha);
              }
            `,
            side: THREE.DoubleSide,
            transparent: true,
            depthWrite: false
          });
          const uranusRing = new THREE.Mesh(uranusRingGeo, uranusRingMat);
          uranusRing.rotation.x = Math.PI / 2;
          uranusRing.raycast = () => {};
          mesh.add(uranusRing);
        }

        if (item.id === "sun") {
          const glow = ((s) => { window._novaSunGlowSprite = s; return s; })(makeFractalNodeSprite('rgba(255, 248, 232, 0.52)', item.size * 3.0));
          mesh.add(glow);
        } else if (item.id === "oumuamua") {
          // Faint ice-blue sublimating volatile / nitrogen outgassing mist (Screenshot 6.17.13 PM)
          const outgasTex = createProceduralCloudTexture((ctx, s) => {
            const cx = s * 0.5, cy = s * 0.5;
            const g = ctx.createRadialGradient(cx, cy, s * 0.04, cx, cy, s * 0.48);
            g.addColorStop(0.0, "rgba(186, 230, 253, 0.18)");
            g.addColorStop(0.38, "rgba(148, 198, 228, 0.09)");
            g.addColorStop(0.72, "rgba(100, 160, 200, 0.03)");
            g.addColorStop(1.0, "rgba(0, 0, 0, 0.0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(cx, cy, s * 0.48, 0, Math.PI * 2);
            ctx.fill();
          }, 128);
          const outgasSprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: outgasTex,
            transparent: true,
            opacity: 0.36,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          }));
          outgasSprite.scale.set(item.size * 3.8, item.size * 4.4, 1);
          outgasSprite.raycast = () => {};
          mesh.add(outgasSprite);
        } else if (item.id === "stephenson-2-18") {
          // Extreme M6 Red Hypergiant: deep crimson core glow + heavy extended dusty mass-loss shell
          const hypergiantGlow = makeFractalNodeSprite('rgba(185, 28, 28, 0.90)', item.size * 4.2);
          hypergiantGlow.raycast = () => {};
          mesh.add(hypergiantGlow);

          const outerDust = makeFractalNodeSprite('rgba(127, 29, 29, 0.45)', item.size * 6.8);
          outerDust.raycast = () => {};
          mesh.add(outerDust);

          const ejectaCount = 160;
          const ePos = new Float32Array(ejectaCount * 3);
          for (let k = 0; k < ejectaCount; k++) {
            const r = item.size * (1.35 + Math.pow(Math.random(), 1.2) * 2.2);
            const th = Math.random() * Math.PI * 2;
            const ph = Math.acos(2 * Math.random() - 1);
            ePos[k * 3]     = r * Math.sin(ph) * Math.cos(th);
            ePos[k * 3 + 1] = r * Math.cos(ph);
            ePos[k * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
          }
          const eGeo = new THREE.BufferGeometry();
          eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
          const ePts = new THREE.Points(eGeo, new THREE.PointsMaterial({
            color: 0xfb7185,
            size: item.size * 0.22,
            map: createRoundParticleTexture(),
            transparent: true,
            opacity: 0.55,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          }));
          ePts.raycast = () => {};
          mesh.add(ePts);
        } else if (item.id === "eagle-nebula") {
          // Volumetric JWST/Hubble Pillars of Creation: ionized teal-emerald shell + warm amber dust pillars + newborn stars
          const nebulaAura = makeFractalNodeSprite('rgba(16, 185, 129, 0.28)', item.size * 6.4);
          nebulaAura.raycast = () => {};
          mesh.add(nebulaAura);

          const eagleShell = new THREE.Mesh(
            new THREE.SphereGeometry(item.size * 2.6, 36, 28),
            createVolumetricCloudMaterial({ core: 0xa7f3d0, mid: 0x0d9488, edge: 0x1e3a8a, density: 0.44, scale: 3.1, seed: 2.4 })
          );
          eagleShell.scale.set(1.25, 1.05, 0.92);
          eagleShell.raycast = () => {};
          mesh.add(eagleShell);

          // Three sculpted molecular-dust Pillars of Creation with ionized golden-rust rims
          const pillars = [
            { x: -0.58, y: -0.15, z:  0.10, h: 2.35, r: 0.34, rz:  0.16 },
            { x:  0.04, y: -0.32, z: -0.06, h: 1.85, r: 0.28, rz:  0.10 },
            { x:  0.56, y: -0.52, z:  0.12, h: 1.35, r: 0.24, rz:  0.05 }
          ];
          pillars.forEach((p, idx) => {
            const pMesh = new THREE.Mesh(
              new THREE.CylinderGeometry(item.size * p.r * 0.48, item.size * p.r, item.size * p.h, 20, 8, false),
              createVolumetricCloudMaterial({ core: 0xfde68a, mid: 0xb45309, edge: 0x451a03, density: 0.72, scale: 4.5, seed: 5.5 + idx })
            );
            pMesh.position.set(p.x * item.size, p.y * item.size, p.z * item.size);
            pMesh.rotation.z = p.rz;
            pMesh.raycast = () => {};
            mesh.add(pMesh);
          });

          // Crisp embedded protostars at the pillar tips
          [
            { pos: [-0.42, 0.98, 0.14], s: 0.95, col: 0xbae6fd },
            { pos: [ 0.12, 0.56,-0.04], s: 0.80, col: 0xfef08a },
            { pos: [ 0.62, 0.14, 0.15], s: 0.72, col: 0xe0f2fe }
          ].forEach((st) => {
            const sp = createJWSTStarSprite(st.col, item.size * st.s, 0.92);
            sp.position.set(st.pos[0] * item.size, st.pos[1] * item.size, st.pos[2] * item.size);
            mesh.add(sp);
          });
        } else if (item.id === "sombrero-galaxy") {
          // Smooth shader-feathered Sombrero Galaxy (M104): luminous elliptical bulge + silhouetted dark dust lane + warm starlight disk
          const bulgeHalo = makeFractalNodeSprite('rgba(255, 244, 214, 0.42)', item.size * 4.8);
          bulgeHalo.raycast = () => {};
          mesh.add(bulgeHalo);

          const sombDiskGeo = new THREE.PlaneGeometry(item.size * 5.8, item.size * 5.8);
          const sombDiskMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            vertexShader: `
              #include <common>
              #include <logdepthbuf_pars_vertex>
              varying vec2 vUv;
              void main() {
                vUv = uv * 2.0 - 1.0;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                #include <logdepthbuf_vertex>
              }
            `,
            fragmentShader: `
              #include <common>
              #include <logdepthbuf_pars_fragment>
              varying vec2 vUv;
              void main() {
                #include <logdepthbuf_fragment>
                float r = length(vUv);
                if (r > 1.0) discard;
                float ang = atan(vUv.y, vUv.x);
                float spiral = 0.5 + 0.5 * sin(r * 28.0 + ang * 2.0) * cos(r * 14.0 - ang * 3.0);

                // Inner warm starlight glow + prominent silhouetted dark dust lane (0.50..0.74) + soft outer rim
                float innerDisk = smoothstep(0.18, 0.36, r) * (1.0 - smoothstep(0.50, 0.72, r));
                float dustBand  = smoothstep(0.46, 0.58, r) * (1.0 - smoothstep(0.68, 0.84, r));
                float outerRim  = smoothstep(0.64, 0.78, r) * pow(max(0.0, 1.0 - r), 1.6);

                vec3 starCol = vec3(1.0, 0.90, 0.70) * (0.85 + 0.25 * spiral);
                vec3 dustCol = vec3(0.07, 0.05, 0.04);
                vec3 col = mix(starCol, dustCol, dustBand * 0.92);
                float alpha = clamp(innerDisk * 0.65 + dustBand * 0.94 + outerRim * 0.75, 0.0, 0.96);
                gl_FragColor = vec4(col, alpha);
              }
            `
          });
          const sombDisk = new THREE.Mesh(sombDiskGeo, sombDiskMat);
          sombDisk.rotation.x = Math.PI / 2.22;
          sombDisk.raycast = () => {};
          mesh.add(sombDisk);
        } else if (item.id === "messier-87") {
          // 1. Giant Elliptical Galaxy (E0/E1) triaxial volumetric stellar halo
          const m87GalaxyMat = new THREE.ShaderMaterial({
            uniforms: {
              uSize:    { value: item.size },
              uColCore: { value: new THREE.Color(0xfff8e7) },
              uColMid:  { value: new THREE.Color(0xf6c478) },
              uColOuter:{ value: new THREE.Color(0x8c5624) }
            },
            transparent: true,
            depthWrite: false,
            side: THREE.FrontSide,
            blending: THREE.AdditiveBlending,
            vertexShader: `
              #include <common>
              #include <logdepthbuf_pars_vertex>
              varying vec3 vWorldNormal;
              varying vec3 vViewDir;
              varying float vCamDist;
              void main() {
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vec3 centerW = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
                vWorldNormal = normalize(mat3(modelMatrix) * normal);
                vViewDir = normalize(cameraPosition - wp.xyz);
                vCamDist = length(cameraPosition - centerW);
                gl_Position = projectionMatrix * viewMatrix * wp;
                #include <logdepthbuf_vertex>
              }
            `,
            fragmentShader: `
              #include <common>
              #include <logdepthbuf_pars_fragment>
              uniform float uSize;
              uniform vec3 uColCore;
              uniform vec3 uColMid;
              uniform vec3 uColOuter;
              varying vec3 vWorldNormal;
              varying vec3 vViewDir;
              varying float vCamDist;
              void main() {
                #include <logdepthbuf_fragment>
                float ndotv = clamp(dot(normalize(vWorldNormal), normalize(vViewDir)), 0.0, 1.0);
                float outerEnv = pow(ndotv, 2.35);
                float midBulge = pow(ndotv, 5.2);
                float nucleus  = pow(ndotv, 14.0);

                // Softly part the central starlight as the camera zooms into M87*
                float corePart = smoothstep(uSize * 1.4, uSize * 4.2, vCamDist);
                float haloDim  = mix(0.28, 1.0, corePart);

                vec3 col = mix(uColOuter, uColMid, smoothstep(0.05, 0.55, ndotv));
                col = mix(col, uColCore, smoothstep(0.45, 0.92, ndotv));

                float intensity = (outerEnv * 0.34 + midBulge * 0.52 + nucleus * 0.85 * corePart) * haloDim;
                gl_FragColor = vec4(col * intensity, clamp(intensity, 0.0, 0.92));
              }
            `
          });
          const m87GalaxyMesh = new THREE.Mesh(new THREE.SphereGeometry(item.size * 5.2, 48, 36), m87GalaxyMat);
          m87GalaxyMesh.scale.set(1.24, 0.92, 1.06);
          m87GalaxyMesh.rotation.set(0.18, 0.25, -0.22);
          m87GalaxyMesh.renderOrder = 3;
          m87GalaxyMesh.raycast = () => {};
          mesh.add(m87GalaxyMesh);

          // 2. Iconic M87 Globular Cluster Swarm (~480 ancient golden-ivory clusters)
          const gcCount = 480;
          const gcPos = new Float32Array(gcCount * 3);
          const gcCol = new Float32Array(gcCount * 3);
          const gcPal = [
            new THREE.Color(0xfff6e0),
            new THREE.Color(0xfde68a),
            new THREE.Color(0xfcd5a4),
            new THREE.Color(0xe2e8f0)
          ];
          for (let k = 0; k < gcCount; k++) {
            const u = Math.random();
            const r = item.size * (0.65 + Math.pow(u, 1.65) * 4.85);
            const th = Math.random() * Math.PI * 2;
            const ph = Math.acos(2 * Math.random() - 1);
            gcPos[k * 3]     = r * Math.sin(ph) * Math.cos(th) * 1.24;
            gcPos[k * 3 + 1] = r * Math.cos(ph) * 0.92;
            gcPos[k * 3 + 2] = r * Math.sin(ph) * Math.sin(th) * 1.06;
            const c = gcPal[k % gcPal.length];
            const b = 0.45 + Math.random() * 0.55;
            gcCol[k * 3] = c.r * b; gcCol[k * 3 + 1] = c.g * b; gcCol[k * 3 + 2] = c.b * b;
          }
          const gcGeo = new THREE.BufferGeometry();
          gcGeo.setAttribute('position', new THREE.BufferAttribute(gcPos, 3));
          gcGeo.setAttribute('color', new THREE.BufferAttribute(gcCol, 3));
          const gcPts = new THREE.Points(gcGeo, new THREE.PointsMaterial({
            vertexColors: true,
            size: item.size * 0.13,
            map: createRoundParticleTexture(),
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          }));
          gcPts.raycast = () => {};
          mesh.add(gcPts);

          // 3. Compact nested M87* Supermassive Black Hole + 5,000-ly relativistic synchrotron jet
          const m87CoreGroup = new THREE.Group();
          m87CoreGroup.rotation.set(0.26, 0.0, -0.52);
          mesh.add(m87CoreGroup);

          const m87BhR = item.size * 0.24;
          const m87BhMat = createRelativisticBlackHoleMaterial({
            horizonR: m87BhR,
            outerMult: 5.2,
            diskInner: 2.95,
            diskOuter: 11.8,
            colHot: 0xfff5d6,
            colMid: 0xf59e0b,
            colCool: 0x7c2d12,
            photonTint: 0xfde68a,
            dopplerStr: 0.72,
            brightness: 1.48,
            spinSpeed: 0.42
          });
          const m87BhMesh = new THREE.Mesh(new THREE.SphereGeometry(m87BhR * 5.2, 48, 36), m87BhMat);
          m87BhMesh.renderOrder = 4;
          m87BhMesh.raycast = () => {};
          m87CoreGroup.add(m87BhMesh);

          const jetLength = item.size * 8.6;
          const m87JetGeo = new THREE.ConeGeometry(item.size * 0.34, jetLength, 24, 1, true);
          const m87JetMat = createRelativisticJetMaterial({
            coreCol: 0xf0f9ff,
            sheathCol: 0x38bdf8,
            opacity: 0.94
          });
          const m87Jet = new THREE.Mesh(m87JetGeo, m87JetMat);
          m87Jet.position.set(0, m87BhR * 1.15 + jetLength * 0.5, 0);
          m87Jet.rotation.x = Math.PI;
          m87Jet.renderOrder = 5;
          m87Jet.raycast = () => {};
          m87CoreGroup.add(m87Jet);
        } else if (item.id === "ton-618") {
          const R = item.size; // 65.0 (Event horizon diameter = 130.0 units, larger than the entire Solar System)
          material.transparent = true;
          material.opacity = 0.0;
          material.depthWrite = false;
          engine.ton618PlasmaFlares = [];
          engine.ton618AccretionDisk = null;

          const ton618TiltGroup = new THREE.Group();
          ton618TiltGroup.rotation.set(0.22, 0.0, 0.34);
          mesh.add(ton618TiltGroup);

          const tonBhMat = createRelativisticBlackHoleMaterial({
            horizonR: R,
            outerMult: 5.5,
            diskInner: 2.90,
            diskOuter: 12.8,
            colHot: 0xe8f4ff,
            colMid: 0xfb923c,
            colCool: 0x7c1d12,
            photonTint: 0xfff5e0,
            dopplerStr: 0.78,
            brightness: 1.46,
            spinSpeed: 0.46
          });
          const tonBhMesh = new THREE.Mesh(new THREE.SphereGeometry(R * 5.5, 64, 48), tonBhMat);
          tonBhMesh.name = "ton618-relativistic-blackhole";
          tonBhMesh.renderOrder = 4;
          tonBhMesh.raycast = () => {};
          ton618TiltGroup.add(tonBhMesh);

          // Animated 3D Gravitational Swirl: orbiting stars & infalling tidal debris accelerated by TON 618's gravity well
          const tonSwarmCount = 420;
          const tonSwarmPos = new Float32Array(tonSwarmCount * 3);
          const tonSwarmCol = new Float32Array(tonSwarmCount * 3);
          const tonSwarmMeta = [];
          for (let k = 0; k < tonSwarmCount; k++) {
            const rNorm = 1.32 + Math.pow(Math.random(), 1.45) * 4.4;
            const rad = R * rNorm;
            const ang = Math.random() * Math.PI * 2;
            const incl = (Math.random() - 0.5) * 1.15;
            const speed = (0.022 / Math.pow(rNorm, 1.35)) * (0.8 + Math.random() * 0.4);
            tonSwarmMeta.push({ rad, ang, incl, speed, yPhase: Math.random() * Math.PI * 2 });
            tonSwarmPos[k * 3]     = Math.cos(ang) * rad;
            tonSwarmPos[k * 3 + 1] = Math.sin(ang) * rad * Math.sin(incl);
            tonSwarmPos[k * 3 + 2] = Math.sin(ang) * rad * Math.cos(incl);
            const c = (rNorm < 2.1) ? new THREE.Color(0xbae6fd) : ((k % 3 === 0) ? new THREE.Color(0xfdba74) : new THREE.Color(0xf8fafc));
            tonSwarmCol[k * 3] = c.r; tonSwarmCol[k * 3 + 1] = c.g; tonSwarmCol[k * 3 + 2] = c.b;
          }
          const tonSwarmGeo = new THREE.BufferGeometry();
          tonSwarmGeo.setAttribute('position', new THREE.BufferAttribute(tonSwarmPos, 3));
          tonSwarmGeo.setAttribute('color', new THREE.BufferAttribute(tonSwarmCol, 3));
          const tonSwarmPts = new THREE.Points(tonSwarmGeo, new THREE.PointsMaterial({
            size: R * 0.11,
            map: createRoundParticleTexture(),
            vertexColors: true,
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          }));
          tonSwarmPts.userData.swarmMeta = tonSwarmMeta;
          tonSwarmPts.raycast = () => {};
          ton618TiltGroup.add(tonSwarmPts);
          window._ton618Swarm = tonSwarmPts;

          // 3. Collimated Bipolar Relativistic Quasar Jets emerging cleanly from TON 618's rotational poles
          const tonJetLen = R * 9.5;
          const tonJetGeo = new THREE.ConeGeometry(R * 0.46, tonJetLen, 28, 1, true);
          const tonJetNorth = new THREE.Mesh(
            tonJetGeo,
            createRelativisticJetMaterial({ coreCol: 0xf8fafc, sheathCol: 0x6366f1, opacity: 0.88 })
          );
          tonJetNorth.position.set(0, R * 1.18 + tonJetLen * 0.5, 0);
          tonJetNorth.rotation.x = Math.PI;
          tonJetNorth.renderOrder = 5;
          tonJetNorth.raycast = () => {};
          ton618TiltGroup.add(tonJetNorth);

          const tonJetSouth = new THREE.Mesh(
            tonJetGeo,
            createRelativisticJetMaterial({ coreCol: 0xe0e7ff, sheathCol: 0x4f46e5, opacity: 0.62 })
          );
          tonJetSouth.position.set(0, -(R * 1.18 + tonJetLen * 0.5), 0);
          tonJetSouth.renderOrder = 5;
          tonJetSouth.raycast = () => {};
          ton618TiltGroup.add(tonJetSouth);

          // 5. Dense Surrounding Background Starfield Outside the Event Horizon & Ring (Screenshot 5.39.28 PM)
          const starCount = 480;
          const starPos = new Float32Array(starCount * 3);
          const starCol = new Float32Array(starCount * 3);
          const palette = [
            new THREE.Color(0xffffff),
            new THREE.Color(0xfef08a),
            new THREE.Color(0xfde68a),
            new THREE.Color(0xbae6fd),
            new THREE.Color(0xfdba74)
          ];
          for (let i = 0; i < starCount; i++) {
            const ang = Math.random() * Math.PI * 2;
            const rad = R * (2.15 + Math.pow(Math.random(), 0.75) * 3.85);
            const zSpread = (Math.random() - 0.5) * R * 1.8;
            starPos[i * 3]     = Math.cos(ang) * rad;
            starPos[i * 3 + 1] = Math.sin(ang) * rad;
            starPos[i * 3 + 2] = zSpread;
            const c = palette[i % palette.length];
            const b = 0.55 + Math.random() * 0.45;
            starCol[i * 3]     = c.r * b;
            starCol[i * 3 + 1] = c.g * b;
            starCol[i * 3 + 2] = c.b * b;
          }
          const starGeo = new THREE.BufferGeometry();
          starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
          starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
          const starMat = new THREE.PointsMaterial({
            size: R * 0.048,
            map: createRoundParticleTexture(),
            vertexColors: true,
            transparent: true,
            opacity: 0.90,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          });
          const starPts = new THREE.Points(starGeo, starMat);
          starPts.raycast = () => {};
          mesh.add(starPts);
        } else if (item.id === "earendel") {
          // JWST Sunrise Arc: continuous gravitationally lensed crimson-amber filament + mirrored star-cluster knots + blue-white B-type pinpoint star
          const arcSpan = item.size * 6.4;
          const arcCurve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(-arcSpan * 0.44, -arcSpan * 0.88, -arcSpan * 0.08),
            new THREE.Vector3(arcSpan * 0.07, 0.0, arcSpan * 0.10),
            new THREE.Vector3(arcSpan * 0.42, arcSpan * 0.90, -arcSpan * 0.06)
          );

          // Continuous glowing lensed galaxy filament (feathered at ends & edges, no beaded dots)
          const tubeGeo = new THREE.TubeGeometry(arcCurve, 96, item.size * 0.075, 10, false);
          const tubeMat = new THREE.ShaderMaterial({
            uniforms: {
              uColCore: { value: new THREE.Color(0xffb48a) },
              uColEdge: { value: new THREE.Color(0xd93829) }
            },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexShader: `
              #include <common>
              #include <logdepthbuf_pars_vertex>
              varying vec2 vUv;
              varying vec3 vWorldNormal;
              varying vec3 vViewDir;
              void main() {
                vUv = uv;
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vWorldNormal = normalize(mat3(modelMatrix) * normal);
                vViewDir = normalize(cameraPosition - wp.xyz);
                gl_Position = projectionMatrix * viewMatrix * wp;
                #include <logdepthbuf_vertex>
              }
            `,
            fragmentShader: `
              #include <common>
              #include <logdepthbuf_pars_fragment>
              uniform vec3 uColCore;
              uniform vec3 uColEdge;
              varying vec2 vUv;
              varying vec3 vWorldNormal;
              varying vec3 vViewDir;
              void main() {
                #include <logdepthbuf_fragment>
                float along = vUv.x;
                // Taper smoothly to zero at both tips of the Sunrise Arc
                float endFade = smoothstep(0.0, 0.22, along) * smoothstep(1.0, 0.78, along);
                // Soft cylindrical core glow
                float ndotv = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
                float core = pow(ndotv, 1.5);
                // Delicate redshifted star-forming clumps along the lensed galaxy
                float clump = 0.72 + 0.36 * sin(along * 34.0 + 0.7) * cos(along * 17.0 - 0.4);
                // Extra brightening right around Earendel's critical-curve caustic (along ~ 0.56)
                float caustic = exp(-pow((along - 0.56) / 0.08, 2.0)) * 0.55;
                vec3 col = mix(uColEdge, uColCore, clamp(core * 0.75 + caustic, 0.0, 1.0)) * (clump + caustic);
                float alpha = endFade * core * (0.76 + caustic * 0.35);
                gl_FragColor = vec4(col, alpha);
              }
            `
          });
          const arcTube = new THREE.Mesh(tubeGeo, tubeMat);
          arcTube.raycast = () => {};
          mesh.add(arcTube);

          // Soft outer lensed dust sheath wrapping the Sunrise Arc
          const sheathGeo = new THREE.TubeGeometry(arcCurve, 72, item.size * 0.22, 8, false);
          const sheathMat = tubeMat.clone();
          sheathMat.uniforms = {
            uColCore: { value: new THREE.Color(0xc2362b) },
            uColEdge: { value: new THREE.Color(0x5c1118) }
          };
          const arcSheath = new THREE.Mesh(sheathGeo, sheathMat);
          arcSheath.raycast = () => {};
          mesh.add(arcSheath);

          // Symmetric paired gravitational mirror-image star clusters flanking Earendel
          [0.34, 0.44, 0.68, 0.78].forEach((t, k) => {
            const knot = makeFractalNodeSprite(
              k === 1 || k === 2 ? 'rgba(253, 186, 116, 0.68)' : 'rgba(225, 82, 66, 0.52)',
              item.size * (k === 1 || k === 2 ? 0.42 : 0.34)
            );
            knot.position.copy(arcCurve.getPoint(t));
            knot.raycast = () => {};
            mesh.add(knot);
          });

          // Earendel itself: blazing blue-white B-type supergiant pinpoint with crisp JWST 6-point diffraction spikes
          const earendelPos = arcCurve.getPoint(0.56);
          const earendelStar = createJWSTStarSprite(0xe0f2fe, item.size * 1.35, 0.98);
          earendelStar.position.copy(earendelPos);
          mesh.add(earendelStar);
        } else if (item.id === "alpha-centauri") {
          engine.alphaCentauriGroup = new THREE.Group();
          engine.alphaCentauriGroup.position.set(item.position[0], item.position[1], item.position[2]);
          engine.alphaCentauriGroup.userData = item;

          const starAGeo = new THREE.SphereGeometry(1.2, 32, 32);
          const starAMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
          engine.alphaCenAMesh = new THREE.Mesh(starAGeo, starAMat);
          engine.alphaCenAMesh.userData = {
            id: "rigil-kentaurus",
            name: "Rigil Kentaurus (Alpha Centauri A)",
            type: "Main-Sequence Yellow Dwarf (G2V)",
            distance: "4.37 ly",
            scale_order: "10^16 m (~4.37 ly)",
            tier: 2,
            size: 1.2,
            summary: "The primary star of the Alpha Centauri system, possessing 1.10 solar masses and 1.52 times the Sun's luminosity."
          };
          const glowA = makeFractalNodeSprite('rgba(254, 240, 138, 0.85)', 3.6);
          engine.alphaCenAMesh.add(glowA);

          const starBGeo = new THREE.SphereGeometry(0.95, 32, 32);
          const starBMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });
          engine.alphaCenBMesh = new THREE.Mesh(starBGeo, starBMat);
          engine.alphaCenBMesh.userData = {
            id: "toliman",
            name: "Toliman (Alpha Centauri B)",
            type: "Main-Sequence Orange Dwarf (K1V)",
            distance: "4.37 ly",
            scale_order: "10^16 m (~4.37 ly)",
            tier: 2,
            size: 0.95,
            summary: "The secondary star of the binary pair, orbiting Rigil Kentaurus every 79.9 years at an average distance of 23 AU."
          };
          const glowB = makeFractalNodeSprite('rgba(251, 146, 60, 0.8)', 2.8);
          engine.alphaCenBMesh.add(glowB);

          const proxGeo = new THREE.SphereGeometry(0.4, 24, 24);
          const proxMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
          engine.proximaMesh = new THREE.Mesh(proxGeo, proxMat);
          engine.proximaMesh.userData = {
            id: "proxima-centauri",
            name: "Proxima Centauri (Alpha Centauri C)",
            type: "Red Dwarf / Flare Star (M5.5Ve)",
            distance: "4.246 ly (Closest Star to Sun)",
            scale_order: "10^16 m (~4.25 ly)",
            tier: 2,
            size: 0.4,
            summary: "The closest individual star to our Solar System, slowly looping the central A/B binary pair on a massive 550,000-year orbit."
          };
          const glowProx = makeFractalNodeSprite('rgba(239, 68, 68, 0.75)', 1.5);
          engine.proximaMesh.add(glowProx);

          const abOrbitCurve = new THREE.EllipseCurve(0, 0, 7.5, 7.5, 0, 2 * Math.PI, false, 0);
          const abPoints = abOrbitCurve.getPoints(96);
          const abOrbitGeo = new THREE.BufferGeometry().setFromPoints(abPoints.map(p => new THREE.Vector3(p.x, -p.y * 0.25, p.y)));
          const abOrbitLine = new THREE.Line(abOrbitGeo, new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.16, depthWrite: false }));
          abOrbitLine.raycast = () => {};

          const proxOrbitCurve = new THREE.EllipseCurve(0, 0, 46.0, 40.0, 0, 2 * Math.PI, false, 0);
          const proxPoints = proxOrbitCurve.getPoints(128);
          const proxOrbitGeo = new THREE.BufferGeometry().setFromPoints(proxPoints.map(p => new THREE.Vector3(p.x, p.y * 0.2, p.y)));
          const proxOrbitLine = new THREE.Line(proxOrbitGeo, new THREE.LineBasicMaterial({ color: 0xf87171, transparent: true, opacity: 0.12, depthWrite: false }));
          proxOrbitLine.raycast = () => {};
          proxOrbitLine.add(abOrbitLine);
          engine.alphaCentauriGroup.add(proxOrbitLine);
          engine.alphaCentauriGroup.userData.orbitLine = proxOrbitLine;

          engine.alphaCentauriGroup.add(engine.alphaCenAMesh);
          engine.alphaCentauriGroup.add(engine.alphaCenBMesh);
          engine.alphaCentauriGroup.add(engine.proximaMesh);
          engine.scene.add(engine.alphaCentauriGroup);

          engine.celestialObjects.push(engine.alphaCenAMesh);
          engine.celestialObjects.push(engine.alphaCenBMesh);
          engine.celestialObjects.push(engine.proximaMesh);
          engine.rotatableObjects.push(engine.alphaCenAMesh);
          engine.rotatableObjects.push(engine.alphaCenBMesh);
          return;
        } else if (item.id === "sirius") {
          engine.siriusBarycenterGroup = new THREE.Group();
          engine.siriusBarycenterGroup.position.set(item.position[0], item.position[1], item.position[2]);
          engine.siriusBarycenterGroup.userData = item;

          engine.siriusAMesh = mesh;
          const glowA = makeFractalNodeSprite('rgba(186, 230, 253, 0.85)', item.size * 3.5);
          engine.siriusAMesh.add(glowA);

          const siriusBGeo = new THREE.SphereGeometry(0.55, 32, 32);
          const siriusBMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
          engine.siriusBMesh = new THREE.Mesh(siriusBGeo, siriusBMat);
          engine.siriusBMesh.userData = {
            id: "sirius-b",
            name: "Sirius B (The Pup)",
            type: "Degenerate White Dwarf (DA2)",
            distance: "8.60 ly (Sirius Barycenter)",
            scale_order: "10^17 m (~8.6 ly)",
            tier: 2,
            size: 0.55,
            summary: "A degenerate carbon-oxygen white dwarf companion packed with 1.02 solar masses into a radius smaller than Earth, orbiting Sirius A every 50.1 years."
          };
          const glowB = makeFractalNodeSprite('rgba(147, 197, 253, 0.85)', 2.4);
          engine.siriusBMesh.add(glowB);

          const binaryOrbitCurve = new THREE.EllipseCurve(0, 0, 15.5, 9.3, 0, 2 * Math.PI, false, 0);
          const binaryPoints = binaryOrbitCurve.getPoints(120);
          const binaryOrbitGeo = new THREE.BufferGeometry().setFromPoints(binaryPoints.map(p => new THREE.Vector3(p.x, -p.y * 0.5, p.y)));
          const binaryOrbitLine = new THREE.Line(binaryOrbitGeo, new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 }));
          binaryOrbitLine.raycast = () => {};
          engine.siriusBarycenterGroup.add(binaryOrbitLine);
          engine.siriusBarycenterGroup.userData.orbitLine = binaryOrbitLine;

          engine.siriusBarycenterGroup.add(engine.siriusAMesh);
          engine.siriusBarycenterGroup.add(engine.siriusBMesh);
          engine.scene.add(engine.siriusBarycenterGroup);

          engine.celestialObjects.push(engine.siriusAMesh);
          engine.celestialObjects.push(engine.siriusBMesh);
          engine.rotatableObjects.push(engine.siriusAMesh);
          return;
        } else if (item.id === "betelgeuse") {
          // Red Supergiant (M1-2 Ia-ab): warm photosphere corona + asymmetric ALMA/VLT dusty outflow plume
          const glow = makeFractalNodeSprite('rgba(239, 68, 68, 0.78)', item.size * 3.8);
          glow.raycast = () => {};
          mesh.add(glow);

          const plume1 = makeFractalNodeSprite('rgba(234, 88, 12, 0.34)', item.size * 4.8);
          plume1.position.set(item.size * 0.75, -item.size * 0.45, item.size * 0.2);
          plume1.raycast = () => {};
          mesh.add(plume1);

          const plume2 = makeFractalNodeSprite('rgba(180, 45, 30, 0.26)', item.size * 5.6);
          plume2.position.set(-item.size * 0.55, item.size * 0.35, -item.size * 0.3);
          plume2.raycast = () => {};
          mesh.add(plume2);
        } else if (item.id === "polaris") {
          // F7Ib Cepheid Triple-Star System: luminous yellow-gold Aa + close Ab + wider B companion
          const glow = makeFractalNodeSprite('rgba(254, 240, 138, 0.82)', item.size * 3.6);
          glow.raycast = () => {};
          mesh.add(glow);

          const compAb = makeFractalNodeSprite('rgba(254, 249, 195, 0.92)', item.size * 0.85);
          compAb.position.set(item.size * 1.9, item.size * 0.35, item.size * 0.4);
          compAb.raycast = () => {};
          mesh.add(compAb);

          const compB = makeFractalNodeSprite('rgba(224, 242, 254, 0.90)', item.size * 1.05);
          compB.position.set(-item.size * 3.8, -item.size * 0.9, -item.size * 1.1);
          compB.raycast = () => {};
          mesh.add(compB);
        } else if (item.id === "trappist-1") {
          // Ultra-Cool Red Dwarf (M8V) + 7 compact, coplanar 3D shaded exoplanets (b-h) lit by TRAPPIST-1
          const glow = makeFractalNodeSprite('rgba(239, 68, 68, 0.56)', item.size * 3.1);
          glow.raycast = () => {};
          mesh.add(glow);

          const sharedTime = (window.sunShaderUniforms && window.sunShaderUniforms.uTime)
            ? window.sunShaderUniforms.uTime
            : { value: 0.0 };

          const sysGroup = new THREE.Group();
          sysGroup.rotation.set(0.32, 0.15, -0.18);
          const planets = [
            // b, c: tidally locked rocky/volcanic inner worlds
            { r: 1.78, ang: 0.4, s: 0.135, seed: 1.7, speed: 0.16, c1: [0.30, 0.19, 0.15], c2: [0.64, 0.36, 0.24], atmo: [0.95, 0.42, 0.24], atmoStr: 0.26, clouds: 0.08, lava: 0.35 },
            { r: 2.15, ang: 1.9, s: 0.145, seed: 3.1, speed: 0.125, c1: [0.46, 0.34, 0.24], c2: [0.76, 0.56, 0.38], atmo: [0.96, 0.68, 0.42], atmoStr: 0.36, clouds: 0.28, lava: 0.10 },
            // d: warm twilight desert/ocean-margin world
            { r: 2.55, ang: 3.6, s: 0.125, seed: 5.4, speed: 0.095, c1: [0.42, 0.36, 0.28], c2: [0.78, 0.68, 0.50], atmo: [0.92, 0.78, 0.58], atmoStr: 0.34, clouds: 0.26, lava: 0.0 },
            // e, f, g: habitable-zone ocean + cloud + ice worlds
            { r: 3.00, ang: 5.1, s: 0.145, seed: 7.9, speed: 0.072, c1: [0.09, 0.24, 0.44], c2: [0.36, 0.48, 0.38], atmo: [0.44, 0.78, 0.98], atmoStr: 0.55, clouds: 0.52, lava: 0.0 },
            { r: 3.52, ang: 1.1, s: 0.155, seed: 10.3, speed: 0.056, c1: [0.12, 0.30, 0.52], c2: [0.68, 0.78, 0.86], atmo: [0.52, 0.80, 0.98], atmoStr: 0.52, clouds: 0.48, lava: 0.0 },
            { r: 4.10, ang: 2.8, s: 0.165, seed: 13.2, speed: 0.044, c1: [0.18, 0.32, 0.50], c2: [0.62, 0.70, 0.78], atmo: [0.58, 0.76, 0.96], atmoStr: 0.48, clouds: 0.44, lava: 0.0 },
            // h: outer cryogenic ice world
            { r: 4.72, ang: 4.5, s: 0.125, seed: 16.8, speed: 0.032, c1: [0.48, 0.54, 0.62], c2: [0.80, 0.85, 0.90], atmo: [0.72, 0.82, 0.92], atmoStr: 0.20, clouds: 0.12, lava: 0.0 }
          ];

          planets.forEach((p, idx) => {
            const rad = item.size * p.r;
            const curve = new THREE.EllipseCurve(0, 0, rad, rad);
            const pts = curve.getPoints(96).map((v) => new THREE.Vector3(v.x, 0, v.y));
            const isHZ = (idx >= 3 && idx <= 5);
            const ring = new THREE.LineLoop(
              new THREE.BufferGeometry().setFromPoints(pts),
              new THREE.LineBasicMaterial({
                color: isHZ ? 0x7dd3fc : 0xfda4af,
                transparent: true,
                opacity: isHZ ? 0.22 : 0.16,
                depthWrite: false
              })
            );
            ring.raycast = () => {};
            sysGroup.add(ring);

            const exoMat = new THREE.ShaderMaterial({
              uniforms: {
                uTime: sharedTime,
                uOrbitR: { value: rad },
                uBaseAng: { value: p.ang },
                uSpeed: { value: p.speed },
                uSeed: { value: p.seed },
                uColA: { value: new THREE.Vector3(...p.c1) },
                uColB: { value: new THREE.Vector3(...p.c2) },
                uAtmoCol: { value: new THREE.Vector3(...p.atmo) },
                uAtmoStr: { value: p.atmoStr },
                uClouds: { value: p.clouds },
                uLava: { value: p.lava }
              },
              vertexShader: `
                #include <common>
                #include <logdepthbuf_pars_vertex>
                uniform float uTime;
                uniform float uOrbitR;
                uniform float uBaseAng;
                uniform float uSpeed;
                varying vec3 vLocalPos;
                varying vec3 vWorldPos;
                varying vec3 vWorldNormal;
                varying vec3 vStarCenter;
                void main() {
                  float ang = uBaseAng + uTime * uSpeed;
                  vec3 center = vec3(cos(ang) * uOrbitR, 0.0, sin(ang) * uOrbitR);
                  vLocalPos = normalize(position);
                  vec3 shifted = position + center;
                  vec4 wp = modelMatrix * vec4(shifted, 1.0);
                  vWorldPos = wp.xyz;
                  vStarCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
                  vWorldNormal = normalize(mat3(modelMatrix) * normal);
                  gl_Position = projectionMatrix * viewMatrix * wp;
                  #include <logdepthbuf_vertex>
                }
              `,
              fragmentShader: `
                #include <common>
                #include <logdepthbuf_pars_fragment>
                uniform float uTime;
                uniform float uSeed;
                uniform vec3 uColA;
                uniform vec3 uColB;
                uniform vec3 uAtmoCol;
                uniform float uAtmoStr;
                uniform float uClouds;
                uniform float uLava;
                varying vec3 vLocalPos;
                varying vec3 vWorldPos;
                varying vec3 vWorldNormal;
                varying vec3 vStarCenter;

                float hash(vec3 p) {
                  p = fract(p * vec3(443.897, 441.423, 437.195));
                  p += dot(p, p.yzx + 19.19);
                  return fract((p.x + p.y) * p.z);
                }
                float noise(vec3 p) {
                  vec3 i = floor(p), f = fract(p);
                  f = f * f * (3.0 - 2.0 * f);
                  return mix(
                    mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
                    mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y),
                    f.z
                  );
                }
                float fbm(vec3 p) {
                  float v = 0.0, a = 0.5;
                  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.08 + vec3(7.1, -5.3, 9.2); a *= 0.5; }
                  return v;
                }

                void main() {
                  #include <logdepthbuf_fragment>
                  vec3 N = normalize(vWorldNormal);
                  vec3 L = normalize(vStarCenter - vWorldPos);
                  vec3 V = normalize(cameraPosition - vWorldPos);

                  // Procedural continents / craters / swirling atmospheric bands
                  float surf = fbm(vLocalPos * 4.2 + vec3(uSeed, -uSeed * 0.7, uSeed * 0.4));
                  float detail = fbm(vLocalPos * 12.5 - vec3(uSeed * 0.5));
                  vec3 albedo = mix(uColA, uColB, smoothstep(0.32, 0.72, surf * 0.72 + detail * 0.28));

                  // Polar frost / ice caps on temperate & outer worlds
                  float polarIce = smoothstep(0.66, 0.92, abs(vLocalPos.y) + (detail - 0.5) * 0.16) * step(0.15, uClouds);
                  albedo = mix(albedo, vec3(0.88, 0.92, 0.96), polarIce * 0.72);

                  // Swirling clouds
                  float cloudMask = smoothstep(0.46, 0.76, fbm(vLocalPos * 5.6 + vec3(uTime * 0.025, 0.0, uSeed * 2.0))) * uClouds;
                  albedo = mix(albedo, vec3(0.95, 0.93, 0.92), cloudMask * 0.78);

                  // Real-time warm M8V red-dwarf illumination from TRAPPIST-1
                  float ndotl = dot(N, L);
                  float day = smoothstep(-0.14, 0.30, ndotl);
                  vec3 starTint = vec3(1.06, 0.74, 0.56);
                  vec3 lit = albedo * starTint * (0.035 + 1.04 * day);

                  // Subtle volcanic glow on tidally locked inner worlds' nightside
                  if (uLava > 0.01) {
                    float cracks = pow(max(1.0 - abs(noise(vLocalPos * 14.0 + vec3(uSeed)) * 2.0 - 1.0), 0.0), 6.0);
                    lit += vec3(1.15, 0.32, 0.06) * cracks * uLava * (0.35 + 0.65 * (1.0 - day));
                  }

                  // Rayleigh atmospheric rim scatter along the sunlit crescent
                  float fresnel = pow(1.0 - max(0.0, dot(N, V)), 3.1);
                  float crescent = smoothstep(-0.18, 0.42, ndotl);
                  lit += uAtmoCol * fresnel * crescent * uAtmoStr;

                  gl_FragColor = vec4(lit, 1.0);
                }
              `
            });

            const pMesh = new THREE.Mesh(new THREE.SphereGeometry(item.size * p.s, 28, 20), exoMat);
            pMesh.frustumCulled = false;
            pMesh.raycast = () => {};
            sysGroup.add(pMesh);
          });
          mesh.add(sysGroup);
        } else if (item.id === "barnards-star") {
          // Solitary M4.0V Red Dwarf: tight, deep crimson-orange chromospheric glow
          const glow = makeFractalNodeSprite('rgba(239, 68, 68, 0.65)', item.size * 2.9);
          glow.raycast = () => {};
          mesh.add(glow);
        } else if (item.id === "orion-nebula") {
          // Layered volumetric H-alpha magenta & O-III blue-cyan ionization shells + Trapezium OB star quartet
          const nebulaAura = makeFractalNodeSprite('rgba(236, 72, 153, 0.26)', item.size * 5.6);
          nebulaAura.raycast = () => {};
          mesh.add(nebulaAura);

          const orionInner = new THREE.Mesh(
            new THREE.SphereGeometry(item.size * 2.1, 36, 28),
            createVolumetricCloudMaterial({ core: 0xfff1f2, mid: 0xe879f9, edge: 0x38bdf8, density: 0.56, scale: 2.9, seed: 4.2 })
          );
          orionInner.scale.set(1.22, 0.94, 1.08);
          orionInner.raycast = () => {};
          mesh.add(orionInner);

          const orionOuter = new THREE.Mesh(
            new THREE.SphereGeometry(item.size * 3.2, 32, 24),
            createVolumetricCloudMaterial({ core: 0xf472b6, mid: 0x7e22ce, edge: 0x1e1b4b, density: 0.30, scale: 2.1, seed: 8.6 })
          );
          orionOuter.raycast = () => {};
          mesh.add(orionOuter);

          [
            [-0.22,  0.18,  0.10],
            [ 0.20,  0.12, -0.14],
            [-0.10, -0.22,  0.16],
            [ 0.16, -0.14,  0.08]
          ].forEach((p) => {
            const trapStar = createJWSTStarSprite(0xe0f2fe, item.size * 0.72, 0.94);
            trapStar.position.set(p[0] * item.size, p[1] * item.size, p[2] * item.size);
            mesh.add(trapStar);
          });
        } else if (item.id === "crab-nebula") {
          // Volumetric synchrotron wind nebula + tangled supernova remnant filaments + animated relativistic pulsar beams
          const pulsarAura = makeFractalNodeSprite('rgba(168, 85, 247, 0.28)', item.size * 5.2);
          pulsarAura.raycast = () => {};
          mesh.add(pulsarAura);

          const crabCore = new THREE.Mesh(
            new THREE.SphereGeometry(item.size * 2.25, 36, 28),
            createVolumetricCloudMaterial({ core: 0xe0f2fe, mid: 0x38bdf8, edge: 0x4338ca, density: 0.50, scale: 3.4, seed: 9.7 })
          );
          crabCore.scale.set(1.18, 0.92, 1.05);
          crabCore.raycast = () => {};
          mesh.add(crabCore);

          const crabFilaments = new THREE.Mesh(
            new THREE.SphereGeometry(item.size * 2.95, 36, 28),
            createVolumetricCloudMaterial({ core: 0xfdba74, mid: 0xe11d48, edge: 0x581c87, density: 0.42, scale: 5.2, seed: 14.3 })
          );
          crabFilaments.raycast = () => {};
          mesh.add(crabFilaments);

          engine.crabPulsarBeams = new THREE.Group();
          const beamGeo = new THREE.ConeGeometry(0.55, item.size * 5.4, 20, 1, true);
          const beamMat = createRelativisticJetMaterial({
            coreCol: 0xf0f9ff,
            sheathCol: 0x38bdf8,
            opacity: 0.88
          });

          const topBeam = new THREE.Mesh(beamGeo, beamMat);
          topBeam.position.y = item.size * 2.5;
          topBeam.raycast = () => {};
          engine.crabPulsarBeams.add(topBeam);

          const bottomBeam = new THREE.Mesh(beamGeo, beamMat);
          bottomBeam.rotation.x = Math.PI;
          bottomBeam.position.y = -item.size * 2.5;
          bottomBeam.raycast = () => {};
          engine.crabPulsarBeams.add(bottomBeam);

          engine.crabPulsarBeams.rotation.z = Math.PI / 4.5;
          engine.crabPulsarBeams.raycast = () => {};
          mesh.add(engine.crabPulsarBeams);
        }

        if (item.id === "lmc") {
          // Large Magellanic Cloud: asymmetric volumetric stellar bar + Tarantula Nebula H-II knot
          const lmcAura = makeFractalNodeSprite('rgba(56, 189, 248, 0.22)', item.size * 5.2);
          lmcAura.raycast = () => {};
          mesh.add(lmcAura);

          const lmcCloud = new THREE.Mesh(
            new THREE.SphereGeometry(item.size * 2.4, 32, 24),
            createVolumetricCloudMaterial({ core: 0xe0f2fe, mid: 0x38bdf8, edge: 0x1e3a8a, density: 0.48, scale: 3.2, seed: 21.3 })
          );
          lmcCloud.scale.set(1.55, 0.68, 0.95);
          lmcCloud.rotation.z = 0.28;
          lmcCloud.raycast = () => {};
          mesh.add(lmcCloud);

          // Tarantula Nebula (30 Doradus) glowing rose-magenta starburst region
          const tarantula = makeFractalNodeSprite('rgba(244, 114, 182, 0.72)', item.size * 1.45);
          tarantula.position.set(item.size * 0.95, item.size * 0.25, item.size * 0.15);
          tarantula.raycast = () => {};
          mesh.add(tarantula);
        } else if (item.id === "smc") {
          // Small Magellanic Cloud: irregular dwarf volumetric stellar cloud
          const smcAura = makeFractalNodeSprite('rgba(129, 140, 248, 0.22)', item.size * 4.6);
          smcAura.raycast = () => {};
          mesh.add(smcAura);

          const smcCloud = new THREE.Mesh(
            new THREE.SphereGeometry(item.size * 2.1, 32, 24),
            createVolumetricCloudMaterial({ core: 0xe0e7ff, mid: 0x818cf8, edge: 0x312e81, density: 0.46, scale: 3.6, seed: 27.8 })
          );
          smcCloud.scale.set(1.38, 0.78, 0.88);
          smcCloud.rotation.z = -0.35;
          smcCloud.raycast = () => {};
          mesh.add(smcCloud);
        } else if (item.id === "centaurus-a") {
          // Volumetric relativistic bipolar X-ray/radio jets (no hard cone edges) + animated plasma knots
          engine.cenAJetGroup = new THREE.Group();
          const coneLength = item.size * 4.6;

          const jetMat = createRelativisticJetMaterial({
            coreCol: 0xfff7ed,
            sheathCol: 0xf97316,
            opacity: 0.78
          });

          const topJetGeo = new THREE.ConeGeometry(item.size * 0.52, coneLength, 24, 1, true);
          const topJet = new THREE.Mesh(topJetGeo, jetMat);
          topJet.rotation.x = Math.PI;
          topJet.position.y = coneLength * 0.5;
          topJet.raycast = () => {};
          engine.cenAJetGroup.add(topJet);

          const bottomJetGeo = new THREE.ConeGeometry(item.size * 0.52, coneLength, 24, 1, true);
          const bottomJet = new THREE.Mesh(bottomJetGeo, jetMat);
          bottomJet.position.y = -coneLength * 0.5;
          bottomJet.raycast = () => {};
          engine.cenAJetGroup.add(bottomJet);

          const knotGeo = new THREE.SphereGeometry(item.size * 0.10, 12, 12);
          const knotMat = new THREE.MeshBasicMaterial({
            color: 0xfef08a,
            transparent: true,
            opacity: 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          });

          for (let k = 0; k < 6; k++) {
            const isTop = (k % 2 === 0);
            const knotMesh = new THREE.Mesh(knotGeo, knotMat);
            knotMesh.raycast = () => {};
            engine.cenAJetGroup.add(knotMesh);

            engine.cenAPlasmaKnots.push({
              mesh: knotMesh,
              progress: (k / 6),
              isTop: isTop,
              maxDist: coneLength * 0.92,
              speed: 0.007 + Math.random() * 0.003
            });
          }

          engine.cenAJetGroup.rotation.z = Math.PI / 3.4;
          engine.cenAJetGroup.rotation.x = Math.PI / 6.0;
          engine.cenAJetGroup.raycast = () => {};
          mesh.add(engine.cenAJetGroup);
        } else if (item.id === "great-attractor") {
          // Volumetric gravitational anomaly convergence core + subtle crimson-amber Laniakea halo
          const attractorAura = makeFractalNodeSprite('rgba(225, 29, 72, 0.24)', item.size * 6.2);
          attractorAura.raycast = () => {};
          mesh.add(attractorAura);

          const gaCore = new THREE.Mesh(
            new THREE.SphereGeometry(item.size * 2.5, 32, 24),
            createVolumetricCloudMaterial({ core: 0xfde68a, mid: 0xe11d48, edge: 0x4c0519, density: 0.44, scale: 2.7, seed: 33.1 })
          );
          gaCore.scale.set(1.35, 0.85, 1.15);
          gaCore.raycast = () => {};
          mesh.add(gaCore);
        }

        if (item.id === "smacs-0723") {
          // JWST First Deep Field: warm-gold elliptical BCG core + 220 multi-color galaxies + 14 tapered shader Einstein arcs
          const bcgCore = makeFractalNodeSprite('rgba(255, 244, 214, 0.72)', item.size * 1.85);
          bcgCore.raycast = () => {};
          mesh.add(bcgCore);

          const bcgHalo = makeFractalNodeSprite('rgba(251, 191, 114, 0.22)', item.size * 4.4);
          bcgHalo.raycast = () => {};
          mesh.add(bcgHalo);

          // 220 foreground cluster ellipticals & background deep-field galaxies (varied warm gold, ivory, blue-white, redshifted amber)
          const cCount = 220;
          const cPos = new Float32Array(cCount * 3);
          const cCol = new Float32Array(cCount * 3);
          const pal = [
            new THREE.Color(0xfff4d6),
            new THREE.Color(0xfde68a),
            new THREE.Color(0xfdba74),
            new THREE.Color(0xbae6fd),
            new THREE.Color(0xf87171)
          ];
          for (let k = 0; k < cCount; k++) {
            const isCore = k < 85;
            const r = isCore
              ? item.size * (0.28 + Math.pow(Math.random(), 1.35) * 1.65)
              : item.size * (1.45 + Math.random() * 2.55);
            const th = Math.random() * Math.PI * 2;
            const ph = Math.acos(2 * Math.random() - 1);
            cPos[k * 3]     = r * Math.sin(ph) * Math.cos(th);
            cPos[k * 3 + 1] = r * Math.cos(ph) * 0.78;
            cPos[k * 3 + 2] = r * Math.sin(ph) * Math.sin(th);

            const col = isCore ? pal[k % 3] : pal[k % pal.length];
            const b = 0.55 + Math.random() * 0.45;
            cCol[k * 3] = col.r * b; cCol[k * 3 + 1] = col.g * b; cCol[k * 3 + 2] = col.b * b;
          }
          const cGeo = new THREE.BufferGeometry();
          cGeo.setAttribute('position', new THREE.BufferAttribute(cPos, 3));
          cGeo.setAttribute('color', new THREE.BufferAttribute(cCol, 3));
          const cPts = new THREE.Points(cGeo, new THREE.PointsMaterial({
            vertexColors: true,
            size: item.size * 0.16,
            map: createRoundParticleTexture(),
            transparent: true,
            opacity: 0.90,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          }));
          cPts.raycast = () => {};
          mesh.add(cPts);

          // 14 curved, smoothly tapered shader-rendered Einstein gravitational lensing arcs (no hard polygon edges)
          const arcSpecs = [
            { r: 1.25, start: 0.25, len: 0.92, tx:  0.14, ty:  0.12, tz:  0.10, col: 0xfb923c, thick: 0.045 },
            { r: 1.48, start: 2.15, len: 1.15, tx: -0.18, ty:  0.22, tz: -0.08, col: 0xea580c, thick: 0.042 },
            { r: 1.65, start: 4.05, len: 0.85, tx:  0.22, ty: -0.14, tz:  0.16, col: 0xf97316, thick: 0.040 },
            { r: 1.85, start: 0.95, len: 0.78, tx: -0.12, ty: -0.22, tz:  0.05, col: 0xef4444, thick: 0.038 },
            { r: 2.02, start: 3.10, len: 1.28, tx:  0.26, ty:  0.10, tz: -0.14, col: 0xf59e0b, thick: 0.046 },
            { r: 2.24, start: 5.05, len: 0.95, tx: -0.24, ty:  0.18, tz:  0.12, col: 0xea580c, thick: 0.042 },
            { r: 2.46, start: 1.55, len: 0.74, tx:  0.16, ty: -0.24, tz: -0.10, col: 0xdc2626, thick: 0.038 },
            { r: 2.68, start: 3.85, len: 1.05, tx: -0.15, ty:  0.14, tz:  0.22, col: 0xfb923c, thick: 0.036 },
            { r: 1.38, start: 5.45, len: 0.62, tx:  0.32, ty:  0.20, tz: -0.18, col: 0xfde047, thick: 0.034 },
            { r: 1.94, start: 2.65, len: 0.68, tx: -0.30, ty: -0.12, tz:  0.14, col: 0xf87171, thick: 0.035 },
            { r: 2.35, start: 0.45, len: 0.82, tx:  0.10, ty:  0.30, tz:  0.08, col: 0xf97316, thick: 0.036 },
            { r: 2.88, start: 2.05, len: 0.90, tx: -0.20, ty: -0.18, tz: -0.12, col: 0xea580c, thick: 0.034 },
            { r: 3.12, start: 4.75, len: 0.76, tx:  0.18, ty:  0.15, tz:  0.20, col: 0xdc2626, thick: 0.032 },
            { r: 1.62, start: 1.15, len: 0.52, tx: -0.08, ty:  0.28, tz: -0.22, col: 0xfbbf24, thick: 0.034 }
          ];
          arcSpecs.forEach((a) => {
            const pts = [];
            const segs = 40;
            const rad = item.size * a.r;
            for (let s = 0; s <= segs; s++) {
              const ang = a.start + (s / segs) * a.len;
              pts.push(new THREE.Vector3(Math.cos(ang) * rad, Math.sin(ang) * rad, 0));
            }
            const curve = new THREE.CatmullRomCurve3(pts);
            const aGeo = new THREE.TubeGeometry(curve, 40, item.size * a.thick, 8, false);
            const aMat = new THREE.ShaderMaterial({
              uniforms: {
                uCol: { value: new THREE.Color(a.col) }
              },
              transparent: true,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
              vertexShader: `
                #include <common>
                #include <logdepthbuf_pars_vertex>
                varying vec2 vUv;
                varying vec3 vWorldNormal;
                varying vec3 vViewDir;
                void main() {
                  vUv = uv;
                  vec4 wp = modelMatrix * vec4(position, 1.0);
                  vWorldNormal = normalize(mat3(modelMatrix) * normal);
                  vViewDir = normalize(cameraPosition - wp.xyz);
                  gl_Position = projectionMatrix * viewMatrix * wp;
                  #include <logdepthbuf_vertex>
                }
              `,
              fragmentShader: `
                #include <common>
                #include <logdepthbuf_pars_fragment>
                uniform vec3 uCol;
                varying vec2 vUv;
                varying vec3 vWorldNormal;
                varying vec3 vViewDir;
                void main() {
                  #include <logdepthbuf_fragment>
                  float tip = smoothstep(0.0, 0.24, vUv.x) * smoothstep(1.0, 0.76, vUv.x);
                  float core = pow(abs(dot(normalize(vWorldNormal), normalize(vViewDir))), 1.45);
                  float knot = 0.78 + 0.32 * sin(vUv.x * 18.85);
                  vec3 col = mix(uCol, vec3(1.0, 0.94, 0.86), core * 0.45) * knot;
                  gl_FragColor = vec4(col, tip * core * 0.86);
                }
              `
            });
            const aMesh = new THREE.Mesh(aGeo, aMat);
            aMesh.rotation.set(a.tx, a.ty, a.tz);
            aMesh.raycast = () => {};
            mesh.add(aMesh);
          });

          // 3 crisp foreground JWST 6-point diffraction-spiked field stars around the cluster
          [
            { pos: [ 2.15,  1.45,  0.40], s: 1.55, col: 0xbae6fd },
            { pos: [-2.35, -1.15, -0.35], s: 1.25, col: 0xfef3c7 },
            { pos: [ 0.75, -2.45,  0.55], s: 1.05, col: 0xe0f2fe }
          ].forEach((st) => {
            const sp = createJWSTStarSprite(st.col, item.size * st.s, 0.92);
            sp.position.set(st.pos[0] * item.size, st.pos[1] * item.size, st.pos[2] * item.size);
            mesh.add(sp);
          });
        } else if (item.id === "gn-z11") {
          // JWST/Hubble morphology: compact, irregular, clumpy redshifted starburst galaxy + volumetric Lyman-alpha halo
          const core = makeFractalNodeSprite('rgba(255, 224, 218, 0.82)', item.size * 2.2);
          core.position.set(item.size * 0.15, -item.size * 0.2, 0);
          core.raycast = () => {};
          mesh.add(core);

          const gnzCloud = new THREE.Mesh(
            new THREE.SphereGeometry(item.size * 1.95, 32, 24),
            createVolumetricCloudMaterial({ core: 0xffedd5, mid: 0xf43f5e, edge: 0x881337, density: 0.52, scale: 3.6, seed: 12.1 })
          );
          gnzCloud.raycast = () => {};
          mesh.add(gnzCloud);

          const clumps = [
            { pos: [-0.35, 0.65, 0.1],  s: 2.8, col: 'rgba(205, 72, 72, 0.72)' },
            { pos: [0.55, 0.25, -0.2],  s: 2.5, col: 'rgba(185, 58, 62, 0.68)' },
            { pos: [-0.55, -0.45, 0.2], s: 2.3, col: 'rgba(165, 45, 52, 0.62)' },
            { pos: [0.35, -0.65, -0.1], s: 2.2, col: 'rgba(195, 65, 65, 0.65)' },
            { pos: [-0.1, 1.15, -0.15], s: 1.9, col: 'rgba(150, 38, 46, 0.52)' },
            { pos: [0.85, -0.35, 0.15], s: 1.7, col: 'rgba(145, 35, 45, 0.48)' }
          ];
          clumps.forEach((c) => {
            const sp = makeFractalNodeSprite(c.col, item.size * c.s);
            sp.position.set(c.pos[0] * item.size, c.pos[1] * item.size, c.pos[2] * item.size);
            sp.raycast = () => {};
            mesh.add(sp);
          });
        } else if (item.id === "shapley-supercluster") {
          // Elongated multi-cluster concentration: 4 crimson-pink cores inside a diffuse teal-cyan halo
          const subClusters = [
            { pos: [1.6, 0.35, 0.1],   haloS: 5.2, coreS: 2.6 }, // Abell 3558 primary core
            { pos: [0.35, 0.05, -0.2], haloS: 3.8, coreS: 1.4 },
            { pos: [-0.75, -0.35, 0.2],haloS: 3.6, coreS: 1.2 },
            { pos: [-2.1, -0.1, -0.1], haloS: 4.2, coreS: 1.8 }
          ];
          subClusters.forEach((sc) => {
            const halo = makeFractalNodeSprite('rgba(34, 197, 212, 0.38)', item.size * sc.haloS);
            halo.position.set(sc.pos[0] * item.size, sc.pos[1] * item.size, sc.pos[2] * item.size);
            halo.raycast = () => {};
            mesh.add(halo);

            const core = makeFractalNodeSprite('rgba(244, 114, 140, 0.85)', item.size * sc.coreS);
            core.position.set(sc.pos[0] * item.size, sc.pos[1] * item.size, sc.pos[2] * item.size);
            core.raycast = () => {};
            mesh.add(core);
          });

          const sCount = 260;
          const sPos = new Float32Array(sCount * 3);
          for (let k = 0; k < sCount; k++) {
            const sc = subClusters[k % subClusters.length];
            const spread = item.size * 1.7;
            sPos[k * 3]     = sc.pos[0] * item.size + (Math.random() - 0.5) * spread * 1.4;
            sPos[k * 3 + 1] = sc.pos[1] * item.size + (Math.random() - 0.5) * spread;
            sPos[k * 3 + 2] = sc.pos[2] * item.size + (Math.random() - 0.5) * spread;
          }
          const sGeo = new THREE.BufferGeometry();
          sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
          const sPts = new THREE.Points(sGeo, new THREE.PointsMaterial({
            color: 0xe0f2fe,
            size: item.size * 0.22,
            map: createRoundParticleTexture(),
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          }));
          sPts.raycast = () => {};
          mesh.add(sPts);
        } else if (item.id === "el-gordo") {
          // Colliding dual-core galaxy cluster merger + swept-back Chandra X-ray volumetric bow-shock envelope
          const elShock = new THREE.Mesh(
            new THREE.SphereGeometry(item.size * 2.6, 32, 24),
            createVolumetricCloudMaterial({ core: 0xbae6fd, mid: 0x2563eb, edge: 0x1e1b4b, density: 0.42, scale: 2.6, seed: 17.4 })
          );
          elShock.scale.set(1.68, 0.82, 0.95);
          elShock.position.set(-item.size * 0.72, -item.size * 0.16, 0);
          elShock.raycast = () => {};
          mesh.add(elShock);

          const lobeA = makeFractalNodeSprite('rgba(255, 236, 179, 0.92)', item.size * 2.4);
          lobeA.position.set(item.size * 1.1, item.size * 0.25, 0);
          lobeA.raycast = () => {};
          mesh.add(lobeA);

          const lobeB = makeFractalNodeSprite('rgba(255, 224, 150, 0.85)', item.size * 2.0);
          lobeB.position.set(-item.size * 0.9, -item.size * 0.2, item.size * 0.15);
          lobeB.raycast = () => {};
          mesh.add(lobeB);

          // Swept-back X-ray shock plume
          [
            { x: 0.4, y: 0.1, s: 4.2, a: 0.65 },
            { x: -1.1, y: -0.3, s: 4.8, a: 0.50 },
            { x: -2.4, y: -0.65, s: 4.0, a: 0.32 }
          ].forEach((p) => {
            const plume = makeFractalNodeSprite(`rgba(37, 130, 246, ${p.a})`, item.size * p.s);
            plume.position.set(p.x * item.size, p.y * item.size, 0);
            plume.raycast = () => {};
            mesh.add(plume);
          });

          const gGeo = new THREE.BufferGeometry();
          const gCount = 220;
          const gPos = new Float32Array(gCount * 3);
          for (let k = 0; k < gCount; k++) {
            const center = (k % 2 === 0) ? 1.0 : -0.9;
            const spread = item.size * 2.1;
            gPos[k * 3]     = center * item.size + (Math.random() - 0.5) * spread * 1.5;
            gPos[k * 3 + 1] = (Math.random() - 0.5) * spread;
            gPos[k * 3 + 2] = (Math.random() - 0.5) * spread;
          }
          gGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
          const gMat = new THREE.PointsMaterial({
            color: 0xfde047,
            size: item.size * 0.24,
            map: createRoundParticleTexture(),
            transparent: true,
            opacity: 0.9,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          });
          const gPts = new THREE.Points(gGeo, gMat);
          gPts.raycast = () => {};
          mesh.add(gPts);
        } else if (item.id === "bootes-void") {
          // Supervoid interior (~50 sparse galaxies) + surrounding filamentary wall clusters (280 galaxies)
          const voidGalaxiesGeo = new THREE.BufferGeometry();
          const interiorCount = 50;
          const wallCount = 280;
          const totalCount = interiorCount + wallCount;
          const vPos = new Float32Array(totalCount * 3);
          const vCol = new Float32Array(totalCount * 3);
          for (let k = 0; k < totalCount; k++) {
            const isWall = k >= interiorCount;
            const r = isWall
              ? item.size * (1.03 + Math.random() * 0.36)
              : item.size * Math.cbrt(Math.random()) * 0.92;
            const th = Math.random() * Math.PI * 2;
            // Slightly clump wall galaxies into cosmic filaments
            const phBase = Math.acos(2 * Math.random() - 1);
            const ph = isWall ? (phBase + 0.14 * Math.sin(th * 3.0)) : phBase;
            vPos[k * 3]     = r * Math.sin(ph) * Math.cos(th);
            vPos[k * 3 + 1] = r * Math.cos(ph);
            vPos[k * 3 + 2] = r * Math.sin(ph) * Math.sin(th);

            if (isWall) {
              vCol[k * 3]     = 0.58 + Math.random() * 0.25;
              vCol[k * 3 + 1] = 0.64 + Math.random() * 0.22;
              vCol[k * 3 + 2] = 0.88 + Math.random() * 0.12;
            } else {
              vCol[k * 3]     = 0.48;
              vCol[k * 3 + 1] = 0.54;
              vCol[k * 3 + 2] = 0.66;
            }
          }
          voidGalaxiesGeo.setAttribute('position', new THREE.BufferAttribute(vPos, 3));
          voidGalaxiesGeo.setAttribute('color', new THREE.BufferAttribute(vCol, 3));
          const vMat = new THREE.PointsMaterial({
            vertexColors: true,
            size: item.size * 0.12,
            map: createRoundParticleTexture(),
            transparent: true,
            opacity: 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          });
          const vPts = new THREE.Points(voidGalaxiesGeo, vMat);
          vPts.raycast = () => {};
          mesh.add(vPts);
        }

        if (item.id === "sagittarius-a-star") {
          engine.sagAGroup = new THREE.Group();
          engine.sagAGroup.position.set(item.position[0], item.position[1], item.position[2]);
          engine.sagAGroup.userData = item;

          const R = item.size; // 3.1

          const sagATiltGroup = new THREE.Group();
          sagATiltGroup.rotation.set(0.24, 0.0, 0.40);
          engine.sagAGroup.add(sagATiltGroup);

          const shadowMesh = new THREE.Mesh(
            new THREE.SphereGeometry(R * 1.15, 24, 24),
            new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.0, depthWrite: false })
          );
          shadowMesh.userData = item;
          sagATiltGroup.add(shadowMesh);

          const sagBhMat = createRelativisticBlackHoleMaterial({
            horizonR: R,
            outerMult: 5.4,
            diskInner: 2.95,
            diskOuter: 12.2,
            colHot: 0xfff3d6,
            colMid: 0xf97316,
            colCool: 0x6b140c,
            photonTint: 0xffd79a,
            dopplerStr: 0.66,
            brightness: 1.36,
            spinSpeed: 0.48
          });
          const sagBhMesh = new THREE.Mesh(new THREE.SphereGeometry(R * 5.4, 64, 48), sagBhMat);
          sagBhMesh.name = "saga-relativistic-blackhole";
          sagBhMesh.renderOrder = 4;
          sagBhMesh.raycast = () => {};
          sagATiltGroup.add(sagBhMesh);

          // Animated 3D S-Star Cluster & Gravitational Swirl orbiting Sagittarius A* (Keplerian acceleration near shadow)
          const sagSwarmCount = 340;
          const sagSwarmPos = new Float32Array(sagSwarmCount * 3);
          const sagSwarmCol = new Float32Array(sagSwarmCount * 3);
          const sagSwarmMeta = [];
          for (let k = 0; k < sagSwarmCount; k++) {
            const rNorm = 1.35 + Math.pow(Math.random(), 1.4) * 4.2;
            const rad = R * rNorm;
            const ang = Math.random() * Math.PI * 2;
            const incl = (Math.random() - 0.5) * 1.45;
            const speed = (0.025 / Math.pow(rNorm, 1.35)) * (0.8 + Math.random() * 0.4);
            sagSwarmMeta.push({ rad, ang, incl, speed });
            sagSwarmPos[k * 3]     = Math.cos(ang) * rad;
            sagSwarmPos[k * 3 + 1] = Math.sin(ang) * rad * Math.sin(incl);
            sagSwarmPos[k * 3 + 2] = Math.sin(ang) * rad * Math.cos(incl);
            const c = (k % 4 === 0) ? new THREE.Color(0xbae6fd) : ((k % 3 === 0) ? new THREE.Color(0xfde68a) : new THREE.Color(0xf1f5f9));
            sagSwarmCol[k * 3] = c.r; sagSwarmCol[k * 3 + 1] = c.g; sagSwarmCol[k * 3 + 2] = c.b;
          }
          const sagSwarmGeo = new THREE.BufferGeometry();
          sagSwarmGeo.setAttribute('position', new THREE.BufferAttribute(sagSwarmPos, 3));
          sagSwarmGeo.setAttribute('color', new THREE.BufferAttribute(sagSwarmCol, 3));
          const sagSwarmPts = new THREE.Points(sagSwarmGeo, new THREE.PointsMaterial({
            size: R * 0.11,
            map: createRoundParticleTexture(),
            vertexColors: true,
            transparent: true,
            opacity: 0.76,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          }));
          sagSwarmPts.userData.swarmMeta = sagSwarmMeta;
          sagSwarmPts.raycast = () => {};
          sagATiltGroup.add(sagSwarmPts);
          window._sagASwarm = sagSwarmPts;

          engine.sagAAccretionDisk = new THREE.Group();
          engine.sagAAccretionDisk.rotation.x = -Math.PI * 0.5;
          sagATiltGroup.add(engine.sagAAccretionDisk);

          engine.scene.add(engine.sagAGroup);
          engine.celestialObjects.push(shadowMesh);
          engine.rotatableObjects.push(shadowMesh);
          return;
        }

        const isPlanetaryOrbiter = item.tier === 1 && !["sun", "moon", "sedna", "halley-comet", "oumuamua"].includes(item.id);

        if (isPlanetaryOrbiter) {
          const orbitRadius = Math.sqrt(item.position[0]**2 + item.position[2]**2) * 1.45;
          const nov2026HeliocentricDeg = {
            "mercury": 27.0,
            "venus":   34.0,
            "earth":   39.0,
            "mars":    115.0,
            "ceres":   82.0,
            "jupiter": 134.0,
            "saturn":  11.0,
            "uranus":  63.0,
            "neptune": 2.0
          };
          const eclipDeg = (nov2026HeliocentricDeg[item.id] !== undefined)
            ? nov2026HeliocentricDeg[item.id]
            : (index * 137.5) % 360;
          const startAngle = ((195.0 - eclipDeg) * Math.PI) / 180.0;

          mesh.position.set(
            Math.cos(startAngle) * orbitRadius,
            0,
            Math.sin(startAngle) * orbitRadius
          );

          const obliquityDeg = {
            "mercury": 0.03, "venus": 177.36, "earth": 23.44, "mars": 25.19,
            "ceres": 4.0, "jupiter": 3.13, "saturn": 26.73, "uranus": 97.77, "neptune": 28.32
          };
          if (obliquityDeg[item.id] !== undefined && item.id !== "uranus") {
            mesh.rotation.z = (obliquityDeg[item.id] * Math.PI) / 180.0;
          }
          mesh.userData.spinSpeed = (item.id === "venus") ? -0.0015 :
                                    (item.id === "uranus") ? -0.006 :
                                    (item.id === "jupiter") ? 0.009 : (item.id === "saturn") ? 0.0022 : 0.005;

          const orbitalSpeed = (0.04 / Math.pow(orbitRadius, 0.7));
          engine.orbitingPlanets.push({
            mesh: mesh,
            radius: orbitRadius,
            angle: startAngle,
            speed: orbitalSpeed
          });

          const orbitCurve = new THREE.EllipseCurve(0, 0, orbitRadius, orbitRadius);
          const orbitPoints = orbitCurve.getPoints(120);
          const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPoints.map(p => new THREE.Vector3(p.x, p.y * 0.0, p.y)));
          const orbitMat = new THREE.LineBasicMaterial({
            color: (item.id === "ceres") ? 0x64748b : 0x334155,
            transparent: true,
            opacity: 0.35
          });
          const orbitLine = new THREE.Line(orbitGeo, orbitMat);
          orbitLine.raycast = () => {};
          orbitLine.frustumCulled = false;
          engine.scene.add(orbitLine);
          mesh.userData.orbitLine = orbitLine;

          if (item.id === "saturn") {
            const innerR = item.size * 1.32;
            const outerR = item.size * 2.42;
            const saturnRingGeo = new THREE.RingGeometry(innerR, outerR, 144);
            const saturnRingMat = new THREE.ShaderMaterial({
              uniforms: {
                uInnerR: { value: innerR },
                uOuterR: { value: outerR },
                uPlanetR: { value: item.size * 0.995 }
              },
              vertexShader: `
                #include <common>
                #include <logdepthbuf_pars_vertex>
                varying vec3 vLocalPos;
                varying vec3 vWorldPos;
                varying vec3 vPlanetCenter;
                void main() {
                  vLocalPos = position;
                  vec4 wp = modelMatrix * vec4(position, 1.0);
                  vWorldPos = wp.xyz;
                  vPlanetCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
                  gl_Position = projectionMatrix * viewMatrix * wp;
                  #include <logdepthbuf_vertex>
                }
              `,
              fragmentShader: `
                #include <common>
                #include <logdepthbuf_pars_fragment>
                uniform float uInnerR;
                uniform float uOuterR;
                uniform float uPlanetR;
                varying vec3 vLocalPos;
                varying vec3 vWorldPos;
                varying vec3 vPlanetCenter;

                void main() {
                  #include <logdepthbuf_fragment>
                  float r = length(vLocalPos.xy);
                  float t = clamp((r - uInnerR) / (uOuterR - uInnerR), 0.0, 1.0);

                  // Cassini-calibrated radial structure: C (crepe), B (dense icy), Cassini Division, A, Encke & Keeler gaps
                  float fineBands = 0.80 + 0.14 * sin(t * 112.0) * cos(t * 43.0) + 0.06 * sin(t * 240.0);
                  float cToB      = smoothstep(0.18, 0.24, t);
                  float bToA      = smoothstep(0.66, 0.70, t);
                  float cassini   = 1.0 - smoothstep(0.60, 0.625, t) * (1.0 - smoothstep(0.665, 0.69, t)) * 0.94;
                  float encke     = 1.0 - smoothstep(0.865, 0.873, t) * (1.0 - smoothstep(0.881, 0.889, t)) * 0.84;
                  float keeler    = 1.0 - smoothstep(0.955, 0.962, t) * (1.0 - smoothstep(0.966, 0.972, t)) * 0.72;
                  float edgeFade  = smoothstep(0.0, 0.045, t) * (1.0 - smoothstep(0.955, 1.0, t));

                  vec3 colC = vec3(0.42, 0.39, 0.36);
                  vec3 colB = vec3(0.88, 0.81, 0.68);
                  vec3 colA = vec3(0.68, 0.65, 0.59);
                  vec3 baseCol = mix(colC, colB, cToB);
                  baseCol = mix(baseCol, colA, bToA) * fineBands;

                  // Real-time analytical planet-on-ring ray-sphere shadow (sharp umbra matching 9.5 AU Sun angular size)
                  vec3 toSun = normalize(-vWorldPos);
                  vec3 rel = vWorldPos - vPlanetCenter;
                  float proj = dot(rel, toSun);
                  float shadow = 1.0;
                  if (proj < 0.0) {
                    float perpDist = length(rel - toSun * proj);
                    float penumbra = smoothstep(uPlanetR * 0.985, uPlanetR * 1.022, perpDist);
                    shadow = mix(0.022, 1.0, penumbra);
                  }

                  // Subtle ice-crystal phase response (opposition brightening + faint backlit Mie scatter)
                  vec3 toCam = normalize(cameraPosition - vWorldPos);
                  float phase = dot(toSun, toCam);
                  float forwardGlow = pow(max(-phase, 0.0), 4.0) * 0.24 * (1.0 - cToB * 0.35);
                  float backScatter = 0.88 + 0.18 * smoothstep(-0.2, 1.0, phase);

                  float opticalDepth = mix(0.15, 0.60, cToB);
                  opticalDepth = mix(opticalDepth, 0.42, bToA);
                  float alpha = clamp(opticalDepth * cassini * encke * keeler * edgeFade * (0.72 + 0.28 * fineBands), 0.0, 0.64);

                  gl_FragColor = vec4(baseCol * (backScatter + forwardGlow) * shadow, alpha);
                }
              `,
              side: THREE.DoubleSide,
              transparent: true,
              depthWrite: false
            });
            const saturnRing = new THREE.Mesh(saturnRingGeo, saturnRingMat);
            saturnRing.name = "saturn-rings";
            saturnRing.rotation.x = Math.PI / 2;
            saturnRing.raycast = () => {};
            mesh.add(saturnRing);

            // === SATURN RING ICE BOULDERS & SPARKLING DUST FIELD (GPU INSTANCED) ===
            (function addSaturnRingDebris() {
              const sharedTimeUniform = (window._novaGpuBeltUniforms && window._novaGpuBeltUniforms.uTime)
                ? window._novaGpuBeltUniforms.uTime
                : { value: 0.0 };

              // 1. 720 sculpted water-ice boulders & shepherd-scale ring chunks
              const BOULDER_COUNT = 720;
              const iceGeo = new THREE.SphereGeometry(1.0, 10, 8);
              const icePos = iceGeo.attributes.position;
              for (let i = 0; i < icePos.count; i++) {
                const vx = icePos.getX(i), vy = icePos.getY(i), vz = icePos.getZ(i);
                const len = Math.hypot(vx, vy, vz) || 1.0;
                const nx = vx / len, ny = vy / len, nz = vz / len;
                const lump = fbm3D(nx * 1.9 + 3.4, ny * 1.9 - 2.1, nz * 1.9 + 1.2, 3);
                const rad = 0.68 + lump * 0.50;
                icePos.setXYZ(i, nx * rad * 1.18, ny * rad * 0.76, nz * rad * 0.96);
              }
              iceGeo.computeVertexNormals();

              const aRingOrbit = new Float32Array(BOULDER_COUNT * 4); // radius, startAngle, zOffset, angSpeed
              const aRingRock  = new Float32Array(BOULDER_COUNT * 4); // scale, tumbleX, tumbleY, albedo

              for (let i = 0; i < BOULDER_COUNT; i++) {
                // Sample radial t across C, B, and A rings while carving out the Cassini Division
                let t = Math.random();
                if (t > 0.605 && t < 0.685) {
                  t = (Math.random() < 0.5) ? (0.22 + Math.random() * 0.37) : (0.70 + Math.random() * 0.27);
                }
                const r = innerR + t * (outerR - innerR);
                const angle = Math.random() * Math.PI * 2.0;
                const zOff = (Math.random() - 0.5) * 2.0 * (item.size * 0.017);
                const angSpeed = 0.14 / Math.pow(r / item.size, 1.5);

                const i4 = i * 4;
                aRingOrbit[i4]     = r;
                aRingOrbit[i4 + 1] = angle;
                aRingOrbit[i4 + 2] = zOff;
                aRingOrbit[i4 + 3] = angSpeed;

                const sizeRoll = Math.pow(Math.random(), 2.2);
                aRingRock[i4]     = item.size * (0.006 + sizeRoll * 0.020);
                aRingRock[i4 + 1] = (Math.random() - 0.5) * 0.55;
                aRingRock[i4 + 2] = (Math.random() - 0.5) * 0.55;
                aRingRock[i4 + 3] = 0.72 + Math.random() * 0.34;
              }

              iceGeo.setAttribute("aRingOrbit", new THREE.InstancedBufferAttribute(aRingOrbit, 4));
              iceGeo.setAttribute("aRingRock",  new THREE.InstancedBufferAttribute(aRingRock, 4));

              const iceBoulderMat = new THREE.ShaderMaterial({
                uniforms: {
                  uTime: sharedTimeUniform,
                  uPlanetR: { value: item.size * 0.995 }
                },
                vertexShader: `
                  #include <common>
                  #include <logdepthbuf_pars_vertex>
                  attribute vec4 aRingOrbit;
                  attribute vec4 aRingRock;
                  uniform float uTime;
                  varying vec3 vWorldNormal;
                  varying vec3 vWorldPos;
                  varying vec3 vPlanetCenter;
                  varying float vAlbedo;

                  mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0,0.0,0.0, 0.0,c,-s, 0.0,s,c); }
                  mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c,-s,0.0, s,c,0.0, 0.0,0.0,1.0); }

                  void main() {
                    float r = aRingOrbit.x;
                    float theta = aRingOrbit.y + uTime * aRingOrbit.w;
                    vec3 center = vec3(cos(theta) * r, sin(theta) * r, aRingOrbit.z);

                    vec3 triaxial = vec3(
                      0.78 + 0.44 * fract(sin(aRingOrbit.y * 23.1) * 43758.5453),
                      0.74 + 0.42 * fract(sin(aRingRock.y * 41.7 + r) * 24634.6345),
                      0.76 + 0.46 * fract(sin(aRingRock.z * 59.3 + aRingOrbit.y) * 19453.2134)
                    );

                    mat3 spin = rotZ(uTime * aRingRock.z + aRingOrbit.y) * rotX(uTime * aRingRock.y);
                    vec3 localPos = center + spin * (position * triaxial * aRingRock.x);

                    vec4 wp = modelMatrix * vec4(localPos, 1.0);
                    vWorldPos = wp.xyz;
                    vPlanetCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
                    vWorldNormal = normalize(mat3(modelMatrix) * (spin * (normal / triaxial)));
                    vAlbedo = aRingRock.w;

                    gl_Position = projectionMatrix * viewMatrix * wp;
                    #include <logdepthbuf_vertex>
                  }
                `,
                fragmentShader: `
                  #include <common>
                  #include <logdepthbuf_pars_fragment>
                  uniform float uPlanetR;
                  varying vec3 vWorldNormal;
                  varying vec3 vWorldPos;
                  varying vec3 vPlanetCenter;
                  varying float vAlbedo;

                  void main() {
                    #include <logdepthbuf_fragment>
                    vec3 N = normalize(vWorldNormal);
                    vec3 L = normalize(-vWorldPos);
                    vec3 V = normalize(cameraPosition - vWorldPos);

                    // Analytical Saturn planet-on-boulder shadow
                    vec3 rel = vWorldPos - vPlanetCenter;
                    float proj = dot(rel, L);
                    float shadow = 1.0;
                    if (proj < 0.0) {
                      float perpDist = length(rel - L * proj);
                      shadow = mix(0.03, 1.0, smoothstep(uPlanetR * 0.985, uPlanetR * 1.022, perpDist));
                    }

                    float diff = smoothstep(-0.06, 0.92, dot(N, L));
                    float spec = pow(max(dot(reflect(-L, N), V), 0.0), 18.0) * 0.28 * diff;

                    // Dirty water-ice & frost-coated silicate palette
                    vec3 darkIce = vec3(0.035, 0.038, 0.046);
                    vec3 litIce  = mix(vec3(0.76, 0.71, 0.62), vec3(0.95, 0.93, 0.89), clamp(vAlbedo - 0.12, 0.0, 1.0));
                    vec3 col = mix(darkIce, litIce + vec3(spec), 0.05 + 0.95 * diff * shadow);

                    gl_FragColor = vec4(col, 1.0);
                  }
                `
              });

              const saturnRingBoulders = new THREE.InstancedMesh(iceGeo, iceBoulderMat, BOULDER_COUNT);
              saturnRingBoulders.name = "saturn-ring-ice-boulders";
              saturnRingBoulders.frustumCulled = false;
              saturnRingBoulders.raycast = () => {};
              saturnRing.add(saturnRingBoulders);

              // 2. 2,200 sparkling ice-dust & micro-gravel motes orbiting through the ring plane
              const DUST_COUNT = 2200;
              const dustPos    = new Float32Array(DUST_COUNT * 3);
              const dustOrbit  = new Float32Array(DUST_COUNT * 4);
              const dustStyle  = new Float32Array(DUST_COUNT * 2); // size, brightness

              for (let i = 0; i < DUST_COUNT; i++) {
                let t = Math.random();
                if (t > 0.605 && t < 0.685) {
                  t = (Math.random() < 0.55) ? (0.20 + Math.random() * 0.39) : (0.695 + Math.random() * 0.29);
                }
                const r = innerR + t * (outerR - innerR);
                const angle = Math.random() * Math.PI * 2.0;
                const zOff = (Math.random() - 0.5) * 2.0 * (item.size * 0.022);
                const angSpeed = 0.14 / Math.pow(r / item.size, 1.5);

                dustPos[i * 3]     = Math.cos(angle) * r;
                dustPos[i * 3 + 1] = Math.sin(angle) * r;
                dustPos[i * 3 + 2] = zOff;

                const i4 = i * 4;
                dustOrbit[i4]     = r;
                dustOrbit[i4 + 1] = angle;
                dustOrbit[i4 + 2] = zOff;
                dustOrbit[i4 + 3] = angSpeed;

                dustStyle[i * 2]     = 1.4 + Math.pow(Math.random(), 2.0) * 3.8;
                dustStyle[i * 2 + 1] = 0.45 + Math.random() * 0.55;
              }

              const dustGeo = new THREE.BufferGeometry();
              dustGeo.setAttribute("position",   new THREE.BufferAttribute(dustPos, 3));
              dustGeo.setAttribute("aDustOrbit", new THREE.BufferAttribute(dustOrbit, 4));
              dustGeo.setAttribute("aDustStyle", new THREE.BufferAttribute(dustStyle, 2));

              const dustMat = new THREE.ShaderMaterial({
                uniforms: {
                  uTime: sharedTimeUniform,
                  uPlanetR: { value: item.size * 0.995 }
                },
                vertexShader: `
                  #include <common>
                  #include <logdepthbuf_pars_vertex>
                  attribute vec4 aDustOrbit;
                  attribute vec2 aDustStyle;
                  uniform float uTime;
                  varying vec3 vWorldPos;
                  varying vec3 vPlanetCenter;
                  varying float vBright;

                  void main() {
                    float r = aDustOrbit.x;
                    float theta = aDustOrbit.y + uTime * aDustOrbit.w;
                    vec3 localPos = vec3(cos(theta) * r, sin(theta) * r, aDustOrbit.z);
                    vec4 wp = modelMatrix * vec4(localPos, 1.0);
                    vWorldPos = wp.xyz;
                    vPlanetCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
                    vBright = aDustStyle.y;

                    vec4 mvPosition = viewMatrix * wp;
                    gl_Position = projectionMatrix * mvPosition;
                    float dist = max(0.35, -mvPosition.z);
                    gl_PointSize = clamp(aDustStyle.x * (18.0 / dist), 1.1, 6.5);
                    #include <logdepthbuf_vertex>
                  }
                `,
                fragmentShader: `
                  #include <common>
                  #include <logdepthbuf_pars_fragment>
                  uniform float uPlanetR;
                  varying vec3 vWorldPos;
                  varying vec3 vPlanetCenter;
                  varying float vBright;

                  void main() {
                    #include <logdepthbuf_fragment>
                    float d = length(gl_PointCoord - vec2(0.5));
                    if (d > 0.5) discard;
                    float core = pow(1.0 - d * 2.0, 1.8);

                    vec3 L = normalize(-vWorldPos);
                    vec3 rel = vWorldPos - vPlanetCenter;
                    float proj = dot(rel, L);
                    float shadow = 1.0;
                    if (proj < 0.0) {
                      float perpDist = length(rel - L * proj);
                      shadow = mix(0.02, 1.0, smoothstep(uPlanetR * 0.985, uPlanetR * 1.022, perpDist));
                    }

                    vec3 iceTint = mix(vec3(0.84, 0.78, 0.68), vec3(0.98, 0.97, 0.94), vBright);
                    gl_FragColor = vec4(iceTint * shadow, core * (0.38 + 0.52 * vBright) * shadow);
                  }
                `,
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending
              });

              const saturnRingDust = new THREE.Points(dustGeo, dustMat);
              saturnRingDust.name = "saturn-ring-ice-dust";
              saturnRingDust.frustumCulled = false;
              saturnRingDust.raycast = () => {};
              saturnRing.add(saturnRingDust);
            })();
          }
        } else {
          applyCosmicDepthProportions(item);
        mesh.position.set(item.position[0], item.position[1], item.position[2]);

          if (item.id === "halley-comet") {
            const a = 18.0;
            const b = 6.8;
            const cx = 11.5;
            const cometCurve = new THREE.EllipseCurve(cx, 0, a, b, 0, 2 * Math.PI, false, 0);
            const points = cometCurve.getPoints(120);
            const cometGeo = new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(p.x, p.y * 0.35, p.y)));
            const cometMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 });
            const cometLine = new THREE.Line(cometGeo, cometMat);
            cometLine.raycast = () => {};
            engine.scene.add(cometLine);
            mesh.userData.orbitLine = cometLine;

            engine.halleyOrbitObj = {
              mesh: mesh,
              a: a,
              b: b,
              cx: cx,
              angle: 0.0
            };
          } else if (item.id === "oumuamua") {
            const hypPts = [];
            for (let t = -2.2; t <= 2.2; t += 0.05) {
              hypPts.push(getOumuamuaPosition(t));
            }
            const hypGeo = new THREE.BufferGeometry().setFromPoints(hypPts);
            const hypMat = new THREE.LineBasicMaterial({
              color: 0xf87171,
              transparent: true,
              opacity: 0.28
            });
            const hypLine = new THREE.Line(hypGeo, hypMat);
            hypLine.raycast = () => {};
            engine.scene.add(hypLine);
            mesh.userData.orbitLine = hypLine;

            engine.oumuamuaOrbitObj = {
              mesh: mesh,
              t: -2.0,
              speed: 0.0035
            };
          }
        }

        engine.rotatableObjects.push(mesh);
        engine.scene.add(mesh);

        if (item.id === 'earth' || (item.name && item.name.toLowerCase().includes('earth'))) {
          engine.earthMeshRef = mesh;
          window.earthMeshRef = mesh;
        }
        if (item.id === 'moon' || (item.name && item.name.toLowerCase().includes('moon'))) {
          engine.moonMeshRef = mesh;
          window.moonMeshRef = mesh;
          mesh.userData.isMoon = true;
        }

        engine.celestialObjects.push(mesh);
      }

      function finalizeCatalogNodes(applyTexturesNow) {
        if (!_finalized) {
          _finalized = true;
          engine.buildCelestialObjectLabels();
          if (typeof onComplete === 'function') onComplete();
        }
        if (applyTexturesNow && !window._texturesInitialized && typeof applyCharacteristicTexturesToScene === 'function') {
          applyCharacteristicTexturesToScene();
          window._texturesInitialized = true;
        }
      }

      if (document.documentElement.classList.contains("is-booting") && localStorage.getItem("hasBootedSession") !== "true") {
        const scheduleIdle = window.requestIdleCallback
          ? (fn) => window.requestIdleCallback(fn, { timeout: 120 })
          : (fn) => setTimeout(fn, 24);

        const processBatch = () => {
          const t0 = performance.now();
          // 2.5ms idle budget prevents even micro-hitches on the boot cursor
          while (_nodeIdx < engine.catalog.length && performance.now() - t0 < 2.5) {
            buildSingleCatalogNode(engine.catalog[_nodeIdx], _nodeIdx);
            _nodeIdx++;
          }
          if (_nodeIdx < engine.catalog.length) {
            scheduleIdle(processBatch);
          }
          // Hold buildCelestialObjectLabels() + 4K textures until portal click flush
        };

        window._flushNovaCatalogNodes = () => {
          while (_nodeIdx < engine.catalog.length) {
            buildSingleCatalogNode(engine.catalog[_nodeIdx], _nodeIdx);
            _nodeIdx++;
          }
          finalizeCatalogNodes(true);
        };

        requestAnimationFrame(processBatch);
      } else {
        for (let i = 0; i < engine.catalog.length; i++) {
          buildSingleCatalogNode(engine.catalog[i], i);
        }
        finalizeCatalogNodes(true);
      }
    }

function ensurePhotorealisticLighting() {
      if (window._photorealLightsAdded) return;
      window._photorealLightsAdded = true;

      // Solar PointLight at origin (0,0,0) with infinite range and zero distance decay for consistent lighting across scales
      const solarLight = new THREE.PointLight(0xfffbeb, 3.6, 0, 0);
      solarLight.position.set(0, 0, 0);
      engine.scene.add(solarLight);

      // Minimal deep-space starlight fill so night hemispheres stay authentically dark
      const hemiLight = new THREE.HemisphereLight(0xcbd5e1, 0x1e293b, 0.24);
    const starlightRim = new THREE.DirectionalLight(0x93c5fd, 0.32);
    starlightRim.position.set(-120, 80, -140);
    engine.scene.add(starlightRim);
      engine.scene.add(hemiLight);

      if (typeof engine.renderer !== "undefined" && engine.renderer) {
        engine.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        engine.renderer.toneMappingExposure = 1.12;
      }
    }

function applyCosmicDepthProportions(item) {
      if (!item || !item.position || item.position.length < 3) return;
      const id = (item.id || '').toLowerCase();
      const type = (item.type || '').toLowerCase();
      const tier = item.tier || 1;

      // Keep Solar System (Tier 1: Sun, Planets, Moons, Asteroid Belt) untouched at the core
      const solarSystemIds = [
        'sun', 'sol', 'mercury', 'venus', 'earth', 'moon', 'mars',
        'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'ceres', 'halley'
      ];
      if (tier === 1 || solarSystemIds.includes(id) || type.includes('planet') || type === 'moon') {
        return;
      }

      let x = item.position[0], y = item.position[1], z = item.position[2];
      let currentDist = Math.sqrt(x * x + y * y + z * z);
      if (currentDist < 0.001) currentDist = 1.0;

      // Unit direction vector from Sol Core (0,0,0)
      const ux = x / currentDist;
      const uy = y / currentDist;
      const uz = z / currentDist;

      // Assign target radial distance shell based on astrophysical category/tier
      let targetDist = currentDist;
      if (['el-gordo', 'shapley-supercluster', 'great-attractor', 'smacs-0723', 'gn-z11', 'ton-618', 'bootes-void'].includes(id) || tier === 4) {
        // Tier 4: Deep Cosmological Web & Quasars
        targetDist = 2800 + (currentDist * 8.5);
      } else if (['andromeda', 'sombrero-galaxy', 'centaurus-a', 'messier-87', 'lmc', 'smc', 'triangulum'].includes(id) || type.includes('galaxy') || tier === 3) {
        // Tier 3: Galaxies & Local Group
        targetDist = 1100 + (currentDist * 5.2);
      } else if (['eagle-nebula', 'crab-nebula', 'orion-nebula', 'pillars-of-creation'].includes(id) || type.includes('nebula')) {
        // Tier 2B: Galactic Nebulae & Supernova Remnants
        targetDist = 480 + (currentDist * 3.0);
      } else {
        // Tier 2A: Stellar Neighbors, Pulsars, Stellar Black Holes
        targetDist = 260 + (currentDist * 2.2);
      }

      // Add vertical (Y-axis) 3D dispersion so objects don't sit on a flat pancake plane
      const hash = id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
      const verticalSpread = Math.sin(hash * 1.37) * 0.38;
      const ny = uy + verticalSpread;
      const norm = Math.sqrt(ux * ux + ny * ny + uz * uz) || 1.0;

      item.position[0] = (ux / norm) * targetDist;
      item.position[1] = (ny / norm) * targetDist;
      item.position[2] = (uz / norm) * targetDist;
    }

function applyCharacteristicTexturesToScene() {
      if (window._isApplyingTextures) return;
      window._isApplyingTextures = true;
      ensurePhotorealisticLighting();

      const meshQueue = [];
      engine.scene.traverse((obj) => {
        if (!obj.isMesh || !obj.geometry || !obj.material) return;
        if (obj.userData && obj.userData._nasaTextured) return;
        if (obj.geometry.type === 'RingGeometry' || obj.geometry.type === 'TorusGeometry' || obj.geometry.type === 'ConeGeometry' || obj.geometry.type === 'TubeGeometry') return;
        if (obj.material && obj.material.isShaderMaterial) return;

        const meta = (obj.userData && obj.userData.name) ? obj.userData :
                     (obj.parent && obj.parent.userData && obj.parent.userData.name) ? obj.parent.userData : null;
        if (!meta || !meta.name) return;
        if (obj.material.wireframe) return;
        if (['earendel', 'sagittarius-a-star', 'ton-618', 'andromeda', 'triangulum', 'sombrero-galaxy', 'messier-87', 'bootes-void', 'el-gordo', 'centaurus-a', 'crab-nebula', 'eagle-nebula', 'orion-nebula', 'lmc', 'smc', 'great-attractor', 'shapley-supercluster', 'smacs-0723', 'gn-z11'].includes(meta.id)) return;
        if (obj.material.transparent && obj.material.opacity < 0.75) return;

        const kind = classifyMeshTextureKind(meta.name, meta.type);
        if (!kind) return;
        meshQueue.push({ obj, meta, kind });
      });

      let qIdx = 0;
      let texturedCount = 0;

      function processTextureBatch() {
        const isBooting = document.documentElement.classList.contains("is-booting") && !document.documentElement.classList.contains("is-preloading");
        const startT = performance.now();
        let processedThisFrame = 0;
        while (qIdx < meshQueue.length && (isBooting ? processedThisFrame < 1 : (performance.now() - startT) < 8)) {
          processedThisFrame++;
          const { obj, meta, kind } = meshQueue[qIdx++];
          if (obj.userData._nasaTextured) continue;

          const procTex = buildNASACanvasTexture(kind);
          const bumpTex = nasaBumpCache[kind];
          const isSelfLuminous = (kind === 'sun' || kind.startsWith('star-') || kind === 'stephenson' || kind.startsWith('nebula-') || kind.startsWith('galaxy-'));

          if (kind === 'sun') {
            obj.material = createAnimatedSunMaterial();
            if (!obj.getObjectByName("sun-chromosphere-spicules")) {
              obj.add(createAnimatedCoronaLayer((meta && meta.size) ? meta.size : 2.5));
            }
          } else if (isSelfLuminous) {
            obj.userData._isSelfLuminousStar = true;
            const starId = String((meta && meta.id) || '').toLowerCase();
            const isSupergiant = (starId === 'stephenson-2-18' || starId === 'betelgeuse' || kind === 'stephenson');
            const isRedDwarf   = (starId === 'trappist-1' || starId === 'barnards-star' || starId === 'proxima-centauri' || kind === 'star-m');
            const isBlueWhite  = (starId === 'sirius' || kind === 'star-a' || kind === 'star-b' || kind === 'star-o');
            const isWarmYellow = (starId === 'polaris' || starId === 'alpha-centauri' || kind === 'star-f' || kind === 'star-g');

            const starUniforms = {
              uTime: (window.sunShaderUniforms && window.sunShaderUniforms.uTime) ? window.sunShaderUniforms.uTime : { value: 0.0 },
              uColDeep:  { value: new THREE.Color(isSupergiant ? 0x3b0904 : isRedDwarf ? 0x450a0a : isBlueWhite ? 0x93c5fd : isWarmYellow ? 0xd9a04a : 0x7c2d12) },
              uColMid:   { value: new THREE.Color(isSupergiant ? 0xc23b16 : isRedDwarf ? 0xdc2626 : isBlueWhite ? 0xe0f2fe : isWarmYellow ? 0xfef3c7 : 0xf97316) },
              uColHot:   { value: new THREE.Color(isSupergiant ? 0xffb35c : isRedDwarf ? 0xff9e64 : isBlueWhite ? 0xffffff : isWarmYellow ? 0xffffff : 0xfff7ed) },
              uColLimb:  { value: new THREE.Color(isSupergiant ? 0x7f1d1d : isRedDwarf ? 0x991b1b : isBlueWhite ? 0xbfdbfe : isWarmYellow ? 0xf5d08a : 0xc2410c) },
              uCellFreq: { value: isSupergiant ? 5.8 : isRedDwarf ? 12.5 : 22.0 },
              uContrast: { value: isSupergiant ? 1.18 : isRedDwarf ? 0.78 : 0.26 },
              uSpotStr:  { value: isRedDwarf ? 0.45 : isSupergiant ? 0.28 : 0.05 }
            };

            obj.material = new THREE.ShaderMaterial({
              uniforms: starUniforms,
              depthWrite: true,
              depthTest: true,
              vertexShader: `
                #include <common>
                #include <logdepthbuf_pars_vertex>
                varying vec3 vLocalPos;
                varying vec3 vWorldNormal;
                varying vec3 vViewDir;
                void main() {
                  vLocalPos = normalize(position);
                  vec4 wp = modelMatrix * vec4(position, 1.0);
                  vWorldNormal = normalize(mat3(modelMatrix) * normal);
                  vViewDir = normalize(cameraPosition - wp.xyz);
                  gl_Position = projectionMatrix * viewMatrix * wp;
                  #include <logdepthbuf_vertex>
                }
              `,
              fragmentShader: `
                #include <common>
                #include <logdepthbuf_pars_fragment>
                uniform float uTime;
                uniform vec3 uColDeep;
                uniform vec3 uColMid;
                uniform vec3 uColHot;
                uniform vec3 uColLimb;
                uniform float uCellFreq;
                uniform float uContrast;
                uniform float uSpotStr;
                varying vec3 vLocalPos;
                varying vec3 vWorldNormal;
                varying vec3 vViewDir;

                float hash(vec3 p) {
                  p = fract(p * vec3(443.897, 441.423, 437.195));
                  p += dot(p, p.yzx + 19.19);
                  return fract((p.x + p.y) * p.z);
                }
                float noise3D(vec3 p) {
                  vec3 i = floor(p), f = fract(p);
                  f = f * f * (3.0 - 2.0 * f);
                  return mix(
                    mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
                    mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y),
                    f.z
                  );
                }
                float fbm(vec3 p) {
                  float v = 0.0, a = 0.5;
                  for (int i = 0; i < 4; i++) { v += a * noise3D(p); p = p * 2.05 + vec3(11.3, -7.4, 15.1); a *= 0.5; }
                  return v;
                }

                void main() {
                  #include <logdepthbuf_fragment>
                  float t = uTime * 0.14;
                  vec3 p = normalize(vLocalPos);
                  vec3 warp = vec3(
                    fbm(p * (uCellFreq * 0.45) + vec3(t, -t * 0.8, t * 0.5)),
                    fbm(p * (uCellFreq * 0.45) + vec3(-t * 0.7, t, 5.2)),
                    fbm(p * (uCellFreq * 0.45) + vec3(3.1, -t * 0.9, t * 0.6))
                  );
                  float cells = fbm(p * uCellFreq + warp * 1.45 + vec3(t * 0.5, -t * 0.4, t * 0.35));
                  float fine  = fbm(p * (uCellFreq * 2.4) - warp * 1.1 - vec3(t * 0.7));
                  float spots = smoothstep(0.66, 0.86, fbm(p * 4.5 + vec3(2.1, -3.4, 1.8))) * uSpotStr;

                  float heat = mix(0.62, 1.0, clamp(cells * 0.68 + fine * 0.32, 0.0, 1.0));
                  heat = mix(0.84, heat, uContrast) - spots * 0.58;
                  heat = clamp(heat, 0.0, 1.15);

                  vec3 surfCol = (heat < 0.45)
                    ? mix(uColDeep, uColMid, heat / 0.45)
                    : mix(uColMid, uColHot, clamp((heat - 0.45) / 0.62, 0.0, 1.0));

                  // Physical Eddington limb darkening (always 100% self-luminous, never shadowed by Sol)
                  float mu = clamp(dot(normalize(vWorldNormal), normalize(vViewDir)), 0.0, 1.0);
                  float limbDark = 0.54 + 0.52 * pow(max(mu, 0.0001), 0.48);
                  float limbMix  = pow(max(mu, 0.0001), 0.58);
                  vec3 finalCol  = mix(uColLimb, surfCol, 0.30 + 0.70 * limbMix) * limbDark;

                  gl_FragColor = vec4(finalCol, 1.0);
                }
              `
            });

            // Subtle linear-radius volumetric stellar corona shell (no ring-light hoop)
            if (!obj.getObjectByName("stellar-corona-shell") && (isSupergiant || isRedDwarf || isWarmYellow || isBlueWhite)) {
              const sRad = (meta && meta.size) ? meta.size : 1.0;
              const cGeo = new THREE.SphereGeometry(sRad * 1.38, 48, 48);
              const cMat = new THREE.ShaderMaterial({
                uniforms: {
                  uCoronaCol: { value: new THREE.Color(isSupergiant ? 0xea580c : isRedDwarf ? 0xdc2626 : isBlueWhite ? 0x93c5fd : 0xfde68a) }
                },
                transparent: true,
                depthWrite: false,
                side: THREE.BackSide,
                blending: THREE.AdditiveBlending,
                vertexShader: `
                  #include <common>
                  #include <logdepthbuf_pars_vertex>
                  varying vec3 vWorldNormal;
                  varying vec3 vViewDir;
                  void main() {
                    vec4 wp = modelMatrix * vec4(position, 1.0);
                    vWorldNormal = normalize(mat3(modelMatrix) * normal);
                    vViewDir = normalize(cameraPosition - wp.xyz);
                    gl_Position = projectionMatrix * viewMatrix * wp;
                    #include <logdepthbuf_vertex>
                  }
                `,
                fragmentShader: `
                  #include <common>
                  #include <logdepthbuf_pars_fragment>
                  uniform vec3 uCoronaCol;
                  varying vec3 vWorldNormal;
                  varying vec3 vViewDir;
                  void main() {
                    #include <logdepthbuf_fragment>
                    float ndotv = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
                    float projR = 1.38 * sqrt(max(0.0, 1.0 - ndotv * ndotv));
                    float d = clamp((projR - 1.0) / 0.38, 0.0, 1.0);
                    float glow = smoothstep(0.0, 0.12, d) * exp(-d * 4.4) * pow(1.0 - d, 2.0) * 0.34;
                    gl_FragColor = vec4(uCoronaCol, glow);
                  }
                `
              });
              const cMesh = new THREE.Mesh(cGeo, cMat);
              cMesh.name = "stellar-corona-shell";
              cMesh.raycast = () => {};
              obj.add(cMesh);
            }
          } else {
            const isOceanWorld = (kind === 'earth');
            const isGasGiant = (kind === 'jupiter' || kind === 'saturn' || kind === 'uranus' || kind === 'neptune' || kind === 'venus');
            const isOumuamua = (kind === 'oumuamua');
            // === NOVA UPGRADE: HIGH-RELIEF 3D CRATER & BEDROCK DISPLACEMENT ===
            const isCrateredRocky = (kind === 'ceres' || kind === 'moon' || kind === 'mercury' || kind === 'mars');
            let reliefTex = bumpTex || null;
            let dispScale = 0.0;

            if (isCrateredRocky) {
              // Subdivide geometry so vertex displacement carves jagged silhouettes & real crater bowls
              const baseR = (meta && meta.size) ? meta.size : 0.4;
              if (obj.geometry && obj.geometry.type === 'SphereGeometry') {
                obj.geometry.dispose();
                obj.geometry = new THREE.SphereGeometry(baseR, 96, 64);
              }

              // Procedural multi-scale crater & rocky grit heightmap (512x256 equirectangular)
              window._novaCraterHeightCache = window._novaCraterHeightCache || {};
              if (!window._novaCraterHeightCache[kind]) {
                const cw = 512, ch = 256;
                const cCanvas = document.createElement('canvas');
                cCanvas.width = cw; cCanvas.height = ch;
                const cCtx = cCanvas.getContext('2d');
                cCtx.fillStyle = '#808080';
                cCtx.fillRect(0, 0, cw, ch);

                // Deterministic PRNG per body
                let seed = kind.split('').reduce((a, c) => a + c.charCodeAt(0) * 31, 1337);
                const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

                // 1. Coarse tectonic ridges / highlands
                for (let i = 0; i < 45; i++) {
                  const x = rand() * cw, y = rand() * ch;
                  const rad = 18 + rand() * 52;
                  const g = cCtx.createRadialGradient(x, y, 0, x, y, rad);
                  const hi = rand() > 0.45 ? 168 : 92;
                  g.addColorStop(0, `rgba(${hi},${hi},${hi},0.35)`);
                  g.addColorStop(1, 'rgba(128,128,128,0)');
                  cCtx.fillStyle = g;
                  cCtx.beginPath(); cCtx.arc(x, y, rad, 0, Math.PI * 2); cCtx.fill();
                }

                // 2. Deep impact craters with raised jagged rims & central peaks
                const craterCount = (kind === 'mars') ? 95 : 165;
                for (let i = 0; i < craterCount; i++) {
                  const x = rand() * cw;
                  const y = 16 + rand() * (ch - 32);
                  const rad = (i < 14) ? (14 + rand() * 22) : (3 + rand() * 11);
                  const g = cCtx.createRadialGradient(x, y, rad * 0.08, x, y, rad * 1.25);
                  // Central uplift on large craters, deep black bowl, bright raised rim
                  g.addColorStop(0.00, i < 14 ? 'rgba(155,155,155,0.75)' : 'rgba(20,20,20,0.85)');
                  g.addColorStop(0.25, 'rgba(18,18,18,0.85)');
                  g.addColorStop(0.72, 'rgba(40,40,40,0.70)');
                  g.addColorStop(0.88, 'rgba(235,235,235,0.88)');
                  g.addColorStop(1.00, 'rgba(128,128,128,0.0)');
                  cCtx.fillStyle = g;
                  cCtx.beginPath(); cCtx.arc(x, y, rad * 1.25, 0, Math.PI * 2); cCtx.fill();
                }

                // 3. Fine rocky micro-grit
                const img = cCtx.getImageData(0, 0, cw, ch);
                const d = img.data;
                for (let p = 0; p < d.length; p += 4) {
                  const grit = (rand() - 0.5) * 34;
                  const v = Math.max(0, Math.min(255, d[p] + grit));
                  d[p] = d[p + 1] = d[p + 2] = v;
                }
                cCtx.putImageData(img, 0, 0);

                const hTex = new THREE.CanvasTexture(cCanvas);
                hTex.wrapS = THREE.RepeatWrapping;
                hTex.wrapT = THREE.ClampToEdgeWrapping;
                hTex.needsUpdate = true;
                window._novaCraterHeightCache[kind] = hTex;
              }
              reliefTex = window._novaCraterHeightCache[kind];
              dispScale = (kind === 'ceres') ? baseR * 0.075
                        : (kind === 'moon' || kind === 'mercury') ? baseR * 0.055
                        : baseR * 0.042;
            }

            obj.material = new THREE.MeshStandardMaterial({
              map: procTex,
              bumpMap: reliefTex,
              bumpScale: isGasGiant ? 0.015 : isOceanWorld ? 0.045 : isCrateredRocky ? 0.24 : isOumuamua ? 0.14 : 0.135,
              displacementMap: isCrateredRocky ? reliefTex : null,
              displacementScale: dispScale,
              displacementBias: -dispScale * 0.5,
              roughness: isOceanWorld ? 0.34 : isGasGiant ? 0.72 : isCrateredRocky ? 0.96 : isOumuamua ? 0.94 : 0.92,
              metalness: isOceanWorld ? 0.16 : isCrateredRocky ? 0.02 : isOumuamua ? 0.06 : 0.03,
              emissiveMap: procTex,
              emissive: new THREE.Color(0xffffff),
              emissiveIntensity: isOumuamua ? 0.012 : 0.018
            });

            // === NOVA UPGRADE: REAL 2K SATELLITE ALBEDO & TANGENT-SPACE NORMAL MAPS ===
            const REAL_ALBEDO_KINDS = new Set([
              'mercury', 'venus', 'earth', 'moon', 'mars',
              'ceres', 'jupiter', 'saturn', 'uranus', 'neptune'
            ]);
            const REAL_NORMAL_KINDS = new Set([
              'mercury', 'moon', 'mars', 'ceres', 'earth', 'jupiter', 'saturn'
            ]);
            if (REAL_ALBEDO_KINDS.has(kind)) {
              window._novaTexLoader = window._novaTexLoader || new THREE.TextureLoader();
              const loader = window._novaTexLoader;
              const targetMat = obj.material;

              loader.load(`textures/${kind}_albedo.jpg`, (tex) => {
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.anisotropy = 8;
                targetMat.map = tex;
                if (kind === 'earth') {
                  targetMat.emissiveMap = null;
                  targetMat.emissive = new THREE.Color(0x060c18);
                  targetMat.emissiveIntensity = 0.08;
                } else if (kind === 'moon' || kind === 'mercury' || kind === 'ceres') {
                  targetMat.emissiveMap = null;
                  targetMat.emissive = new THREE.Color(0x000000);
                  targetMat.emissiveIntensity = 0.0;
                  targetMat.roughness = 0.99;
                  targetMat.metalness = 0.0;
                } else {
                  targetMat.emissiveMap = tex;
                }
                targetMat.needsUpdate = true;
              });

              if (REAL_NORMAL_KINDS.has(kind)) {
                loader.load(`textures/${kind}_normal.jpg`, (ntex) => {
                  ntex.anisotropy = 8;
                  const nStr = (kind === 'moon') ? 0.62
                             : (kind === 'ceres') ? 0.52
                             : (kind === 'mercury') ? 0.55
                             : (kind === 'mars') ? 0.26
                             : (kind === 'earth') ? 0.42 : 0.12;
                  targetMat.normalMap = ntex;
                  targetMat.normalScale = new THREE.Vector2(nStr, nStr);
                  targetMat.bumpMap = null;
                  if (kind === 'moon' || kind === 'ceres' || kind === 'mercury' || kind === 'mars') {
                    targetMat.displacementMap = null;
                    targetMat.displacementScale = 0.0;
                  }
                  targetMat.needsUpdate = true;
                });
              }

              if (kind === 'earth') {
                loader.load('textures/earth_roughness.jpg', (rtex) => {
                  // Lift ocean roughness floor (~0.44) so sunlight creates a broad NASA glint instead of a plastic pinpoint
                  const img = rtex.image;
                  const c = document.createElement('canvas');
                  c.width = img.width || 512;
                  c.height = img.height || 256;
                  const cctx = c.getContext('2d');
                  cctx.drawImage(img, 0, 0, c.width, c.height);
                  const idata = cctx.getImageData(0, 0, c.width, c.height);
                  const d = idata.data;
                  for (let i = 0; i < d.length; i += 4) {
                    const v = d[i] / 255;
                    const remapped = Math.round((0.26 + v * 0.68) * 255);
                    d[i] = d[i + 1] = d[i + 2] = remapped;
                  }
                  cctx.putImageData(idata, 0, 0);
                  const softRoughTex = new THREE.CanvasTexture(c);
                  softRoughTex.anisotropy = 8;
                  targetMat.roughnessMap = softRoughTex;
                  targetMat.roughness = 1.0;
                  targetMat.metalness = 0.02;
                  targetMat.needsUpdate = true;
                });
              }
            }

            // === NOVA UPGRADE: REAL 2K EARTH CLOUDS + BLACK MARBLE NIGHT LIGHTS ===
            if (isOceanWorld && !obj.getObjectByName("earth-clouds-nightlights")) {
              const eRadius = (obj.geometry && obj.geometry.parameters && obj.geometry.parameters.radius)
                ? obj.geometry.parameters.radius
                : ((meta && meta.size) ? meta.size : 0.45);
              const cloudGeo = new THREE.SphereGeometry(eRadius * 1.011, 72, 56);
              window._novaTexLoader = window._novaTexLoader || new THREE.TextureLoader();
              const eCloudsTex = window._novaTexLoader.load('textures/earth_clouds.jpg');
              const eNightTex  = window._novaTexLoader.load('textures/earth_night.jpg');
              eCloudsTex.wrapS = THREE.RepeatWrapping;
              eCloudsTex.anisotropy = 8;
              eNightTex.colorSpace = THREE.SRGBColorSpace;
              eNightTex.anisotropy = 8;

              const cloudMat = new THREE.ShaderMaterial({
                uniforms: {
                  uTime: window.sunShaderUniforms ? window.sunShaderUniforms.uTime : { value: 0.0 },
                  uCloudsMap: { value: eCloudsTex },
                  uNightMap:  { value: eNightTex },
                  uLightDir:  { value: new THREE.Vector3(0, 0, 0) }
                },
                vertexShader: `
                  #include <common>
                  #include <logdepthbuf_pars_vertex>
                  varying vec2 vUv;
                  varying vec3 vWorldNormal;
                  varying vec3 vWorldPos;
                  void main() {
                    vUv = uv;
                    vec4 wp = modelMatrix * vec4(position, 1.0);
                    vWorldPos = wp.xyz;
                    vWorldNormal = normalize(mat3(modelMatrix) * normal);
                    gl_Position = projectionMatrix * viewMatrix * wp;
                    #include <logdepthbuf_vertex>
                  }
                `,
                fragmentShader: `
                  #include <common>
                  #include <logdepthbuf_pars_fragment>
                  uniform float uTime;
                  uniform sampler2D uCloudsMap;
                  uniform sampler2D uNightMap;
                  uniform vec3 uLightDir;
                  varying vec2 vUv;
                  varying vec3 vWorldNormal;
                  varying vec3 vWorldPos;

                  void main() {
                    vec3 N = normalize(vWorldNormal);
                    vec3 V = normalize(cameraPosition - vWorldPos);
                    vec3 L = (length(uLightDir) > 0.001) ? normalize(uLightDir) : normalize(-vWorldPos);
                    float ndotl = dot(N, L);
                    float ndotv = clamp(dot(N, V), 0.0, 1.0);

                    // Compute sun-aligned tangent offset so cloud shadows always cast physically away from the Sun
                    vec3 upAxis  = abs(N.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
                    vec3 tangent = normalize(cross(upAxis, N));
                    vec3 bitan   = cross(N, tangent);
                    vec2 sunUvDir = vec2(dot(L, tangent), dot(L, bitan));
                    float sunDirLen = length(sunUvDir);
                    vec2 shadowStep = (sunDirLen > 0.001) ? (sunUvDir / sunDirLen) * vec2(0.0034, 0.0022) : vec2(0.0024, 0.0014);

                    // Slowly drifting 2K cloud cover + sun-directional altitude shadow & sunlit top relief
                    vec2 cloudUv = vec2(fract(vUv.x + uTime * 0.0018), vUv.y);
                    float clouds = texture2D(uCloudsMap, cloudUv).r;
                    vec2 sunwardUv = vec2(fract(cloudUv.x + shadowStep.x), clamp(cloudUv.y + shadowStep.y, 0.0, 1.0));
                    float cloudsSunward = texture2D(uCloudsMap, sunwardUv).r;

                    float cloudRelief = clamp((clouds - cloudsSunward) * 2.1, -0.22, 0.34);
                    float cloudShadow = clamp(cloudsSunward - clouds * 0.55, 0.0, 1.0);

                    float dayMask = smoothstep(-0.08, 0.24, ndotl);

                    // Rich Rayleigh/Mie sunset band strictly along the day/night terminator
                    float twilight = smoothstep(-0.18, -0.01, ndotl) * (1.0 - smoothstep(-0.01, 0.20, ndotl));
                    vec3 sunsetCol = mix(vec3(0.88, 0.24, 0.06), vec3(1.00, 0.56, 0.18), smoothstep(-0.14, 0.12, ndotl));

                    // NASA Blue Marble Rayleigh atmospheric limb scatter
                    float fresnel = pow(1.0 - ndotv, 3.1);
                    vec3 rayleighCol = mix(vec3(0.20, 0.52, 0.98), vec3(0.54, 0.80, 1.00), fresnel)
                                     * fresnel * (0.10 + 0.90 * dayMask) * 0.95;

                    // Real NASA Black Marble city lights on the night hemisphere (crisp golden sodium-vapor glow)
                    float nightMask = smoothstep(0.06, -0.20, ndotl);
                    vec3 nightRaw = texture2D(uNightMap, vUv).rgb;
                    vec3 nightBoost = pow(clamp(nightRaw * 1.45, 0.0, 1.0), vec3(1.15));
                    float cloudAtten = 1.0 - smoothstep(0.18, 0.85, clouds) * 0.68;
                    vec3 cityCol = nightBoost * vec3(1.25, 0.88, 0.44) * nightMask * 2.15 * cloudAtten;

                    // Crisp NASA cloud formations + warm sunset-lit cloud edges at the terminator
                    float shapedClouds = smoothstep(0.10, 0.80, clouds);
                    vec3 cloudDay = vec3(0.97, 0.985, 1.0) * (0.025 + 0.975 * dayMask) * (1.0 + cloudRelief * dayMask);
                    vec3 cloudCol = cloudDay + sunsetCol * twilight * 0.95;
                    float cloudAlpha = clamp(shapedClouds * (0.04 + 0.92 * dayMask + twilight * 0.45), 0.0, 0.95);

                    // Ground shadow cast beneath cloud decks on the sunlit side
                    float shadowAlpha = cloudShadow * smoothstep(0.02, 0.30, ndotl) * (1.0 - cloudAlpha) * 0.52;

                    // Combine layers in premultiplied space, then un-premultiply so city lights & twilight NEVER get squared away
                    float cityLum = max(cityCol.r, max(cityCol.g, cityCol.b));
                    float rayLum  = max(rayleighCol.r, max(rayleighCol.g, rayleighCol.b));
                    float twiGlow = twilight * (0.20 + 0.45 * fresnel);

                    vec3 premulRgb = cloudCol * cloudAlpha
                                   + vec3(0.005, 0.01, 0.025) * shadowAlpha
                                   + rayleighCol * 0.90
                                   + sunsetCol * twiGlow * 0.55
                                   + cityCol;

                    float alpha = clamp(cloudAlpha + shadowAlpha + rayLum * 0.78 + twiGlow * 0.35 + clamp(cityLum * 0.95, 0.0, 0.96), 0.0, 0.98);
                    vec3 finalRgb = (alpha > 0.001) ? (premulRgb / alpha) : vec3(0.0);

                    #include <logdepthbuf_fragment>
                    gl_FragColor = vec4(finalRgb, alpha);
                  }
                `,
                transparent: true,
                depthWrite: false
              });
              const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
              cloudMesh.name = "earth-clouds-nightlights";
              cloudMesh.renderOrder = 2;
              cloudMesh.raycast = () => {};
              obj.add(cloudMesh);
            }
          }
          obj.material.needsUpdate = true;
          obj.userData._nasaTextured = true;
          texturedCount++;
        }

        if (qIdx < meshQueue.length) {
          if (isBooting) {
            requestAnimationFrame(processTextureBatch);
          } else {
            setTimeout(processTextureBatch, 0);
          }
        } else {
          window._isApplyingTextures = false;
          window._texturesInitialized = true;
          console.log(`[NOVA] Applied 3D fBm & PBR materials to ${texturedCount} celestial bodies.`);
          requestAnimationFrame(() => {
            buildVolumetricCelestialStructures(engine.celestialObjects);
            if (document.documentElement.classList.contains("is-preloading")) {
              if (typeof window._flushNova3DBuilders === "function") window._flushNova3DBuilders();
              if (typeof window._flushNovaCatalogNodes === "function") window._flushNovaCatalogNodes();
              try {
                engine.renderer.compile(engine.scene, engine.camera);
                engine.renderer.render(engine.scene, engine.camera);
              } catch (_) {}
              requestAnimationFrame(() => {
                if (window._finishNovaPreloader) window._finishNovaPreloader();
              });
            }
          });
        }
      }

      processTextureBatch();
    }

  engine.createRoundParticleTexture = createRoundParticleTexture;
  engine.buildUniformCelestialSkybox = buildUniformCelestialSkybox;
  engine.createProceduralTexture = createProceduralTexture;
  engine.makeFractalNodeSprite = makeFractalNodeSprite;
  engine.buildAsteroidBelt = buildAsteroidBelt;
  engine.getOumuamuaPosition = getOumuamuaPosition;
  engine.renderCatalogNodes = renderCatalogNodes;
  engine.ensurePhotorealisticLighting = ensurePhotorealisticLighting;
  engine.applyCosmicDepthProportions = applyCosmicDepthProportions;
  engine.applyCharacteristicTexturesToScene = applyCharacteristicTexturesToScene;

  return {
    createRoundParticleTexture,
    buildUniformCelestialSkybox,
    createProceduralTexture,
    makeFractalNodeSprite,
    buildAsteroidBelt,
    getOumuamuaPosition,
    renderCatalogNodes,
    ensurePhotorealisticLighting,
    applyCosmicDepthProportions,
    applyCharacteristicTexturesToScene,
  };
}
