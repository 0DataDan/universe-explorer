# Troubleshooting Guide: Isolating a Three.js Visual Artifact

**Project:** `universe-explorer` (NOVA)  
**Symptom:** A persistent vertical golden spike appearing across the Sun whenever the camera tilted upward.  
**Root Cause:** An over-scaled vertical `TorusGeometry` (`nova-belt-dust-glow`) in `static/js/depth-engine.js`.

---

## 1. The Problem & Initial Hypothesis

After extracting deep-space builders into `cosmos.js`, a vertical golden line appeared over the Sun when pitching the camera. At level elevation (`EL +00.0°`), the Sun looked normal, but tilting the camera caused a sharp vertical streak to slice across it.

**Initial suspects:**
1. A shadowed or modified `makeFractalNodeSprite` function.
2. The Sun's chromosphere/spicule shader (`static/js/shaders/sun.js`).
3. The JPL Ecliptic Coordinate Grid (`window._novaEclipticGrid`).
4. A regression introduced during the `cosmos.js` refactor.

---

## 2. Phase 1: Static Code & Git Diff Inspection

Before touching the live scene, we checked the codebase and recent commits to rule out obvious regressions.

### Check `git diff` to verify recent changes
```bash
git diff --stat
git diff -U2 static/js/app.js | grep -E "^(@@|\+|-)" | head -n 60
```
**Finding:** Only the four deep-space builders moved to `cosmos.js`. Nothing touching the Sun mesh, shaders, or sprites had changed.

### Inspect Sun attachments, shaders, and color matches
```bash
# Check makeFractalNodeSprite definition
sed -n '957,990p' static/js/app.js

# Check every reference to sunMeshRef and the spicule fragment shader
grep -n "sunMeshRef" static/js/app.js
tail -n 35 static/js/shaders/sun.js

# Search for vertical geometries and amber/gold colors across the codebase
grep -n "CylinderGeometry\|ConeGeometry\|PlaneGeometry\|polar\|axis\|beam\|jet" static/js/app.js static/js/cosmos.js
grep -rn "fbbf24\|fcd34d\|fde68a\|251, 191, 36\|252, 211, 77" static/js/
```
**Finding:** `makeFractalNodeSprite` was a clean radial gradient, and no vertical beam geometry was attached to the Sun. Static searching alone couldn't tell us which runtime object was lining up with the camera—so we switched to live scene inspection.

---

## 3. Phase 2: Live Scene Inspection in DevTools Console

Even though `scene` wasn't exposed directly as `window.scene`, any global reference to a Three.js object inside the scene gives us the root scene via `.parent`. In this app, `window._novaEclipticGrid` was global, so `window._novaEclipticGrid.parent` gave us full access to the live `THREE.Scene`.

### Step 2.1: List the Sun's children and objects at the origin
```js
(() => {
  const sc = window._novaEclipticGrid?.parent;
  const sun = sc?.children.find(o => o.userData?.id === 'sun');
  console.log('Sun children:\n' + JSON.stringify(sun?.children.map(c => ({
    type: c.type, name: c.name, mat: c.material?.type, scale: c.scale?.toArray()
  })), null, 2));
  console.log('Origin objects:\n' + JSON.stringify(sc?.children.filter(o => o.position.length() < 0.5).map((o, i) => ({
    i, type: o.type, name: o.name, id: o.userData?.id, kids: o.children.length, vis: o.visible
  })), null, 2));
})();
```
**Finding:** The Sun only had two children (`Sprite` outer glow and `sun-chromosphere-spicules`), and there were 22 objects positioned near `(0, 0, 0)`.

### Step 2.2: Toggle top suspects directly on the live canvas
```js
// 1. Toggle the Sun's glow sprite
(() => {
  const s = window._novaEclipticGrid?.parent?.children.find(o => o.userData?.id === 'sun');
  s.children[0].visible = !s.children[0].visible;
  return 'glow visible: ' + s.children[0].visible;
})();

// 2. Toggle the ecliptic grid
(() => {
  window._novaEclipticGrid.visible = !window._novaEclipticGrid.visible;
  return 'grid visible: ' + window._novaEclipticGrid.visible;
})();

// 3. Hide sun-chromosphere-spicules and save references for quick toggling
(() => {
  const sc = window._novaEclipticGrid?.parent;
  const orig = sc?.children.filter(o => o.position.length() < 0.5);
  const sun = orig.find(o => o.userData?.id === 'sun');
  window._dbg = { orig, sun };
  sun.children[1].visible = false;
  return 'sun-chromosphere-spicules hidden';
})();
```
**Finding:** Hiding the glow sprite, the ecliptic grid, the spicules shader, and the origin lines **did not** remove the spike.

---

## 4. Phase 3: The Breakthrough — Isolation & Binary Search

### Step 3.1: The "Hide Everything Else" Test
To prove whether the artifact came from the Sun itself, a DOM overlay, or another 3D object in the scene, we hid all other `scene.children`:

```js
(() => {
  const sc = window._novaEclipticGrid?.parent;
  window._sc = sc;
  window._visBackup = sc.children.map(o => o.visible);
  sc.children.forEach(o => { if (o.userData?.id !== 'sun') o.visible = false; });
  return `Hid ${sc.children.length - 1} objects (only Sun visible)`;
})();
```
**Result:** The spike vanished immediately. That proved 100% that the culprit was one of the 63 other objects in `scene.children`.

