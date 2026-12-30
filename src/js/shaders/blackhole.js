import * as THREE from 'three';

/**
 * Real-time 3D Schwarzschild null-geodesic ray-marched Black Hole shader.
 * Internal units are Schwarzschild radii (r_s = 1.0, photon sphere = 1.5, apparent shadow = 2.6).
 * Passing `horizonR: R` automatically scales r_s = R / 2.6 so the apparent pitch-black shadow
 * matches exact radius R while the multi-band accretion disk sweeps cleanly out to ~4.8 * R
 * with zero circular bounding-sphere clipping and full 360° upper/lower Einstein arches.
 */
export function createRelativisticBlackHoleMaterial(opts = {}) {
  const shadowR   = opts.horizonR || 1.0;
  const rs        = shadowR / 2.6;                     // Physical Schwarzschild radius
  const outerMult = opts.outerMult || 5.4;             // Bounding sphere in apparent-shadow radii
  const outerR    = shadowR * outerMult;
  const sharedTime = (window.sunShaderUniforms && window.sunShaderUniforms.uTime)
    ? window.sunShaderUniforms.uTime
    : { value: 0.0 };

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime:       sharedTime,
      uRs:         { value: rs },
      uOuterR:     { value: outerR },
      uDiskInner:  { value: opts.diskInner !== undefined ? opts.diskInner : 2.95 }, // ~ISCO (3 r_s)
      uDiskOuter:  { value: opts.diskOuter !== undefined ? opts.diskOuter : 12.6 }, // ~4.85x shadow radius
      uColHot:     { value: new THREE.Color(opts.colHot  !== undefined ? opts.colHot  : 0xfff6e5) },
      uColMid:     { value: new THREE.Color(opts.colMid  !== undefined ? opts.colMid  : 0xf97316) },
      uColCool:    { value: new THREE.Color(opts.colCool !== undefined ? opts.colCool : 0x6b140c) },
      uDopplerStr: { value: opts.dopplerStr !== undefined ? opts.dopplerStr : 0.65 },
      uBrightness: { value: opts.brightness !== undefined ? opts.brightness : 1.35 },
      uSpinSpeed:  { value: opts.spinSpeed  !== undefined ? opts.spinSpeed  : 0.45 },
      uPhotonTint: { value: new THREE.Color(opts.photonTint !== undefined ? opts.photonTint : 0xffe4b5) }
    },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vLocalPos;
      varying vec3 vCamLocal;

      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);

        vec3 dCam = cameraPosition - modelMatrix[3].xyz;
        vec3 c0 = modelMatrix[0].xyz;
        vec3 c1 = modelMatrix[1].xyz;
        vec3 c2 = modelMatrix[2].xyz;
        vCamLocal = vec3(
          dot(dCam, c0) / max(dot(c0, c0), 1e-6),
          dot(dCam, c1) / max(dot(c1, c1), 1e-6),
          dot(dCam, c2) / max(dot(c2, c2), 1e-6)
        );

        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>

      uniform float uTime;
      uniform float uRs;
      uniform float uOuterR;
      uniform float uDiskInner;
      uniform float uDiskOuter;
      uniform vec3  uColHot;
      uniform vec3  uColMid;
      uniform vec3  uColCool;
      uniform float uDopplerStr;
      uniform float uBrightness;
      uniform float uSpinSpeed;
      uniform vec3  uPhotonTint;

      varying vec3 vLocalPos;
      varying vec3 vCamLocal;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm2(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * noise2D(p);
          p = rot * p * 2.06 + vec2(7.3, -4.1);
          a *= 0.5;
        }
        return v;
      }

      vec4 sampleAccretionDisk(vec3 hitPos, vec3 rayDir) {
        float r = length(hitPos.xz);
        float u = (r - uDiskInner) / max(uDiskOuter - uDiskInner, 0.001);
        if (u <= 0.0 || u >= 1.0) return vec4(0.0);

        // Differential Keplerian shear: inner orbits whip faster than outer dust torus
        float omega = uSpinSpeed * 5.2 / pow(max(r * 0.35, 0.65), 1.45);
        float theta = atan(hitPos.z, hitPos.x);
        float spiralAngle = theta + omega * uTime + 7.5 * pow(1.0 - u, 1.3);

        vec2 spiralCoord = vec2(cos(spiralAngle), sin(spiralAngle)) * (2.4 + u * 4.2);
        float n1 = fbm2(spiralCoord + vec2(u * 5.5, -uTime * 0.07));
        float n2 = fbm2(spiralCoord * 2.2 - vec2(u * 10.0, uTime * 0.12));

        // Swirling plasma lanes & magnetorotational grooves
        float rings = 0.5 + 0.5 * sin(u * 42.0 + n1 * 4.6);
        float fine  = 0.5 + 0.5 * sin(u * 96.0 - n2 * 3.8);
        float filament = mix(0.24, 1.0, pow(clamp(n1 * 0.52 + rings * 0.30 + fine * 0.18, 0.0, 1.0), 0.90));

        // Soft ISCO onset & smooth feathered outer falloff (hits 0 well before bounding sphere)
        float innerRamp = smoothstep(0.0, 0.09, u);
        float outerFade = pow(1.0 - u, 2.25);
        float density   = innerRamp * outerFade * filament;

        // Relativistic Doppler beaming
        vec3 tangDir = normalize(vec3(-hitPos.z, 0.0, hitPos.x));
        float betaDot = dot(tangDir, -rayDir);
        float doppler = clamp(1.0 + uDopplerStr * betaDot, 0.25, 1.92);
        float dopplerPow = pow(doppler, 1.6);

        // Multi-temperature blackbody gradient
        float temp = clamp((1.0 - u * 0.90) * (0.68 + 0.42 * doppler) * (0.82 + 0.28 * n2), 0.0, 1.25);
        vec3 col = (temp < 0.48)
          ? mix(uColCool, uColMid, temp / 0.48)
          : mix(uColMid, uColHot, clamp((temp - 0.48) / 0.65, 0.0, 1.0));

        // Relativistic blueshift on approaching hot inner edge
        col = mix(col, col * vec3(0.86, 0.95, 1.18), smoothstep(0.25, 0.95, betaDot) * (1.0 - u) * 0.36);

        float alpha = clamp(density * (0.58 + 0.48 * doppler), 0.0, 0.95);
        return vec4(col * dopplerPow * uBrightness * (0.72 + 0.55 * filament), alpha);
      }

      void main() {
        #include <logdepthbuf_fragment>

        vec3 ro = vCamLocal;
        vec3 rd = normalize(vLocalPos - vCamLocal);

        float b = dot(ro, rd);
        float c = dot(ro, ro) - uOuterR * uOuterR;
        float disc = b * b - c;
        if (disc < 0.0) discard;

        float sqrtD  = sqrt(disc);
        float tStart = max(0.0, -b - sqrtD);
        float tEnd   = -b + sqrtD;
        if (tEnd <= 0.0) discard;

        // Convert to Schwarzschild radius units (Event Horizon = 1.0, Photon Sphere = 1.5, Apparent Shadow = 2.6)
        float invRs  = 1.0 / max(uRs, 0.0001);
        float rBound = uOuterR * invRs;
        vec3 pos = (ro + rd * tStart) * invRs;
        vec3 vel = rd;

        vec3 angMom = cross(pos, vel);
        float h2 = dot(angMom, angMom);

        vec3 accumCol = vec3(0.0);
        float transmittance = 1.0;
        float hitHorizon = 0.0;
        float minR = 1e6;

        // 72 adaptive geodesic steps for crisp lensing over top & bottom of the shadow
        for (int i = 0; i < 72; i++) {
          float r2 = dot(pos, pos);
          float r  = sqrt(r2);
          minR = min(minR, r);

          if (r < 1.05) {
            hitHorizon = 1.0;
            break;
          }
          if (r > rBound * 1.04 && dot(pos, vel) > 0.0) {
            break;
          }

          float dt = clamp(0.072 * r, 0.055, 0.65);
          vec3 acc = -1.5 * h2 * pos / (r2 * r2 * r);

          vec3 prevPos = pos;
          vel = normalize(vel + acc * dt);
          pos += vel * dt;

          // Equatorial disk crossing (captures primary front disk + lensed upper/lower Einstein arches)
          if (prevPos.y * pos.y <= 0.0 && (abs(prevPos.y) + abs(pos.y)) > 1e-6) {
            float frac = abs(prevPos.y) / (abs(prevPos.y) + abs(pos.y));
            vec3 hit = mix(prevPos, pos, frac);
            vec4 diskSample = sampleAccretionDisk(hit, vel);
            if (diskSample.a > 0.001) {
              accumCol += transmittance * diskSample.rgb * diskSample.a;
              transmittance *= (1.0 - diskSample.a * 0.78);
              if (transmittance < 0.02) break;
            }
          }
        }

        // Subtle, organic lensed glow only where disk light grazes the photon sphere (no hard vector circle border)
        float grazingGlow = exp(-pow((minR - 1.58) / 0.24, 2.0)) * 0.14 * (1.0 - hitHorizon);
        accumCol += transmittance * uPhotonTint * grazingGlow * uBrightness;

        // Soft radial edge feathering well inside the bounding sphere so space blends seamlessly
        float edgeFeather = smoothstep(rBound * 0.96, rBound * 0.72, minR);
        accumCol *= mix(1.0, edgeFeather, 1.0 - hitHorizon);

        // Soft filmic tone curve
        vec3 mapped = accumCol / (vec3(1.0) + accumCol * 0.44);

        float plasmaAlpha = clamp((1.0 - transmittance + grazingGlow) * edgeFeather, 0.0, 1.0);
        float finalAlpha  = clamp(max(hitHorizon, plasmaAlpha), 0.0, 1.0);
        if (finalAlpha < 0.004) discard;

        gl_FragColor = vec4(mapped, finalAlpha);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    depthTest: true
  });
}

