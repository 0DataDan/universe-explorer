import * as THREE from 'three';

// Visual-only major moons with structured metadata so any moon can be promoted
// to a full clickable catalog destination later without rewriting this system.
export const COMPANION_MOON_DEFS = [
  // Mars (2)
  { id: 'phobos',    name: 'PHOBOS',    parentId: 'mars',    major: false, size: 0.036, orbitMult: 2.40, speed:  0.0042, incl:  0.02, lumpy: true,  colA: 0x8f8377, colB: 0x5c534b, seed: 1.1 },
  { id: 'deimos',    name: 'DEIMOS',    parentId: 'mars',    major: false, size: 0.026, orbitMult: 4.80, speed:  0.0020, incl:  0.03, lumpy: true,  colA: 0x9c9082, colB: 0x6b6157, seed: 2.3 },

  // Jupiter — 4 Galilean moons
  { id: 'io',        name: 'IO',        parentId: 'jupiter', major: true,  size: 0.068, orbitMult: 2.80, speed:  0.0036, incl:  0.01, colA: 0xf4d35e, colB: 0xb85d19, seed: 3.7 },
  { id: 'europa',    name: 'EUROPA',    parentId: 'jupiter', major: true,  size: 0.060, orbitMult: 3.90, speed:  0.0025, incl:  0.01, colA: 0xebe6dc, colB: 0x9e7d64, seed: 5.2 },
  { id: 'ganymede',  name: 'GANYMEDE',  parentId: 'jupiter', major: true,  size: 0.092, orbitMult: 5.40, speed:  0.0017, incl:  0.01, colA: 0xb5aa9c, colB: 0x6d655c, seed: 7.4 },
  { id: 'callisto',  name: 'CALLISTO',  parentId: 'jupiter', major: true,  size: 0.084, orbitMult: 7.60, speed:  0.0011, incl:  0.01, colA: 0x7a7169, colB: 0x423c38, seed: 9.1 },

  // Saturn — 7 major round moons (all spaced cleanly outside outer ring edge 2.42x)
  { id: 'mimas',     name: 'MIMAS',     parentId: 'saturn',  major: false, size: 0.032, orbitMult: 3.05, speed:  0.0038, incl:  0.02, colA: 0xd4d4d8, colB: 0x8e9299, seed: 11.3 },
  { id: 'enceladus', name: 'ENCELADUS', parentId: 'saturn',  major: true,  size: 0.038, orbitMult: 3.75, speed:  0.0031, incl:  0.01, colA: 0xf8fafc, colB: 0xcbd5e1, seed: 13.7 },
  { id: 'tethys',    name: 'TETHYS',    parentId: 'saturn',  major: false, size: 0.044, orbitMult: 4.55, speed:  0.0025, incl:  0.02, colA: 0xe2e4e8, colB: 0x9ca3af, seed: 15.2 },
  { id: 'dione',     name: 'DIONE',     parentId: 'saturn',  major: false, size: 0.046, orbitMult: 5.50, speed:  0.0020, incl:  0.01, colA: 0xd6d8dc, colB: 0x848994, seed: 17.6 },
  { id: 'rhea',      name: 'RHEA',      parentId: 'saturn',  major: false, size: 0.054, orbitMult: 6.80, speed:  0.0016, incl:  0.01, colA: 0xcfd1d4, colB: 0x7c8087, seed: 19.4 },
  { id: 'titan',     name: 'TITAN',     parentId: 'saturn',  major: true,  size: 0.088, orbitMult: 10.80, speed:  0.0011, incl:  0.01, colA: 0xe6a84c, colB: 0xb36a24, rim: 0xfbbf24, seed: 21.8 },
  { id: 'iapetus',   name: 'IAPETUS',   parentId: 'saturn',  major: false, size: 0.050, orbitMult: 15.50, speed:  0.0007, incl:  0.26, colA: 0xe5e0d5, colB: 0x3b312a, twoTone: true, seed: 23.5 },

  // Uranus — 5 major moons (orbiting sideways in Uranus's 97.77 deg ring plane, outside 2.15x)
  { id: 'miranda',   name: 'MIRANDA',   parentId: 'uranus',  major: false, size: 0.028, orbitMult: 3.60, speed:  0.0035, incl:  0.07, colA: 0xc2c6cc, colB: 0x7a7f87, seed: 25.1 },
  { id: 'ariel',     name: 'ARIEL',     parentId: 'uranus',  major: false, size: 0.040, orbitMult: 4.80, speed:  0.0027, incl:  0.01, colA: 0xd5d8de, colB: 0x8f949e, seed: 27.4 },
  { id: 'umbriel',   name: 'UMBRIEL',   parentId: 'uranus',  major: false, size: 0.038, orbitMult: 6.10, speed:  0.0021, incl:  0.01, colA: 0x73767d, colB: 0x43464d, seed: 29.2 },
  { id: 'titania',   name: 'TITANIA',   parentId: 'uranus',  major: true,  size: 0.048, orbitMult: 8.20, speed:  0.0015, incl:  0.01, colA: 0xc7bfb6, colB: 0x7d766f, seed: 31.6 },
  { id: 'oberon',    name: 'OBERON',    parentId: 'uranus',  major: false, size: 0.046, orbitMult: 10.20, speed:  0.0011, incl:  0.01, colA: 0xa69c95, colB: 0x5e5753, seed: 33.9 },

  // Neptune — Triton (retrograde & tilted)
  { id: 'triton',    name: 'TRITON',    parentId: 'neptune', major: true,  size: 0.068, orbitMult: 6.20, speed: -0.0019, incl:  0.40, colA: 0xe6d7d2, colB: 0xa18f8c, seed: 37.2 }
];

