'use client'

// ─────────────────────────────────────────────────────────────────────────────
// components/SurferRig.tsx
// Procedural surfer rig built from primitive Three.js geometry.
//
// Body hierarchy (all transforms in local/parent space):
//
//   [board]
//     └── [feet group]
//           ├── back foot (drives pivots)
//           └── front foot (guides trim)
//     └── [body group]    ← compression axis
//           ├── [lower legs] (2× cylinder)
//           ├── [upper legs] (2× cylinder, angled for knees)
//           ├── [hips] (box)
//           ├── [torso] (box, wider) ← torso yaw applied here
//           │     ├── [arms] (2× cylinder)
//           └── [head] (sphere)
//
// Animation props (driven by SurferController):
//   compression  0–1   knee bend depth
//   leanAngle    rad   board roll (toe-side = positive)
//   torsoYaw     rad   upper-body rotation toward turn
//   headYaw      rad   head leads the turn direction
//   state        SurferState   drives additional pose tweaks
// ─────────────────────────────────────────────────────────────────────────────

import { useRef, forwardRef, useImperativeHandle } from 'react'
import * as THREE from 'three'
import type { SurferState } from '../types/surf'

// ── Palette ───────────────────────────────────────────────────────────────────
const BOARD_COLOR   = new THREE.Color(0.95, 0.92, 0.88) // off-white blank
const BOARD_RAIL    = new THREE.Color(0.15, 0.45, 0.72) // blue rail tint
const WETSUIT_COLOR = new THREE.Color(0.08, 0.08, 0.10) // black wetsuit
const SKIN_COLOR    = new THREE.Color(0.82, 0.64, 0.48)
const HAIR_COLOR    = new THREE.Color(0.14, 0.10, 0.08)

// Shared materials (created once)
const boardMat   = new THREE.MeshStandardMaterial({ color: BOARD_COLOR, roughness: 0.2, metalness: 0.0 })
const railMat    = new THREE.MeshStandardMaterial({ color: BOARD_RAIL,  roughness: 0.3, metalness: 0.1 })
const wetsuitMat = new THREE.MeshStandardMaterial({ color: WETSUIT_COLOR, roughness: 0.7, metalness: 0.0 })
const skinMat    = new THREE.MeshStandardMaterial({ color: SKIN_COLOR,  roughness: 0.8, metalness: 0.0 })
const hairMat    = new THREE.MeshStandardMaterial({ color: HAIR_COLOR,  roughness: 0.9, metalness: 0.0 })

export interface SurferRigHandle {
  group: THREE.Group | null
  applyPose(params: PoseParams): void
}

