'use client'

// ─────────────────────────────────────────────────────────────────────────────
// components/Ocean.tsx
// The entire ocean surface — background swell + breaking wave — in one component.
//
// Two meshes, one shader (unifiedOceanShader):
//
//   1. OceanBackground  — large low-res horizontal plane covering the full
//      scene. Gerstner waves everywhere; the break zone vertices morph into
//      the wave profile but at coarser resolution.
//
//   2. WaveStrip        — narrow high-res horizontal strip centred on the
//      break zone. Same shader, same uniforms, same world-position math.
//      Provides the detail needed for the hollow face, pitching lip, and
//      foam streaks.
//
// The two meshes compute identical world positions (because uMeshCenterZ
// encodes each plane's Z offset) so they are visually seamless. polygonOffset
// on the background plane ensures the strip always wins depth-test ties.
//
// SprayParticles (sea spray near the lip) are kept as a separate instanced
// mesh — they are purely decorative and don't interact with the shader.
// ─────────────────────────────────────────────────────────────────────────────

import { useRef, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useControls } from 'leva'
import {
  unifiedOceanVert,
  unifiedOceanFrag,
  WAVE_WIDTH,
  WAVE_HEIGHT,
  WAVE_CENTER_Z,
  WAVE_CYCLE,
  WAVE_PEEL,
} from '../shaders/unifiedOceanShader'
import { SUN_DIR, SUN_COLOR } from './Environment'

// ── Geometry parameters ───────────────────────────────────────────────────────

// Background ocean: full scene coverage, modest resolution
const OCEAN_SIZE     = 110
const OCEAN_SEGS     = 180
const OCEAN_CENTER_Z = -20.0  // mesh.position.z — most of the plane is horizon

// Wave strip: covers the break zone, high resolution for wave detail
// World Z range: [ZONE_Z_MIN=-5.5, ZONE_Z_MAX=2.0] → 7.5 units deep
// Width: WAVE_WIDTH + 8 units margin on each side
const STRIP_W        = WAVE_WIDTH + 10   // 34 world units along shore
const STRIP_D        = 10               // 10 world units shore-wise
const STRIP_SEGS_X   = 160              // along shore
const STRIP_SEGS_Z   = 80              // cross-section (needs the most detail)
// Center Z of the strip (midpoint of ZONE_Z_MIN and ZONE_Z_MAX)
const STRIP_CENTER_Z = ((-5.5 + 2.0) / 2)  // ≈ -1.75

// ── Shared uniform factory ────────────────────────────────────────────────────

function makeUniforms(meshCenterZ: number) {
  return {
    uTime:        { value: 0 },
    uMeshCenterZ: { value: meshCenterZ },
    uAmpScale:    { value: 1.0 },
    uPeriodScale: { value: 1.0 },
    uWaveWidth:   { value: WAVE_WIDTH },
    uWaveHeight:  { value: WAVE_HEIGHT },
    uWaveCenterZ: { value: WAVE_CENTER_Z },
    uCycleTime:   { value: WAVE_CYCLE },
    uPeelTime:    { value: WAVE_PEEL },
    uSunDir:      { value: SUN_DIR.clone() },
    uSunColor:    { value: SUN_COLOR.clone() },
    uCamPos:      { value: new THREE.Vector3() },
  }
}

// ── Ocean component ───────────────────────────────────────────────────────────