/**
 * Animated volumetric relativistic synchrotron jet shader (for M87* and TON 618).
 */
export function createRelativisticJetMaterial(opts = {}) {
  const sharedTime = (window.sunShaderUniforms && window.sunShaderUniforms.uTime)
    ? window.sunShaderUniforms.uTime
    : { value: 0.0 };

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime:      sharedTime,
      uCoreCol:   { value: new THREE.Color(opts.coreCol   !== undefined ? opts.coreCol   : 0xe0f2fe) },
      uSheathCol: { value: new THREE.Color(opts.sheathCol !== undefined ? opts.sheathCol : 0x3b82f6) },
      uOpacity:   { value: opts.opacity !== undefined ? opts.opacity : 0.90 }
    },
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
      uniform float uTime;
      uniform vec3 uCoreCol;
      uniform vec3 uSheathCol;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        #include <logdepthbuf_fragment>
        // vUv.y = 1 at narrow apex (black hole pole), 0 at outer wide end
        float along = 1.0 - vUv.y;
        float baseFade = smoothstep(0.0, 0.14, along);
        float tipFade  = pow(clamp(1.0 - along, 0.0, 1.0), 1.45);

        float ndotv  = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
        float radial = pow(ndotv, 1.85);

        float knot1 = 0.55 + 0.45 * sin(along * 26.0 - uTime * 2.4 + vUv.x * 6.2831);
        float knot2 = 0.60 + 0.40 * sin(along * 52.0 - uTime * 4.1);
        float knots = 0.68 + 0.52 * pow(knot1 * knot2, 1.6);

        vec3 col = mix(uSheathCol, uCoreCol, pow(radial, 1.4)) * knots;
        float alpha = baseFade * tipFade * radial * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending
  });
}