function createMoonMaterial(def) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColA: { value: new THREE.Color(def.colA) },
      uColB: { value: new THREE.Color(def.colB) },
      uRimCol: { value: new THREE.Color(def.rim || 0x000000) },
      uRimStr: { value: def.rim ? 0.55 : 0.0 },
      uTwoTone: { value: def.twoTone ? 1.0 : 0.0 },
      uSeed: { value: def.seed || 1.0 }
    },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vLocalPos = normalize(position);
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
      uniform vec3 uColA;
      uniform vec3 uColB;
      uniform vec3 uRimCol;
      uniform float uRimStr;
      uniform float uTwoTone;
      uniform float uSeed;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
              mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      void main() {
        #include <logdepthbuf_fragment>
        vec3 p = vLocalPos * 3.4 + vec3(uSeed);
        float n = noise3(p) * 0.65 + noise3(p * 2.3) * 0.35;
        float blend = smoothstep(0.28, 0.76, n);
        if (uTwoTone > 0.5) {
          blend = mix(blend, smoothstep(-0.25, 0.35, vLocalPos.x), 0.72);
        }
        vec3 albedo = mix(uColB, uColA, blend);

        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(-vWorldPos); // Sun at origin
        float ndotl = dot(N, L);
        float diffuse = smoothstep(-0.12, 0.85, ndotl);
        vec3 lit = albedo * (0.08 + 0.96 * diffuse);

        if (uRimStr > 0.01) {
          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);
          lit += uRimCol * fresnel * uRimStr * (0.25 + 0.75 * max(ndotl, 0.0));
        }

        gl_FragColor = vec4(lit, 1.0);
      }
    `
  });
}

function createLumpyMoonGeometry(radius, seed) {
  const geo = new THREE.SphereGeometry(radius, 18, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1.0;
    const nx = x / len, ny = y / len, nz = z / len;
    const bump = 0.82
      + 0.16 * Math.sin(nx * 4.2 + seed) * Math.cos(ny * 3.7 - seed)
      + 0.10 * Math.sin(nz * 5.5 + nx * 2.1);
    pos.setXYZ(i, x * bump * 1.24, y * bump * 0.84, z * bump * 0.96);
  }
  geo.computeVertexNormals();
  return geo;
}

const _tmpWorldPos = new THREE.Vector3();
const _tmpParentPos = new THREE.Vector3();
const _tmpProj = new THREE.Vector3();

export function buildCompanionMoons(engine) {
  if (!engine || !engine.scene || !Array.isArray(engine.celestialObjects)) return;
  if (engine._companionMoonsBuilt) return;
  engine._companionMoonsBuilt = true;

  const parentMap = new Map();
  engine.celestialObjects.forEach((mesh) => {
    const id = mesh && mesh.userData && mesh.userData.id ? String(mesh.userData.id).toLowerCase() : '';
    if (id) parentMap.set(id, mesh);
  });

  const labelLayer = document.getElementById('celestial-labels-layer');
  const systemsByParent = new Map();
  engine.companionMoonSystems = [];
  engine.companionMoons = [];

  COMPANION_MOON_DEFS.forEach((def, idx) => {
    const parentMesh = parentMap.get(def.parentId);
    if (!parentMesh) return;

    let sys = systemsByParent.get(def.parentId);
    if (!sys) {
      const group = new THREE.Group();
      group.name = `moon-system-${def.parentId}`;
      group.rotation.set(parentMesh.rotation.x || 0, 0, parentMesh.rotation.z || 0);
      engine.scene.add(group);
      sys = {
        parentId: def.parentId,
        parentMesh,
        parentSize: Number(parentMesh.userData.size) || 0.5,
        group,
        maxOrbitR: 0,
        moons: []
      };
      systemsByParent.set(def.parentId, sys);
      engine.companionMoonSystems.push(sys);
    }

    const orbitR = sys.parentSize * def.orbitMult;
    if (orbitR > sys.maxOrbitR) sys.maxOrbitR = orbitR;

    const geo = def.lumpy
      ? createLumpyMoonGeometry(def.size, def.seed)
      : new THREE.SphereGeometry(def.size, 22, 18);
    const mat = createMoonMaterial(def);
    const moonMesh = new THREE.Mesh(geo, mat);
    moonMesh.name = def.id;
    moonMesh.raycast = () => {}; // Visual-only for now; flip to clickable when promoted
    moonMesh.userData = {
      id: def.id,
      name: def.name,
      parentId: def.parentId,
      major: Boolean(def.major),
      isCompanionMoon: true,
      clickable: false,
      size: def.size
    };
    sys.group.add(moonMesh);

    let labelEl = null;
    if (labelLayer) {
      labelEl = document.createElement('div');
      labelEl.className = 'celestial-label celestial-label--minor';
      labelEl.textContent = def.name;
      labelEl.dataset.moonId = def.id;
      labelEl.dataset.parentId = def.parentId;
      labelEl.style.display = 'none';
      labelEl.style.pointerEvents = 'none';
      labelLayer.appendChild(labelEl);
    }

    const entry = {
      def,
      mesh: moonMesh,
      orbitR,
      angle: ((idx * 2.39996) % (Math.PI * 2)), // Golden-angle spread so moons never start stacked
      incl: def.incl || 0,
      speed: def.speed,
      labelEl
    };
    sys.moons.push(entry);
    engine.companionMoons.push(entry);
  });
}

export function updateCompanionMoons(engine) {
  if (!engine || !Array.isArray(engine.companionMoonSystems) || !engine.companionMoonSystems.length) return;

  const cam = engine.camera;
  const paused = Boolean(engine.isOrbitPaused);
  const labelsOn = Boolean(engine.areLabelsVisible);
  const w = window.innerWidth;
  const h = window.innerHeight;

  for (let s = 0; s < engine.companionMoonSystems.length; s++) {
    const sys = engine.companionMoonSystems[s];
    const pMesh = sys.parentMesh;
    if (!pMesh) continue;

    sys.group.position.copy(pMesh.position);
    sys.group.visible = pMesh.visible;

    let labelAlpha = 0;
    if (labelsOn && pMesh.visible && cam) {
      pMesh.getWorldPosition(_tmpParentPos);
      const camDist = cam.position.distanceTo(_tmpParentPos);
      const showDist = Math.min(Math.max(sys.parentSize * 16.0, sys.maxOrbitR * 1.9), 22.0);
      const fullDist = showDist * 0.65;
      if (camDist < showDist) {
        const t = (showDist - camDist) / Math.max(showDist - fullDist, 0.001);
        labelAlpha = Math.max(0, Math.min(1, t)) * 0.82;
      }
    }

    for (let m = 0; m < sys.moons.length; m++) {
      const item = sys.moons[m];
      if (!paused) {
        item.angle += item.speed;
      }

      const x = Math.cos(item.angle) * item.orbitR;
      const z = Math.sin(item.angle) * item.orbitR;
      const y = Math.sin(item.angle) * item.orbitR * Math.sin(item.incl);
      item.mesh.position.set(x, y, z);
      item.mesh.rotation.y = -item.angle + Math.PI; // Tidally locked to parent planet

      if (!item.labelEl) continue;
      if (labelAlpha <= 0.02 || !cam) {
        item.labelEl.style.display = 'none';
        continue;
      }

      item.mesh.getWorldPosition(_tmpWorldPos);
      _tmpProj.copy(_tmpWorldPos).project(cam);
      if (_tmpProj.z < -1 || _tmpProj.z > 1) {
        item.labelEl.style.display = 'none';
        continue;
      }

      const sx = (_tmpProj.x * 0.5 + 0.5) * w;
      const sy = (-_tmpProj.y * 0.5 + 0.5) * h;
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) {
        item.labelEl.style.display = 'none';
        continue;
      }

      item.labelEl.style.display = 'block';
      item.labelEl.style.opacity = labelAlpha.toFixed(3);
      item.labelEl.style.transform = `translate3d(${(sx + 8).toFixed(1)}px, ${(sy - 6).toFixed(1)}px, 0)`;
    }
  }
}