export interface PoseParams {
  compression: number
  leanAngle: number
  torsoYaw: number
  headYaw: number
  state: SurferState
  lateralVelSign: number  // –1 left, 0 neutral, +1 right (for arm spread)
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
const SurferRig = forwardRef<SurferRigHandle, {}>(function SurferRig(_, ref) {
  const groupRef      = useRef<THREE.Group>(null)
  const boardRef      = useRef<THREE.Group>(null)
  const bodyRef       = useRef<THREE.Group>(null)
  const torsoRef      = useRef<THREE.Group>(null)
  const headRef       = useRef<THREE.Mesh>(null)

  // Leg joint refs — updated each frame for compression animation
  const lKneeRef = useRef<THREE.Group>(null)
  const rKneeRef = useRef<THREE.Group>(null)
  const lHipRef  = useRef<THREE.Group>(null)
  const rHipRef  = useRef<THREE.Group>(null)

  // Arm refs
  const lArmRef = useRef<THREE.Group>(null)
  const rArmRef = useRef<THREE.Group>(null)

  useImperativeHandle(ref, () => ({
    group: groupRef.current,

    applyPose({ compression, leanAngle, torsoYaw, headYaw, state, lateralVelSign }: PoseParams) {
      if (!groupRef.current) return

      // ── Board roll (lean) ────────────────────────────────────────────────
      // Positive lean = toe-side (toward camera/shore)
      if (boardRef.current) {
        boardRef.current.rotation.z = -leanAngle * 0.9
      }

      // ── Knee compression ─────────────────────────────────────────────────
      // comp = 0: standing tall; comp = 1: deep squat
      const kneeAngle = compression * 0.85 // max ~49° knee bend
      const hipDrop   = compression * 0.22  // hips sink as knees bend

      // The body group descends with compression; knees angle forward
      if (bodyRef.current) {
        bodyRef.current.position.y = 0.55 - hipDrop
      }

      if (lHipRef.current)  lHipRef.current.rotation.x  = -kneeAngle * 0.5
      if (rHipRef.current)  rHipRef.current.rotation.x  = -kneeAngle * 0.5
      if (lKneeRef.current) lKneeRef.current.rotation.x = kneeAngle
      if (rKneeRef.current) rKneeRef.current.rotation.x = kneeAngle

      // ── Torso yaw (rotating toward turn direction) ────────────────────
      if (torsoRef.current) {
        torsoRef.current.rotation.y = torsoYaw
      }

      // ── Head leads the turn — gazes slightly ahead of body ────────────
      if (headRef.current) {
        headRef.current.rotation.y = headYaw
        // Slight head tilt into compression
        headRef.current.rotation.z = leanAngle * 0.25
      }

      // ── Arm spread based on state and velocity ────────────────────────
      // Arms splay out slightly during turns for balance
      const armSpread   = Math.abs(leanAngle) * 0.6 + compression * 0.15
      const armFwdBack  = lateralVelSign * 0.3

      if (lArmRef.current) {
        // Lead arm (left for regular stance) extends forward on frontside turns
        lArmRef.current.rotation.x = -0.25 - armSpread * 0.4
        lArmRef.current.rotation.z = -(0.4 + armSpread + armFwdBack * 0.4)
      }
      if (rArmRef.current) {
        // Back arm drops / extends trailing
        rArmRef.current.rotation.x = 0.1 + armSpread * 0.25
        rArmRef.current.rotation.z = 0.3 + armSpread - armFwdBack * 0.4
      }

      // ── State-specific tweaks ─────────────────────────────────────────
      if (state === 'bottomTurn' && torsoRef.current) {
        // In a bottom turn the surfer drives hard off the back foot — hips
        // drop further and inside shoulder dips toward the wave face.
        torsoRef.current.rotation.z = leanAngle * 0.25
      }
      if (state === 'topTurn' && torsoRef.current) {
        // Top turn: upper body opens up (counters) to generate rotation
        torsoRef.current.rotation.z = -leanAngle * 0.15
      }
    },
  }))

  return (
    <group ref={groupRef}>
      {/* ── Board ──────────────────────────────────────────────────────── */}
      <group ref={boardRef}>
        {/* Main deck */}
        <mesh material={boardMat} position={[0, 0, 0]}>
          <boxGeometry args={[0.21, 0.04, 1.88]} />
        </mesh>
        {/* Rail accent stripe */}
        <mesh material={railMat} position={[0, -0.01, 0]}>
          <boxGeometry args={[0.22, 0.025, 1.90]} />
        </mesh>

        {/* ── Body attached to board ─────────────────────────────────── */}
        {/* body group starts above the board deck                        */}
        <group ref={bodyRef} position={[0, 0.55, 0.12]}>

          {/* Back hip joint (over back foot ~0.4m behind centre) */}
          <group ref={rHipRef} position={[0.07, 0, -0.38]}>
            {/* Back upper leg */}
            <mesh material={wetsuitMat} position={[0, -0.18, 0]}>
              <cylinderGeometry args={[0.055, 0.06, 0.36, 8]} />
            </mesh>
            {/* Back knee joint */}
            <group ref={rKneeRef} position={[0, -0.36, 0]}>
              {/* Back lower leg */}
              <mesh material={wetsuitMat} position={[0, -0.18, 0]}>
                <cylinderGeometry args={[0.05, 0.045, 0.36, 8]} />
              </mesh>
              {/* Back foot */}
              <mesh material={wetsuitMat} position={[0.02, -0.38, 0.05]}>
                <boxGeometry args={[0.09, 0.04, 0.20]} />
              </mesh>
            </group>
          </group>

          {/* Front hip joint (over front foot ~0.4m ahead of centre) */}
          <group ref={lHipRef} position={[-0.06, 0, 0.40]}>
            {/* Front upper leg */}
            <mesh material={wetsuitMat} position={[0, -0.18, 0]}>
              <cylinderGeometry args={[0.055, 0.06, 0.36, 8]} />
            </mesh>
            {/* Front knee joint */}
            <group ref={lKneeRef} position={[0, -0.36, 0]}>
              {/* Front lower leg */}
              <mesh material={wetsuitMat} position={[0, -0.18, 0]}>
                <cylinderGeometry args={[0.05, 0.045, 0.36, 8]} />
              </mesh>
              {/* Front foot */}
              <mesh material={wetsuitMat} position={[-0.02, -0.38, 0.05]}>
                <boxGeometry args={[0.09, 0.04, 0.20]} />
              </mesh>
            </group>
          </group>

          {/* Hips box */}
          <mesh material={wetsuitMat} position={[0, 0, 0]}>
            <boxGeometry args={[0.28, 0.16, 0.22]} />
          </mesh>

          {/* ── Torso ───────────────────────────────────────────────── */}
          <group ref={torsoRef} position={[0, 0.32, 0]}>
            <mesh material={wetsuitMat} position={[0, 0.1, 0]}>
              <boxGeometry args={[0.32, 0.38, 0.20]} />
            </mesh>

            {/* Left arm (lead arm for regular stance) */}
            <group ref={lArmRef} position={[-0.20, 0.22, 0]} rotation={[-0.25, 0, -0.55]}>
              <mesh material={wetsuitMat} position={[0, -0.16, 0]}>
                <cylinderGeometry args={[0.038, 0.034, 0.32, 6]} />
              </mesh>
              {/* Forearm */}
              <mesh material={wetsuitMat} position={[0, -0.40, 0]}>
                <cylinderGeometry args={[0.030, 0.028, 0.28, 6]} />
              </mesh>
            </group>

            {/* Right arm (trailing arm) */}
            <group ref={rArmRef} position={[0.20, 0.22, 0]} rotation={[0.1, 0, 0.40]}>
              <mesh material={wetsuitMat} position={[0, -0.16, 0]}>
                <cylinderGeometry args={[0.038, 0.034, 0.32, 6]} />
              </mesh>
              <mesh material={wetsuitMat} position={[0, -0.40, 0]}>
                <cylinderGeometry args={[0.030, 0.028, 0.28, 6]} />
              </mesh>
            </group>

            {/* ── Head ──────────────────────────────────────────────── */}
            {/* Neck */}
            <mesh material={skinMat} position={[0, 0.35, 0.02]}>
              <cylinderGeometry args={[0.048, 0.052, 0.10, 8]} />
            </mesh>
            {/* Skull */}
            <mesh ref={headRef} material={skinMat} position={[0, 0.48, 0.02]}>
              <sphereGeometry args={[0.098, 10, 8]} />
              {/* Hair cap */}
              <mesh material={hairMat} position={[0, 0.04, -0.01]}>
                <sphereGeometry args={[0.102, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
              </mesh>
            </mesh>
          </group>
        </group>
      </group>

      {/* Leash cord (visual only, attaches to back ankle) */}
      <mesh
        material={new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 1 })}
        position={[0.07, 0.05, -0.76]}
        rotation={[0.3, 0, 0.1]}
      >
        <cylinderGeometry args={[0.004, 0.004, 1.2, 4]} />
      </mesh>
    </group>
  )
})

export default SurferRig
