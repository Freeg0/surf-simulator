'use client'

// ─────────────────────────────────────────────────────────────────────────────
// components/Environment.tsx
// Sky, lighting, and atmospheric context for the surf scene.
//
// Golden-hour sun from the right side, warm key light, cool sky fill.
// Uses drei's Sky for the sky dome (Preetham physical sky model with manual
// azimuth/inclination tuned for late-afternoon feel).
// Fog is applied via the R3F scene's fog prop to keep the horizon soft.
// ─────────────────────────────────────────────────────────────────────────────

import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Sky } from '@react-three/drei'
import * as THREE from 'three'

// Sun direction in world space — used by ocean/wave shaders for lighting.
// This must match the azimuth/inclination passed to <Sky>.
// World: +X right, +Y up, +Z toward shore.
// Sun is coming from the right and slightly behind (from the ocean side).
export const SUN_DIR = new THREE.Vector3(0.72, 0.38, -0.58).normalize()
export const SUN_COLOR = new THREE.Color(1.0, 0.82, 0.52) // warm golden

export default function Environment() {
  const sunLightRef = useRef<THREE.DirectionalLight>(null)

  // Subtle ambient animation: barely perceptible light intensity drift
  // gives the scene a sense of atmospheric life without being distracting.
  useFrame(({ clock }) => {
    if (!sunLightRef.current) return
    const t = clock.getElapsedTime()
    sunLightRef.current.intensity = 2.2 + Math.sin(t * 0.08) * 0.05
  })

  return (
    <>
      {/* ── Preetham physical sky ───────────────────────────────────────── */}
      {/* turbidity: 3.5 gives a slightly hazy golden-hour atmosphere      */}
      {/* rayleigh: 2 adds extra warm scattering near the horizon          */}
      {/* The sun position is placed at the right side, low on the horizon  */}
      <Sky
        distance={450}
        sunPosition={[SUN_DIR.x, SUN_DIR.y, SUN_DIR.z]}
        turbidity={3.8}
        rayleigh={2.2}
        mieCoefficient={0.005}
        mieDirectionalG={0.82}
        inclination={0.465}  // ≈ 16° above horizon (late afternoon)
        azimuth={0.22}       // from the right, slightly offshore
      />

      {/* ── Key light: warm directional sun ────────────────────────────── */}
      {/* castShadow disabled — shadows would require shadow maps and hurt  */}
      {/* performance with this much dynamic geometry.                      */}
      <directionalLight
        ref={sunLightRef}
        position={[SUN_DIR.x * 80, SUN_DIR.y * 80, SUN_DIR.z * 80]}
        color={SUN_COLOR}
        intensity={2.2}
      />

      {/* ── Sky fill: cool ambient from the sky dome ────────────────────── */}
      {/* Simulates light scattered from the overhead blue sky — fills      */}
      {/* shadow sides of the wave and surfer.                              */}
      <ambientLight color={new THREE.Color(0.12, 0.18, 0.35)} intensity={0.9} />

      {/* ── Bounce light: very subtle warm fill from the sand below ─────── */}
      <hemisphereLight
        color={new THREE.Color(0.80, 0.60, 0.35)}   // warm sandy ground
        groundColor={new THREE.Color(0.08, 0.15, 0.28)} // cool water below
        intensity={0.35}
      />

      {/* ── Atmospheric fog ─────────────────────────────────────────────── */}
      {/* Exponential-squared fog pulls the deep ocean into a soft haze.    */}
      {/* The fog colour matches the sky horizon — warm orange-pink.        */}
      <fogExp2 attach="fog" args={[new THREE.Color(0.62, 0.44, 0.28), 0.008]} />
    </>
  )
}
