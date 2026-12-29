// NOVA Real-Time Animated Solar Photosphere & Corona Shaders
// Modes: 'visible' (5,772 K HDR white-light continuum) | 'euv171' (NASA SDO AIA 171 Å false color)
import * as THREE from 'three';

window.sunShaderUniforms = {
  uTime: { value: 0.0 },
  uEuvMix: { value: 0.0 }
};

window.sunSpectralMode = window.sunSpectralMode || 'visible';
if (window.sunSpectralMode === 'euv171') {
  window.sunShaderUniforms.uEuvMix.value = 1.0;
}

const _visGlowColor = new THREE.Color(1.0, 0.99, 0.96);
const _euvGlowColor = new THREE.Color(1.0, 0.60, 0.16);
let _sunModeRaf = null;

function applyGlowTint(mixVal) {
  const s = window._novaSunGlowSprite;
  if (s && s.material && s.material.color) {
    s.material.color.lerpColors(_visGlowColor, _euvGlowColor, mixVal);
  }
}

export function setSunSpectralMode(mode) {
  const next = (mode === 'euv171') ? 'euv171' : 'visible';
  const target = (next === 'euv171') ? 1.0 : 0.0;
  window.sunSpectralMode = next;

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('nova:sun-spectral-change', { detail: { mode: next } }));
  }

  if (_sunModeRaf !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(_sunModeRaf);
    _sunModeRaf = null;
  }

  const start = window.sunShaderUniforms.uEuvMix.value;
  if (Math.abs(target - start) < 0.001 || typeof requestAnimationFrame !== 'function') {
    window.sunShaderUniforms.uEuvMix.value = target;
    applyGlowTint(target);
    return next;
  }

  const startTime = performance.now();
  const durationMs = 460;
  const tick = (now) => {
    const t = Math.min(1.0, (now - startTime) / durationMs);
    const eased = 1.0 - Math.pow(1.0 - t, 3.0);
    const val = start + (target - start) * eased;
    window.sunShaderUniforms.uEuvMix.value = val;
    applyGlowTint(val);
    if (t < 1.0) {
      _sunModeRaf = requestAnimationFrame(tick);
    } else {
      _sunModeRaf = null;
    }
  };
  _sunModeRaf = requestAnimationFrame(tick);
  return next;
}

export function toggleSunSpectralMode(e) {
  if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
  return setSunSpectralMode(window.sunSpectralMode === 'euv171' ? 'visible' : 'euv171');
}

window.setSunSpectralMode = setSunSpectralMode;
window.toggleSunSpectralMode = toggleSunSpectralMode;

