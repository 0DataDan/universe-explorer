// NOVA Real-Time Animated Solar Photosphere & Corona Shaders (5,772 K White-Light Observatory Pass)
import * as THREE from 'three';

window.sunShaderUniforms = {
  uTime: { value: 0.0 }
};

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

        // Micro-scale photospheric plasma shimmer (keeps solar limb razor-crisp)
        float boil = vNoise(vPosition * 30.0 + vec3(uTime * 0.55, -uTime * 0.45, uTime * 0.50)) * 0.65
                   + vNoise(vPosition * 58.0 - vec3(uTime * 0.90, uTime * 0.75, -uTime * 0.65)) * 0.35;
        vec3 displaced = position + normal * ((boil - 0.5) * 0.005);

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

      // Fine Bénard solar convection: bright buoyant granules with subtle intergranular lanes
      float solarGranules(vec3 p) {
        float c1 = abs(noise3D(p) * 2.0 - 1.0);
        float c2 = abs(noise3D(p * 2.15 + vec3(7.3, -4.1, 11.8)) * 2.0 - 1.0);
        float c3 = abs(noise3D(p * 4.30 - vec3(3.7, 9.4, -6.2)) * 2.0 - 1.0);
        float lanes = pow(1.0 - c1, 3.4) * 0.52 + pow(1.0 - c2, 3.0) * 0.33 + pow(1.0 - c3, 2.5) * 0.15;
        return clamp(1.0 - lanes * 0.95, 0.0, 1.0);
      }

      void main() {
        #include <logdepthbuf_fragment>
        float t = uTime * 0.40;
        vec3 p = normalize(vPosition);

        // Slow magnetohydrodynamic domain warp
        vec3 warp = vec3(
          fbm(p * 4.2 + vec3(t * 0.30, -t * 0.24, t * 0.16)),
          fbm(p * 4.2 + vec3(-t * 0.26, t * 0.30, 8.3 - t * 0.20)),
          fbm(p * 4.2 + vec3(4.1 + t * 0.22, -t * 0.28, t * 0.24))
        );

        // Multi-scale photospheric granulation (subtle enough to read as incandescent plasma)
        float fineGranules  = solarGranules(p * 48.0 + warp * 2.2 + vec3(t * 0.75, -t * 0.62, t * 0.68));
        float medGranules   = solarGranules(p * 22.0 + warp * 1.6 - vec3(t * 0.48, t * 0.42, -t * 0.50));
        float superGranules = fbm(p * 7.5 + warp * 0.9 + vec3(0.0, t * 0.18, 0.0));

        // Rare, realistically small sunspot groups along active solar latitudes (+/- 10°–30°)
        float latBelt      = exp(-pow((abs(p.y) - 0.28) * 6.5, 2.0));
        float activeRegion = fbm(p * 12.0 + warp * 0.42 + vec3(t * 0.07, 0.0, -t * 0.05));
        float spotPore     = noise3D(p * 26.0 + warp * 0.85);
        float spotMetric   = activeRegion * (0.50 + 0.55 * latBelt) * (0.72 + 0.38 * spotPore);

        float penumbra = smoothstep(0.80, 0.88, spotMetric);
        float umbra    = smoothstep(0.87, 0.94, spotMetric);

        // Bright magnetic faculae near active regions (most visible near the limb)
        float plageNoise = 1.0 - abs(noise3D(p * 34.0 - warp * 2.2 + vec3(t * 0.8)) * 2.0 - 1.0);
        float faculae    = smoothstep(0.60, 0.79, spotMetric) * (1.0 - penumbra * 0.85) * pow(plageNoise, 2.2);

        // High-luminance white-light photosphere intensity
        float heat = fineGranules * 0.48 + medGranules * 0.34 + superGranules * 0.18;
        heat = mix(0.62, 1.02, clamp(heat, 0.0, 1.0));
        heat += faculae * 0.22;
        heat -= penumbra * 0.32;
        heat -= umbra * 0.48;
        heat = clamp(heat, 0.0, 1.20);

        // Physical Eddington limb darkening for visible-light continuum (5,772 K G2V star)
        float mu            = clamp(dot(normalize(vWorldNormal), normalize(vViewDir)), 0.0, 1.0);
        float limbDarkening = pow(mu, 0.46);
        float colorShift    = pow(mu, 0.58);
        float rimFactor     = pow(1.0 - mu, 3.8);

        // True space-observatory continuum palette (HMI white-light):
        // Blinding white-ivory core -> pale champagne granulation -> warm amber-gold limb
        vec3 colUmbra     = vec3(0.28, 0.18, 0.10);
        vec3 colPenumbra  = vec3(0.74, 0.56, 0.36);
        vec3 colLane      = vec3(0.95, 0.85, 0.68);
        vec3 colPhotosphere = vec3(1.00, 0.96, 0.88);
        vec3 colCoreWhite = vec3(1.00, 0.995, 0.975);
        vec3 colLimbWarm  = vec3(0.90, 0.66, 0.38);
        vec3 colChromoRim = vec3(1.00, 0.92, 0.78);

        vec3 surfaceCol;
        if (heat < 0.28) {
          surfaceCol = mix(colUmbra, colPenumbra, heat / 0.28);
        } else if (heat < 0.58) {
          surfaceCol = mix(colPenumbra, colLane, (heat - 0.28) / 0.30);
        } else if (heat < 0.82) {
          surfaceCol = mix(colLane, colPhotosphere, (heat - 0.58) / 0.24);
        } else {
          surfaceCol = mix(colPhotosphere, colCoreWhite, clamp((heat - 0.82) / 0.28, 0.0, 1.0));
        }

        // Gentle warm shift and realistic darkening toward the horizon
        vec3 limbColor = mix(colLimbWarm, surfaceCol, 0.22 + 0.78 * colorShift);
        limbColor *= (0.58 + 0.46 * limbDarkening);

        // Delicate bright horizon scatter + limb faculae
        float spiculeWave = 1.0 - abs(noise3D(p * 44.0 + vec3(uTime * 1.2, -uTime * 0.95, uTime * 1.05)) * 2.0 - 1.0);
        float rimGlow     = rimFactor * (0.30 + 0.50 * pow(spiculeWave, 2.0));

        vec3 finalColor = limbColor
                        + colChromoRim * rimGlow * 0.28
                        + colCoreWhite * (faculae * (0.20 + 0.65 * (1.0 - mu)) * 0.30);

        gl_FragColor = vec4(finalColor, 1.0);
      }
    `
  });
}

export function createAnimatedCoronaLayer(sunRadius) {
  const coronaGeo = new THREE.SphereGeometry(sunRadius * 1.18, 72, 72);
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
        // On a 1.18x BackSide sphere, ndotv is ~0.53 right at the Sun's limb and 0.0 at the outer edge
        float ndotv  = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
        float radial = clamp(ndotv / 0.53, 0.0, 1.0);

        // Steep exponential decay outward -> zero bubble edge
        float baseFalloff = pow(radial, 3.8);
        float tightLimb   = pow(radial, 7.8);

        // Subtle pearlescent coronal streamers & wisps (total-eclipse look)
        float stream1 = 1.0 - abs(noise3D(vPos * 10.0 + vec3(uTime * 0.45, -uTime * 0.35, uTime * 0.32)) * 2.0 - 1.0);
        float stream2 = 1.0 - abs(noise3D(vPos * 22.0 - vec3(uTime * 0.90, uTime * 0.70, -uTime * 0.60)) * 2.0 - 1.0);
        float arcMask = smoothstep(0.42, 0.88, noise3D(vPos * 5.5 + vec3(0.0, uTime * 0.22, -uTime * 0.18)));

        float wisps = pow(stream1 * 0.60 + stream2 * 0.40, 1.8) * (0.35 + 0.90 * arcMask);
        float alpha = tightLimb * 0.52 + baseFalloff * wisps * 0.68;

        // Pearlescent white-silver inner corona fading into soft warm-ivory outer glow
        vec3 outerTint = vec3(0.92, 0.86, 0.76);
        vec3 innerTint = vec3(1.00, 0.98, 0.93);
        vec3 col = mix(outerTint, innerTint, clamp(tightLimb * 1.15 + wisps * 0.25, 0.0, 1.0));

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.60));
      }
    `
  });
  const coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
  coronaMesh.name = "sun-chromosphere-spicules";
  coronaMesh.raycast = () => {};
  return coronaMesh;
}