### Step 3.2: Binary-Searching the Live Scene Graph
Instead of manually toggling 63 objects one by one, we used a **binary search** in the Console. By cutting the search space in half each step, finding 1 object out of $N = 64$ takes at most $\log_2(64) = 6$ steps.

**How the script works:**
1. Keeps the Sun visible at all times as a reference point.
2. Shows only the **first half** of the current candidate range `[lo .. mid]` and hides the rest.
3. You visually check the canvas and call:
   * `_step(true)` if the artifact **is visible** (so the culprit is inside the shown half: `hi = mid`).
   * `_step(false)` if the artifact **is gone** (so the culprit is in the hidden half: `lo = mid + 1`).
4. When `lo === hi`, it restores all original object visibilities and logs the exact culprit.

```js
(() => {
  const sc = window._sc || window._novaEclipticGrid?.parent;
  if (!sc) return 'Scene not found—wait for NOVA to finish loading and retry.';
  window._sc = sc;
  if (!window._visBackup) window._visBackup = sc.children.map(o => o.visible);

  let lo = 0, hi = sc.children.length - 1;
  window._step = (spikeVisible) => {
    const mid = Math.floor((lo + hi) / 2);
    if (spikeVisible !== undefined) {
      if (spikeVisible) hi = mid; else lo = mid + 1;
    }
    if (lo === hi) {
      const o = sc.children[lo];
      sc.children.forEach((c, i) => c.visible = window._visBackup[i]);
      console.log('FOUND CULPRIT:', {
        idx: lo, type: o.type, name: o.name, id: o.userData?.id,
        pos: o.position.toArray(), scale: o.scale.toArray(), kids: o.children.length
      });
      return `Found at index ${lo}: ${o.userData?.id || o.name || o.type}`;
    }
    const nextMid = Math.floor((lo + hi) / 2);
    sc.children.forEach((c, i) => {
      c.visible = (c.userData?.id === 'sun') || (i >= lo && i <= nextMid && window._visBackup[i]);
    });
    return `Showing [${lo}..${nextMid}] (range ${lo}..${hi}). Run _step(true) if spike is visible, _step(false) if gone.`;
  };
  return _step();
})();
```

**Console Output:**
```text
FOUND CULPRIT: {idx: 63, type: 'Mesh', name: 'nova-belt-dust-glow', id: undefined, ...}
'Found at index 63: nova-belt-dust-glow'
```

---

## 5. Phase 4: Root Cause Analysis

With the exact mesh name in hand (`nova-belt-dust-glow`), we located its definition in `static/js/depth-engine.js`:

```bash
grep -n -C 18 "nova-belt-dust-glow" static/js/depth-engine.js
sed -n '140,175p' static/js/depth-engine.js
sed -n '335,375p' static/js/depth-engine.js
```

### What went wrong mathematically
In `buildSunlitAsteroidBelt`:
1. The main asteroid belt thickness was set to:
   $$\text{beltThick} = 0.68 \times (\text{beltOuter} - \text{beltInner})$$
2. The torus tube radius was:
   $$\text{tubeRad} = 0.48 \times (\text{outerRad} - \text{innerRad})$$
3. The mesh was then scaled along the vertical Y-axis by:
   $$\text{scale}_Y = \frac{\text{thicknessY} \times 1.2}{\text{tubeRad}} = \frac{0.68 \times 1.2}{0.48} = 1.7$$

Instead of a flat ecliptic dust disk, the `TorusGeometry` was stretched **$1.7\times$ taller vertically** than its radial width. Because it used `THREE.AdditiveBlending`, tilting the camera caused the bright grazing edge of this tall vertical ring to project directly across the Sun as a golden spike.

---

## 6. Phase 5: The Fix

We flattened the main asteroid belt thickness (`0.68` → `0.14`), capped the torus Y-scale (`Math.min(0.28, ...)`), and recomputed vertex normals after non-uniform scaling so the Fresnel/edge shader stayed accurate:

```bash
python3 - <<'EOF'
p = "static/js/depth-engine.js"
s = open(p).read()

old_scale = "  dustGeom.scale(1.0, (thicknessY * 1.2) / Math.max(0.1, tubeRad), 1.0);"
new_scale = "  dustGeom.scale(1.0, Math.min(0.28, (thicknessY * 0.5) / Math.max(0.1, tubeRad)), 1.0);\n  dustGeom.computeVertexNormals();"

old_thick = "      const beltThick = (beltOuter - beltInner) * 0.68;"
new_thick = "      const beltThick = (beltOuter - beltInner) * 0.14;"

assert old_scale in s and old_thick in s, "Expected lines not found"
s = s.replace(old_scale, new_scale, 1).replace(old_thick, new_thick, 1)
open(p, "w").write(s)
print("Patched static/js/depth-engine.js")
EOF
```

After a hard refresh (`Cmd + Shift + R`), the dust band sat cleanly in the ecliptic plane and the vertical spike disappeared.

---

## 7. Key Takeaways for Future WebGL Debugging

* **Always verify scope first:** A quick `git diff` prevents wasting time chasing changes that didn't happen.
* **Find a scene handle:** If `scene` isn't global, traverse `.parent` from any known global mesh, group, or helper.
* **Isolate before inspecting:** Hiding everything except the affected object immediately tells you whether the bug is **local** (on the object/shader/DOM) or **external** (another mesh overlapping it).
* **Use binary search on `scene.children`:** Even in a scene with 1,000 objects, a Console binary search finds the offending mesh in at most 10 steps ($\log_2(1000) \approx 10$).