export function createAnimatedSunMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: window.sunShaderUniforms,
    depthWrite: true,
    depthTest: true,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vNormal;
      varying vec3 vPosition;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform float uEuvMix;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float vNoise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
              mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
              mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z
        );
      }

      void main() {
        vNormal = normalize(normal);
        vPosition = normalize(position);

        float boil = vNoise(vPosition * 30.0 + vec3(uTime * 0.50, -uTime * 0.42, uTime * 0.46)) * 0.65
                   + vNoise(vPosition * 58.0 - vec3(uTime * 0.85, uTime * 0.70, -uTime * 0.60)) * 0.35;
        float amp = mix(0.0, 0.0075, uEuvMix);
        vec3 displaced = position + normal * ((boil - 0.5) * amp);

        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);

        gl_Position = projectionMatrix * viewMatrix * worldPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vNormal;
      varying vec3 vPosition;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform float uEuvMix;

      float hash(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      float noise3D(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 5; i++) {
          v += a * noise3D(p);
          p = p * 2.06 + vec3(13.7, -9.2, 17.4);
          a *= 0.5;
        }
        return v;
      }

      float solarGranules(vec3 p) {
        float c1 = abs(noise3D(p) * 2.0 - 1.0);
        float c2 = abs(noise3D(p * 2.15 + vec3(7.3, -4.1, 11.8)) * 2.0 - 1.0);
        float c3 = abs(noise3D(p * 4.30 - vec3(3.7, 9.4, -6.2)) * 2.0 - 1.0);
        float lanes = pow(max(1.0 - c1, 0.0), 3.4) * 0.52
                    + pow(max(1.0 - c2, 0.0), 3.0) * 0.33
                    + pow(max(1.0 - c3, 0.0), 2.5) * 0.15;
        return clamp(1.0 - lanes * 0.92, 0.0, 1.0);
      }

      void main() {
        #include <logdepthbuf_fragment>
        float t = uTime * 0.36;
        vec3 p = normalize(vPosition);

        vec3 warp = vec3(
          fbm(p * 4.2 + vec3(t * 0.26, -t * 0.20, t * 0.14)),
          fbm(p * 4.2 + vec3(-t * 0.22, t * 0.26, 8.3 - t * 0.18)),
          fbm(p * 4.2 + vec3(4.1 + t * 0.18, -t * 0.24, t * 0.20))
        );

        float fineGranules  = solarGranules(p * 54.0 + warp * 2.1 + vec3(t * 0.70, -t * 0.58, t * 0.62));
        float medGranules   = solarGranules(p * 24.0 + warp * 1.5 - vec3(t * 0.44, t * 0.38, -t * 0.46));
        float superGranules = fbm(p * 8.0 + warp * 0.85 + vec3(0.0, t * 0.15, 0.0));

        // Localized solar active regions (3-5 organic magnetic clusters instead of uniform stripes)
        float latEnvelope  = exp(-pow((abs(p.y) - 0.24) * 4.8, 2.0));
        float regionCluster = smoothstep(0.50, 0.82, fbm(p * 4.2 + vec3(2.4, -1.3, 5.1) + warp * 0.45));
        float activeRegion = fbm(p * 11.0 + warp * 0.55 + vec3(t * 0.06, 0.0, -t * 0.04));
        float spotPore     = noise3D(p * 28.0 + warp * 0.80);
        float spotMetric   = activeRegion * (0.35 + 0.75 * latEnvelope * regionCluster) * (0.72 + 0.38 * spotPore);

        float penumbra = smoothstep(0.74, 0.83, spotMetric);
        float umbra    = smoothstep(0.82, 0.90, spotMetric);

        float plageNoise = 1.0 - abs(noise3D(p * 36.0 - warp * 2.1 + vec3(t * 0.7)) * 2.0 - 1.0);
        float faculae    = smoothstep(0.54, 0.74, spotMetric) * (1.0 - penumbra * 0.82) * pow(max(plageNoise, 0.0), 2.0);

        float mu = clamp(dot(normalize(vWorldNormal), normalize(vViewDir)), 0.0, 1.0);
        float rimFactor = pow(max(1.0 - mu, 0.0), 4.2);

        // === MODE A: CINEMATIC HDR 5,772 K WHITE-LIGHT CONTINUUM ===
        // High-key radiant white core with crisp Eddington limb darkening (no muddy tan/cream)
        float granContrast = fineGranules * 0.52 + medGranules * 0.32 + superGranules * 0.16;
        float heat = mix(0.74, 1.06, clamp(granContrast, 0.0, 1.0));
        heat += faculae * 0.24;
        heat -= penumbra * 0.36;
        heat -= umbra * 0.56;
        heat = clamp(heat, 0.0, 1.25);

        // Un-clipped Eddington profile: blinding white center (~1.12), legible granulation & crisp 3D limb falloff
        float limbDark = 0.58 + 0.46 * pow(max(mu, 0.0001), 0.46);
        float limbTint = pow(max(mu, 0.0001), 0.55);

        vec3 colUmbra       = vec3(0.22, 0.15, 0.10);
        vec3 colPenumbra    = vec3(0.72, 0.58, 0.42);
        vec3 colLane        = vec3(0.90, 0.85, 0.76);
        vec3 colPhotosphere = vec3(1.00, 0.98, 0.94);
        vec3 colCoreWhite   = vec3(1.08, 1.07, 1.04);
        vec3 colLimbWarm    = vec3(0.96, 0.82, 0.62);
        vec3 colChromoRim   = vec3(1.10, 1.05, 0.96);

        vec3 surfaceCol;
        if (heat < 0.30) {
          surfaceCol = mix(colUmbra, colPenumbra, heat / 0.30);
        } else if (heat < 0.62) {
          surfaceCol = mix(colPenumbra, colLane, (heat - 0.30) / 0.32);
        } else if (heat < 0.86) {
          surfaceCol = mix(colLane, colPhotosphere, (heat - 0.62) / 0.24);
        } else {
          surfaceCol = mix(colPhotosphere, colCoreWhite, clamp((heat - 0.86) / 0.28, 0.0, 1.0));
        }

        // Keep inner 70% blazing luminous white; warm subtly only at the grazing limb
        vec3 finalVisible = mix(colLimbWarm, surfaceCol, 0.38 + 0.62 * limbTint) * limbDark;

        // Keep photosphere edge free of artificial rim hoop; only subtle near-limb faculae brighten
        finalVisible += vec3(1.06, 1.03, 0.98) * (faculae * (0.18 + 0.72 * (1.0 - mu)) * 0.22);

        vec3 finalColor = finalVisible;

        // === MODE B: REFINED NASA SDO AIA 171 Å (SILKY MAGNETIC FIBRILS + LOCALIZED ACTIVE REGIONS) ===
        if (uEuvMix > 0.001) {
          // Fine anisotropic magnetic field striations (swirled along longitude/latitude)
          vec3 magCoord = vec3(p.x * 1.35, p.y * 2.20, p.z * 1.35) + warp * 0.42;
          float fib1 = 1.0 - abs(noise3D(magCoord * 24.0 + vec3(t * 0.45, -t * 0.36, t * 0.32)) * 2.0 - 1.0);
          float fib2 = 1.0 - abs(noise3D(magCoord * 52.0 - vec3(t * 0.68, t * 0.54, -t * 0.48)) * 2.0 - 1.0);
          float fib3 = 1.0 - abs(noise3D(p * 88.0 + warp * 2.8 + vec3(t * 0.90)) * 2.0 - 1.0);
          float fineFilaments = pow(max(fib1 * 0.45 + fib2 * 0.35 + fib3 * 0.20, 0.0), 1.55);

          // Subtle polar coronal holes (deep warm bronze, never flat black lava crust)
          float polarHole = smoothstep(0.68, 0.97, abs(p.y)) * (0.45 + 0.55 * fbm(p * 7.5 - warp * 0.7));
          float holeDim   = 1.0 - polarHole * 0.52;

          // Distinct glowing active-region moss & coronal loop footprints (clumped organically)
          float activeCore = smoothstep(0.42, 0.84, regionCluster * latEnvelope * (0.55 + 0.65 * activeRegion));
          float loopBright = activeCore * (0.65 + 0.65 * pow(max(fib1, 0.0), 1.8));

          // Smooth glowing quiet-Sun Fe IX network + bright localized active knots
          float euvEnergy = (0.34 + fineFilaments * 0.40 + superGranules * 0.16 + loopBright * 0.92 + faculae * 0.30) * holeDim;

          // Physical optically-thin EUV limb brightening (bright golden transition ring at the horizon)
          float euvLimb = 0.84 + 0.82 * pow(max(1.0 - mu, 0.0), 1.9);
          euvEnergy = clamp(euvEnergy * euvLimb, 0.0, 1.55);

          // Authentic SDO AIA 171 Å gold-amber-white palette (translucent glowing plasma)
          vec3 euvHole   = vec3(0.16, 0.055, 0.010);
          vec3 euvQuiet  = vec3(0.56, 0.24, 0.032);
          vec3 euvGold   = vec3(0.98, 0.62, 0.12);
          vec3 euvBright = vec3(1.22, 1.04, 0.64);
          vec3 euvCore   = vec3(1.38, 1.32, 1.12);

          vec3 finalEuv;
          if (euvEnergy < 0.34) {
            finalEuv = mix(euvHole, euvQuiet, euvEnergy / 0.34);
          } else if (euvEnergy < 0.72) {
            finalEuv = mix(euvQuiet, euvGold, (euvEnergy - 0.34) / 0.38);
          } else if (euvEnergy < 1.12) {
            finalEuv = mix(euvGold, euvBright, (euvEnergy - 0.72) / 0.40);
          } else {
            finalEuv = mix(euvBright, euvCore, clamp((euvEnergy - 1.12) / 0.40, 0.0, 1.0));
          }

          // Delicate bright limb transition edge
          finalEuv += vec3(1.10, 0.82, 0.30) * pow(max(1.0 - mu, 0.0), 3.1) * (0.45 + 0.55 * fineFilaments) * 0.55;

          finalColor = mix(finalVisible, finalEuv, uEuvMix);
        }

        gl_FragColor = vec4(finalColor, 1.0);
      }
    `
  });
}

export function createAnimatedCoronaLayer(sunRadius) {
  // 1.36x sphere: blazing white inner glare + K-corona in Visible; rich golden coronal loops in EUV 171 Å
  const coronaGeo = new THREE.SphereGeometry(sunRadius * 1.36, 72, 72);
  const coronaMat = new THREE.ShaderMaterial({
    uniforms: window.sunShaderUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform float uEuvMix;

      float hash(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      float noise3D(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z
        );
      }

      void main() {
        #include <logdepthbuf_fragment>
        // On a 1.36x BackSide sphere: ndotv = ~0.6778 at Sun limb and 0.0 at outer boundary
        float ndotv  = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
        float radial = clamp(ndotv / 0.6778, 0.0, 1.0);

        // === VISIBLE MODE: SEAMLESS EXPONENTIAL K-CORONA (NO RING-LIGHT HOOP) ===
        // Convert BackSide ndotv to true linear projected distance d in [0..1] from Sun limb (1.0R) to shell edge (1.36R)
        float projR    = 1.36 * sqrt(max(0.0, 1.0 - ndotv * ndotv));
        float d        = clamp((projR - 1.0) / 0.36, 0.0, 1.0);
        float edgeFade = pow(1.0 - d, 1.8);
        float kTight   = exp(-d * 10.5);
        float kBroad   = exp(-d * 3.8);

        float stream1 = 1.0 - abs(noise3D(vPos * 9.5 + vec3(uTime * 0.35, -uTime * 0.28, uTime * 0.24)) * 2.0 - 1.0);
        float stream2 = 1.0 - abs(noise3D(vPos * 20.0 - vec3(uTime * 0.70, uTime * 0.55, -uTime * 0.45)) * 2.0 - 1.0);
        float arcMask = smoothstep(0.38, 0.86, noise3D(vPos * 5.0 + vec3(0.0, uTime * 0.16, -uTime * 0.14)));

        float wisps    = pow(max(stream1 * 0.62 + stream2 * 0.38, 0.0), 1.7) * (0.40 + 0.80 * arcMask);
        float visAlpha = (kTight * 0.24 + kBroad * (0.10 + wisps * 0.12)) * edgeFade;

        vec3 visOuter = vec3(0.92, 0.91, 0.90);
        vec3 visInner = vec3(1.00, 0.96, 0.88);
        vec3 visCol   = mix(visOuter, visInner, kTight);

        vec3 col    = visCol;
        float alpha = clamp(visAlpha, 0.0, 0.52);

        // === SDO AIA 171 Å: SILKY GOLDEN CORONAL LOOPS & STREAMERS ===
        if (uEuvMix > 0.001) {
          float radialDist = 1.0 - radial;
          float latBand    = exp(-pow((abs(vPos.y) - 0.24) * 3.8, 2.0));
          float polarDim   = 0.34 + 0.66 * (1.0 - smoothstep(0.64, 0.96, abs(vPos.y)));
          float loopArch   = sin((radialDist * 3.14159) + noise3D(vPos * 7.0 + vec3(0.0, uTime * 0.12, 0.0)) * 2.2);
          float fineLoop   = 1.0 - abs(noise3D(vPos * 18.0 + vec3(uTime * 0.30, -uTime * 0.24, radialDist * 3.4)) * 2.0 - 1.0);
          float streamers  = 1.0 - abs(noise3D(vPos * 9.5 + vec3(-uTime * 0.18, uTime * 0.16, radialDist * 1.9)) * 2.0 - 1.0);

          float loopMask  = pow(max(fineLoop * 0.58 + streamers * 0.42, 0.0), 1.55)
                          * (0.48 + 0.78 * latBand)
                          * (0.58 + 0.42 * max(loopArch, 0.0));

          float euvBase   = pow(max(radial, 0.0), 2.1);
          float euvTight  = pow(max(radial, 0.0), 6.0);
          float euvAlpha  = (euvTight * 0.82 + euvBase * loopMask * 0.92) * polarDim;

          vec3 euvOuter = vec3(0.92, 0.38, 0.05);
          vec3 euvInner = vec3(1.18, 0.94, 0.42);
          vec3 euvCol   = mix(euvOuter, euvInner, clamp(euvTight * 1.15 + loopMask * 0.45, 0.0, 1.0));

          col   = mix(visCol, euvCol, uEuvMix);
          alpha = mix(clamp(visAlpha, 0.0, 0.52), clamp(euvAlpha, 0.0, 0.90), uEuvMix);
        }

        gl_FragColor = vec4(col, alpha);
      }
    `
  });
  const coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
  coronaMesh.name = "sun-chromosphere-spicules";
  coronaMesh.raycast = () => {};
  return coronaMesh;
}
