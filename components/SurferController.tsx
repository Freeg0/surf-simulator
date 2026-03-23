'use client'

// ─────────────────────────────────────────────────────────────────────────────
// components/SurferController.tsx
// Drives the surfer's position, orientation, and body animation each frame.
//
// Physics model:
//   - A spring-damper governs the surfer's lateral (along-shore X) position.
//     User input sets a "desired offset" relative to the break front.
//     The spring pulls actual position toward the target; damping prevents
//     oscillation. This creates the smooth, organic feel of rail transitions.
//
//   - The surfer's 3D position is computed by sampling the wave surface at
//     the current lateral X via waveUtils.sampleWave(). The result gives
//     world Y and Z positions + the surface normal (used for board tilt).
//
//   - Board orientation: the group is rotated to align with the wave normal
//     using quaternion slerp — smooth, lag-free alignment.
//
// State machine:
//   Input + velocity + wave steepness → determine manoeuvre state
//   State → drives body-pose parameters passed to SurferRig.applyPose()
//
// Coordination with the wave:
//   - The surfer automatically tracks slightly ahead of the break front
//     (getBreakFrontU). If the user pushes too far "into" the break, the
//     simulated speed increases (the wave pushes them) and vice versa.
// ─────────────────────────────────────────────────────────────────────────────