export default function Ocean() {
  const bgMatRef    = useRef<THREE.ShaderMaterial>(null)
  const stripMatRef = useRef<THREE.ShaderMaterial>(null)

  const { waveHeight, wavePeriod } = useControls('Ocean', {
    waveHeight: { value: 1.0, min: 0.1, max: 3.0, step: 0.01, label: 'Swell height' },
    wavePeriod: { value: 1.0, min: 0.3, max: 3.0, step: 0.01, label: 'Swell period' },
  })

  const bgUniforms    = useMemo(() => makeUniforms(OCEAN_CENTER_Z), [])
  const stripUniforms = useMemo(() => makeUniforms(STRIP_CENTER_Z), [])

  useFrame(({ clock, camera }) => {
    const t = clock.getElapsedTime()
    const cam = camera.position

    if (bgMatRef.current) {
      const u = bgMatRef.current.uniforms
      u.uTime.value        = t
      u.uCamPos.value      = cam
      u.uAmpScale.value    = waveHeight
      u.uPeriodScale.value = wavePeriod
    }
    if (stripMatRef.current) {
      const u = stripMatRef.current.uniforms
      u.uTime.value        = t
      u.uCamPos.value      = cam
      u.uAmpScale.value    = waveHeight
      u.uPeriodScale.value = wavePeriod
    }
  })

  return (
    <group>
      {/* ── Background ocean ────────────────────────────────────────────── */}
      {/*
        Large horizontal plane. Gerstner waves across the full extent.
        polygonOffset pushes it back slightly so the wave strip wins any
        depth-test ties in the overlap zone — no z-fighting.
      */}
      <mesh
        position={[0, 0, OCEAN_CENTER_Z]}
        rotation={[-Math.PI / 2, 0, 0]}
        frustumCulled={false}
      >
        <planeGeometry args={[OCEAN_SIZE, OCEAN_SIZE, OCEAN_SEGS, OCEAN_SEGS]} />
        <shaderMaterial
          ref={bgMatRef}
          vertexShader={unifiedOceanVert}
          fragmentShader={unifiedOceanFrag}
          uniforms={bgUniforms}
          side={THREE.FrontSide}
          transparent
          depthWrite
          polygonOffset
          polygonOffsetFactor={2}
          polygonOffsetUnits={2}
        />
      </mesh>

      {/* ── High-res wave break strip ────────────────────────────────────── */}
      {/*
        Narrow high-resolution strip centred on the break zone.
        Same shader as background. Vertices here fold upward into the
        breaking wave profile as breakPhase increases.
        DoubleSide so the inside of the barrel is visible.
        depthWrite false on the strip — it's partially transparent (lip) and
        we don't want it to occlude the foam wash on the ocean surface.
      */}
      <mesh
        position={[0, 0, STRIP_CENTER_Z]}
        rotation={[-Math.PI / 2, 0, 0]}
        frustumCulled={false}
      >
        <planeGeometry args={[STRIP_W, STRIP_D, STRIP_SEGS_X, STRIP_SEGS_Z]} />
        <shaderMaterial
          ref={stripMatRef}
          vertexShader={unifiedOceanVert}
          fragmentShader={unifiedOceanFrag}
          uniforms={stripUniforms}
          side={THREE.DoubleSide}
          transparent
          depthWrite={false}
        />
      </mesh>

      {/* ── Sea spray at the pitching lip ────────────────────────────────── */}
      <SprayParticles />
    </group>
  )
}

// ── Sea spray particles ───────────────────────────────────────────────────────

const SPRAY_COUNT = 120

function SprayParticles() {
  const matRef  = useRef<THREE.ShaderMaterial>(null)
  const meshRef = useRef<THREE.InstancedMesh>(null)

  const seeds = useMemo(() => {
    const arr = new Float32Array(SPRAY_COUNT * 3)
    for (let i = 0; i < SPRAY_COUNT; i++) {
      arr[i * 3 + 0] = (Math.random() - 0.5) * WAVE_WIDTH * 0.85
      arr[i * 3 + 1] = Math.random()
      arr[i * 3 + 2] = Math.random()
    }
    return arr
  }, [])

  const dummy = useMemo(() => new THREE.Object3D(), [])

  const sprayMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          uniform float uAlpha;
          void main() {
            float d = length(vUv - 0.5) * 2.0;
            float a = smoothstep(1.0, 0.3, d) * uAlpha;
            gl_FragColor = vec4(0.92, 0.96, 1.0, a);
          }
        `,
        uniforms: { uAlpha: { value: 1.0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    []
  )

  useFrame(({ clock, camera }) => {
    if (!meshRef.current) return
    const t = clock.getElapsedTime()

    const cycleT = ((t % WAVE_CYCLE) + WAVE_CYCLE) % WAVE_CYCLE
    const sprayIntensity = Math.max(
      0,
      Math.min(1, smoothstepCPU(2.0, 2.8, cycleT) * (1 - smoothstepCPU(5.0, 6.5, cycleT)))
    )

    if (sprayMat.uniforms) {
      sprayMat.uniforms.uAlpha.value = sprayIntensity * 0.55
    }

    for (let i = 0; i < SPRAY_COUNT; i++) {
      const sx     = seeds[i * 3 + 0]
      const tOff   = seeds[i * 3 + 1]
      const szSeed = seeds[i * 3 + 2]

      const pt = ((t * 0.6 + tOff * 4.0) % 4.0) / 4.0
      const py = WAVE_HEIGHT * (0.88 + pt * (1.0 - pt) * 0.8 + tOff * 0.1)
      const pz = WAVE_CENTER_Z + pt * 1.2

      dummy.position.set(sx, py, pz)
      dummy.lookAt(camera.position)
      dummy.scale.setScalar((0.04 + szSeed * 0.08) * sprayIntensity)
      dummy.updateMatrix()
      meshRef.current.setMatrixAt(i, dummy.matrix)
    }
    meshRef.current.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, sprayMat, SPRAY_COUNT]}
      frustumCulled={false}
    >
      <planeGeometry args={[1, 1]} />
    </instancedMesh>
  )
}

function smoothstepCPU(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}
