# surf-simulator — CLAUDE.md

Portfolio hero: a cinematic, interactive 3D surf scene.
Runs entirely in the browser with React Three Fiber.

---

## Stack

| Layer | Package | Version |
|---|---|---|
| Framework | Next.js (App Router, Turbopack) | 16.1.6 |
| UI | React | 19.2.3 |
| 3D runtime | Three.js | ^0.183.2 |
| R3F | @react-three/fiber | ^9.5.0 |
| R3F helpers | @react-three/drei | ^10.7.7 |
| Language | TypeScript | ^5 |
| Styling | Tailwind CSS | ^4 |
| Package manager | Bun | — |

**Not installed:** `@react-three/postprocessing`.

---

## Project structure

```
app/
  layout.tsx          — metadata, fonts (Geist), global CSS
  page.tsx            — server component shell → imports SurfHeroSceneLoader
  globals.css

components/
  SurfHeroSceneLoader.tsx  — 'use client', dynamic import(SurfHeroScene, {ssr:false})
  SurfHeroScene.tsx        — R3F Canvas (camera, gl, dpr) + UIOverlay
  Environment.tsx          — Sky, directional/ambient/hemisphere lights, fogExp2
  Ocean.tsx                — unified ocean: background plane + high-res break strip + SprayParticles
  SurferController.tsx     — spring-damper physics + state machine + wave sampling
  SurferRig.tsx            — procedural body rig (board → legs → torso → arms → head)

shaders/
  unifiedOceanShader.ts   — single shader for the full wave lifecycle; exports WAVE_* constants

utils/
  waveUtils.ts        — JS mirror of unifiedOceanShader.ts profile math (used at runtime)

hooks/
  useKeyboard.ts      — keyboard input ref (A/D / ArrowLeft/Right)

types/
  surf.ts             — shared interfaces: SurferState, SurferPhysics, WaveConfig, WaveSample, KeyboardState
```

---

## World coordinate system

```
X = along shore  (+X = right)
Y = up
Z = toward shore / camera  (+Z = shore)

Wave break zone:   Z ≈ -2.8  (WAVE_CENTER_Z)
Wave zone strip:   Z ∈ [-5.5, 2.0]  (WAVE_ZONE_Z_MIN / WAVE_ZONE_Z_MAX)
Camera position:   (0, 2.5, 14)   looking at (0, 1.5, 0)
Wave width:        24 world units  (WAVE_WIDTH)
Wave height:       4.6 world units (WAVE_HEIGHT)
Wave cycle:        14 s            (WAVE_CYCLE)
Peel duration:     6.5 s           (WAVE_PEEL)
```

---

## Wave model

The ocean is **one unified surface**. Two horizontal planes share the same shader (`unifiedOceanShader.ts`):

- **Background ocean** — 180×180 segments, 110×110 world units, center Z = −20. Gerstner swell across the full scene.
- **Wave break strip** — 160×80 segments, 34×10 world units, centered on the break zone (Z ≈ −1.75). High resolution for the detailed wave cross-section.

### How the wave lifecycle works

Each vertex has a **rest world position** (worldX, worldZ) on the horizontal plane. In the break zone (worldZ ∈ [ZONE_Z_MIN, ZONE_Z_MAX]):

- worldZ is mapped linearly to `v ∈ [0,1]` — position on the wave cross-section
- worldX gives `u ∈ [0,1]` — along-shore position
- `computeBreakPhase(u, t)` → `bp ∈ [0,1]`
- As `bp` rises, the vertex morphs from its Gerstner swell position toward the breaking-wave profile: the horizontal plane **folds upward** into the wave face

Outside the break zone — pure Gerstner waves.

After the wave collapses (cycleT > 9 s), the fragment shader shows a foam wash spreading shoreward on the ocean surface.

### Wave cross-section profile (v parameter)

| v range | zone |
|---|---|
| 0.00–0.14 | offshore trough (concave, below sea level) |
| 0.14–0.50 | lower face (steepening rise) |
| 0.50–0.76 | upper face / hollow (concave when breaking) |
| 0.76–0.88 | crest |
| 0.88–1.00 | lip (pitches toward camera when breaking) |

