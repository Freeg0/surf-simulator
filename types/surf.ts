// ─────────────────────────────────────────────────────────────────────────────
// types/surf.ts
// Shared TypeScript interfaces for the surf scene.
// ─────────────────────────────────────────────────────────────────────────────

import type * as THREE from 'three'

// ── Surfer state machine ──────────────────────────────────────────────────────

/** Discrete surfing manoeuvre states that drive body-mechanic animation. */
export type SurferState =
  | 'trim'        // steady rail, riding down the line
  | 'drive'       // pumping for speed, knees pumping
  | 'bottomTurn'  // arc at the base, deep compression
  | 'topTurn'     // pivot off the crest, weight shifts back
  | 'cutback'     // wide arc back toward the breaking section
  | 'rebound'     // snap off the foam pile, quick redirect

// ── Surfer physics snapshot ────────────────────────────────────────────────────

export interface SurferPhysics {
  /** Lateral world-X position on the wave (along shore). */
  lateralX: number
  /** Lateral velocity (world units / s). */
  lateralVel: number
  /** Target lateral position set by user input. */
  targetX: number
  /** 0 = standing tall, 1 = fully compressed (knees deeply bent). */
  compression: number
  /** Board lean angle in radians (positive = toe-side, i.e. toward shore). */
  leanAngle: number
  /** Torso rotation relative to board (radians). */
  torsoYaw: number
  /** Head/gaze lead angle ahead of travel (radians). */
  headYaw: number
  /** Current manoeuvre state. */
  state: SurferState
  /** Seconds spent in the current state. */
  stateTime: number
}

// ── Wave configuration ────────────────────────────────────────────────────────

export interface WaveConfig {
  /** Wave height at peak (world units). */
  height: number
  /** Total width of the wave along shore (world units). */
  width: number
  /** World-Z centre of the break zone. */
  centerZ: number
  /** Duration of one full wave cycle (seconds). */
  cycleTime: number
  /** Time for the peel to travel the full wave width (seconds). */
  peelDuration: number
}

// ── Wave sample (used by SurferController to read wave state at a point) ──────

export interface WaveSample {
  /** World-space position on the wave face at the surfer's lateral position. */
  position: THREE.Vector3
  /** Surface normal at that point. */
  normal: THREE.Vector3
  /** Local break phase 0–1 at this lateral position. */
  breakPhase: number
  /** How steep the face is (0 = flat swell, 1 = vertical face). */
  steepness: number
}

// ── Keyboard input ────────────────────────────────────────────────────────────

export interface KeyboardState {
  left: boolean
  right: boolean
  up: boolean
  down: boolean
}