import { useRef, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import SurferRig, { type SurferRigHandle } from './SurferRig'
import { useKeyboard, getHorizontalInput } from '../hooks/useKeyboard'
import {
  sampleWave,
  getBreakFrontU,
  uToWorldX,
  worldXToU,
} from '../utils/waveUtils'
import { WAVE_WIDTH } from '../shaders/unifiedOceanShader'
import type { SurferState, SurferPhysics } from '../types/surf'

// ── Spring / damper constants ─────────────────────────────────────────────────
const SPRING_K     = 3.2   // spring stiffness (lateral)
const DAMPING      = 0.72  // velocity damping per second
const INPUT_FORCE  = 9.5   // force applied per unit of input
const MAX_VEL      = 7.0   // max lateral speed (world units/s)

// ── How far ahead of the break front the ideal position sits ─────────────────
// 0 = right at the break (too critical), 1 = at the shoulder (too far out)
const IDEAL_AHEAD_U = 0.12  // roughly 12% of the wave width ahead

// ── State-transition thresholds ───────────────────────────────────────────────
const VEL_THRESHOLD_TURN = 2.5   // min lateral velocity to enter a turn state
const STEEPNESS_TOP      = 0.55  // face steepness above which topTurn is possible

// ── Board alignment slerp speed ───────────────────────────────────────────────
const ALIGN_SLERP = 0.12  // fraction per frame (at 60fps ~= 0.12 per frame)

export default function SurferController() {
  const rigRef  = useRef<SurferRigHandle>(null)
  const groupRef = useRef<THREE.Group>(null)
  const keys    = useKeyboard()

  // Spring-damper state (mutable ref, not React state — avoids re-renders)
  const physics = useRef<SurferPhysics>({
    lateralX:    uToWorldX(0.72), // start near the peak (right of wave)
    lateralVel:  0,
    targetX:     uToWorldX(0.72),
    compression: 0.25,
    leanAngle:   0,
    torsoYaw:    0,
    headYaw:     0,
    state:       'trim',
    stateTime:   0,
  })

  // Slerp quaternion for board alignment
  const targetQuat = useMemo(() => new THREE.Quaternion(), [])
  const upWorld    = useMemo(() => new THREE.Vector3(0, 1, 0), [])

  useFrame(({ clock }, dt) => {
    const t    = clock.getElapsedTime()
    const p    = physics.current
    const clampedDt = Math.min(dt, 0.05) // cap delta to avoid large jumps on tab-focus

    // ── Input ────────────────────────────────────────────────────────────
    const hInput = getHorizontalInput(keys.current)
    // Left = toward shoulder (lower u = lower X), right = toward peak (higher X)
    // Pressing LEFT → target moves left (lower worldX, lower u value)
    const inputForce = hInput * INPUT_FORCE

    // ── Natural wave pull ─────────────────────────────────────────────────
    // The break front moves from right (u=1) to left (u=0) over WAVE_PEEL secs.
    // The ideal surfer position is IDEAL_AHEAD_U left of the front.
    const frontU    = getBreakFrontU(t)
    const idealU    = Math.max(0.05, Math.min(0.90, frontU - IDEAL_AHEAD_U))
    const idealX    = uToWorldX(idealU)
    // Gentle spring pulling the surfer toward the ideal line when no input
    const wavePull  = (idealX - p.lateralX) * 1.4

    // ── Spring-damper integration ─────────────────────────────────────────
    const netForce   = inputForce + (hInput === 0 ? wavePull : 0)
    p.lateralVel    += netForce * clampedDt
    p.lateralVel    *= Math.pow(DAMPING, clampedDt * 60) // frame-rate-independent damping
    p.lateralVel     = Math.max(-MAX_VEL, Math.min(MAX_VEL, p.lateralVel))
    p.lateralX      += p.lateralVel * clampedDt

    // Clamp to wave bounds (don't fall off the shoulder or into the impact)
    p.lateralX = Math.max(-WAVE_WIDTH * 0.46, Math.min(WAVE_WIDTH * 0.46, p.lateralX))

    // ── Sample wave surface at surfer's lateral position ─────────────────
    const waveSample = sampleWave(p.lateralX, t)

    // ── Update state machine ──────────────────────────────────────────────
    p.stateTime += clampedDt
    const prevState = p.state
    const speed     = Math.abs(p.lateralVel)

    let nextState: SurferState = p.state

    if (hInput !== 0 && speed > VEL_THRESHOLD_TURN) {
      // User is actively driving
      if (waveSample.steepness > STEEPNESS_TOP && hInput < 0) {
        // High on the face + moving toward break → top turn
        nextState = 'topTurn'
      } else if (waveSample.steepness < 0.25 && hInput > 0) {
        // Low on the face + moving away → cutback
        nextState = 'cutback'
      } else if (p.state === 'trim' || p.state === 'drive') {
        // Mid-face with input → bottom turn flavour
        nextState = hInput < 0 ? 'bottomTurn' : 'drive'
      }
    } else if (hInput !== 0) {
      nextState = 'drive'
    } else {
      // No input: decay back to trim
      if (p.stateTime > 0.8) nextState = 'trim'
    }

    // Rebound: quick reversal from cutback hitting the foam pile
    if (p.state === 'cutback' && p.stateTime > 1.2 && worldXToU(p.lateralX) < frontU + 0.05) {
      nextState = 'rebound'
    }
    if (p.state === 'rebound' && p.stateTime > 0.4) nextState = 'trim'

    if (nextState !== prevState) {
      p.state     = nextState
      p.stateTime = 0
    }

    // ── Derive animation params from physics ──────────────────────────────
    // Lean angle: roll toward the direction of travel (like carving a turn)
    const leanTarget    = (p.lateralVel / MAX_VEL) * 0.38
    p.leanAngle         = lerp(p.leanAngle,    leanTarget,    clampedDt * 5.0)

    // Compression: deeper in turns, lighter when trimming
    const compTarget =
      p.state === 'bottomTurn' ? 0.75
      : p.state === 'topTurn'  ? 0.60
      : p.state === 'cutback'  ? 0.55
      : p.state === 'rebound'  ? 0.45
      : p.state === 'drive'    ? 0.30 + 0.15 * Math.abs(Math.sin(t * 3.5)) // pumping
      : 0.22 // trim

    p.compression = lerp(p.compression, compTarget, clampedDt * 4.5)

    // Torso yaw: rotates upper body toward the travel direction
    const yawTarget     = -(p.lateralVel / MAX_VEL) * 0.55
    p.torsoYaw          = lerp(p.torsoYaw,   yawTarget,   clampedDt * 4.0)

    // Head yaw: leads the body (gaze direction)
    const headTarget    = -(p.lateralVel / MAX_VEL) * 0.80 + (hInput * 0.25)
    p.headYaw           = lerp(p.headYaw,    headTarget,  clampedDt * 6.0)

    // ── Apply pose to rig ─────────────────────────────────────────────────
    rigRef.current?.applyPose({
      compression:    p.compression,
      leanAngle:      p.leanAngle,
      torsoYaw:       p.torsoYaw,
      headYaw:        p.headYaw,
      state:          p.state,
      lateralVelSign: Math.sign(p.lateralVel),
    })

    // ── Position group on the wave face ──────────────────────────────────
    if (groupRef.current) {
      const { position: wPos, normal: wNorm } = waveSample

      // Place the surfer on the mid-face
      groupRef.current.position.set(wPos.x, wPos.y, wPos.z)

      // ── Board alignment: rotate to match wave face normal ─────────────
      // Compute the "board forward" direction = along the wave crest (X axis)
      // and compute the corresponding rotation quaternion.
      const boardForward = new THREE.Vector3(1, 0, 0) // along shore (X)
      const boardUp      = wNorm.clone()
      const boardRight   = new THREE.Vector3().crossVectors(boardForward, boardUp).normalize()
      const boardFwdCorr = new THREE.Vector3().crossVectors(boardUp, boardRight).normalize()

      const alignMatrix  = new THREE.Matrix4().makeBasis(boardFwdCorr, boardUp, boardRight)
      targetQuat.setFromRotationMatrix(alignMatrix)

      // Additional tilt from lean angle
      const leanQuat = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 0, 1), // roll axis (along forward direction before lean)
        -p.leanAngle
      )
      targetQuat.multiply(leanQuat)

      // Slerp current orientation toward target for smooth alignment
      groupRef.current.quaternion.slerp(targetQuat, ALIGN_SLERP)
    }
  })

  return (
    <group ref={groupRef}>
      <SurferRig ref={rigRef} />
    </group>
  )
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}