Peel: peak (u=1) breaks first (t=2 s), shoulder (u=0) breaks last (t=2+WAVE_PEEL).

**Critical:** `gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0)` — uses `viewMatrix`, NOT `modelViewMatrix`, because world positions are computed directly in the shader. `uMeshCenterZ` is passed as a uniform to encode each plane's Z offset from the origin.

---

## JS / GLSL synchronisation

`utils/waveUtils.ts` is a **JavaScript mirror** of the profile functions in `unifiedOceanShader.ts`.
It is used by `SurferController` every frame to compute the surfer's world position on the wave face.

**Rule:** Any change to `profileY`, `profileZ`, `computeBreakPhase`, or `waveWorldPos` in `unifiedOceanShader.ts` **must** be replicated in `waveUtils.ts`. If they diverge, the surfer will visually float above or sink into the wave geometry.

---

## Surfer system

### Physics (`SurferController`)

Spring-damper on the lateral (X) axis:
- `SPRING_K = 3.2` stiffness
- `DAMPING = 0.72` per second (frame-rate-independent via `Math.pow`)
- `INPUT_FORCE = 9.5` applied by A/D keys
- `MAX_VEL = 7.0` world units/s

When no input is held, a gentle "wave pull" spring attracts the surfer to the ideal line (`IDEAL_AHEAD_U = 0.12` ahead of the break front).

Board orientation uses quaternion `slerp` (`ALIGN_SLERP = 0.12`) against the wave surface normal from `sampleWave()`.

### State machine

`SurferState`: `trim | drive | bottomTurn | topTurn | cutback | rebound`

Transitions driven by lateral velocity, face steepness, and time in state. Stored in a `useRef<SurferPhysics>` — deliberately not React state to avoid re-renders.

### Rig (`SurferRig`)

Procedural geometry, all `MeshStandardMaterial`. `forwardRef` exposes `applyPose()` which directly mutates Three.js object rotations/positions each frame (no React state).

Body hierarchy: `board → [legs] → body group → hips → torso → arms / head`.

---

## Rendering decisions

| Decision | Reason |
|---|---|
| Shadow maps disabled | Dynamic geometry cost; not worth it |
| `THREE.ACESFilmicToneMapping` | Best colour fidelity for custom shader colours |
| `dpr={[1, 2]}` | Cap at 2× DPR to limit fragment shader load on HiDPI screens |
| `frustumCulled={false}` on ocean meshes | Large/vertex-displaced meshes would be incorrectly culled |
| `polygonOffset` on background ocean | Prevents z-fighting with the wave strip in the overlap zone |
| `depthWrite={false}` on wave strip | Partially transparent (lip); avoids occluding the foam wash behind it |
| `THREE.AdditiveBlending` on spray particles | Layers brighten rather than occlude |
| `fogExp2` | Uses `args` prop: `<fogExp2 args={[color, density]} />` (not `color`/`density` props) |
| No `@react-three/postprocessing` | Not installed; use shader-based effects instead |

---

## Dev commands

```bash
bun run dev      # Next.js dev server (Turbopack)
bun run build    # Production build
bun run lint     # ESLint
```

---

## Key cross-cutting rules

1. **Keep JS wave math in sync with GLSL** (waveUtils.ts ↔ unifiedOceanShader.ts).
2. **Coordinate system:** X=shore, Y=up, Z=toward shore. Verify before placing new geometry.
3. **No shadow maps** — don't add `castShadow` / `receiveShadow` to dynamic geometry.
4. **Animation in `useFrame`** — mutate refs directly; don't drive animated values through React state.
5. **Sun direction** is exported from `Environment.tsx` as `SUN_DIR` and `SUN_COLOR` — import these in any shader that needs lighting rather than duplicating the values.
6. **Dynamic import with `ssr: false`** is required for the Canvas; it must be done in a `'use client'` component (`SurfHeroSceneLoader`), not in the server component `page.tsx`.
