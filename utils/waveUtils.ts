// ─────────────────────────────────────────────────────────────────────────────
// utils/waveUtils.ts
// JavaScript mirror of the wave profile math defined in waveShader.ts.
//
// Used by SurferController to compute the surfer's world-space position and
// the local wave surface normal — so the board sits believably on the face.
//
// IMPORTANT: Any change to the profile functions in waveShader.ts must be
// reflected here to keep the surfer aligned with the rendered geometry.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three'
import {
  WAVE_WIDTH,
  WAVE_HEIGHT,
  WAVE_CENTER_Z,
  WAVE_CYCLE,
  WAVE_PEEL,
} from '../shaders/unifiedOceanShader'
import type { WaveSample } from '../types/surf'

// ── Break phase (mirrors waveShader.ts: computeBreakPhase) ───────────────────

/**
 * Returns the break phase (0–1) for a given normalised lateral position
 * and current time. Matches the GLSL implementation in waveShader.ts.
 *
 * u = 0: left shoulder (last to break)
 * u = 1: right peak   (first to break)
 */
export function computeBreakPhase(u: number, t: number): number {
  const localT = ((t % WAVE_CYCLE) + WAVE_CYCLE) % WAVE_CYCLE
  const tBreak = 2.0 + (1.0 - u) * WAVE_PEEL
  const tEnd   = tBreak + 2.4

  const rise  = smoothstepJS(tBreak - 0.4, tBreak + 0.3, localT)
  const decay = 1.0 - smoothstepJS(tEnd, tEnd + 0.8, localT)
  return rise * decay
}

// ── Profile functions (mirrors waveShader.ts: profileY / profileZ) ────────────

function profileY(v: number, bp: number, wH: number): number {
  if (v < 0.14) {
    const t = v / 0.14
    return -0.38 * wH + t * t * 0.38 * wH
  }
  if (v < 0.50) {
    const t = (v - 0.14) / 0.36
    return t * t * 0.62 * wH
  }
  if (v < 0.76) {
    const t = (v - 0.50) / 0.26
    return 0.62 * wH + t * 0.38 * wH
  }
  if (v < 0.88) {
    const t = (v - 0.76) / 0.12
    return wH * (1.0 + 0.04 * Math.sin(t * Math.PI))
  }
  const t = (v - 0.88) / 0.12
  return wH - t * t * 0.40 * wH * bp
}

function profileZ(v: number, bp: number, wH: number): number {
  if (v < 0.14) {
    const t = v / 0.14
    return -0.32 * wH * (1.0 - t)
  }
  if (v < 0.50) {
    const t = (v - 0.14) / 0.36
    return t * 0.08 * wH * bp
  }
  if (v < 0.76) {
    const t = (v - 0.50) / 0.26
    return -Math.sin(t * Math.PI) * 0.38 * wH * bp
  }
  if (v < 0.88) {
    const t = (v - 0.76) / 0.12
    return -0.08 * wH * bp * (1.0 - t)
  }
  const t = (v - 0.88) / 0.12
  return t * t * 1.6 * wH * bp
}

// ── World position on the wave face ──────────────────────────────────────────

function waveWorldPos(u: number, v: number, bp: number): THREE.Vector3 {
  let wH = WAVE_HEIGHT * (0.82 + 0.18 * Math.min(bp / 0.6, 1.0))
  const lateralTaper = 1.0 - 0.25 * (1.0 - u) * (1.0 - u)
  wH *= lateralTaper

  const x = (u - 0.5) * WAVE_WIDTH
  const y = profileY(v, bp, wH)
  const z = WAVE_CENTER_Z + profileZ(v, bp, wH)
  return new THREE.Vector3(x, y, z)
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Returns the break-front's normalised u position (0–1, right→left) at time t.
 * The surfer should stay just left (lower u) of this position.
 */
export function getBreakFrontU(t: number): number {
  const localT = ((t % WAVE_CYCLE) + WAVE_CYCLE) % WAVE_CYCLE
  // Peak (u=1) starts at tBreak = 2.0s, shoulder (u=0) at 2.0 + WAVE_PEEL
  // So the front at time localT is:
  const tSinceStart = Math.max(0, localT - 2.0)
  return Math.max(0, 1.0 - tSinceStart / WAVE_PEEL)
}

/**
 * Samples the wave surface at a given world-X position and time.
 * v is the "height on face" parameter (0=trough, 0.58=sweet spot mid-face).
 */
export function sampleWave(worldX: number, t: number, v = 0.58): WaveSample {
  const u  = (worldX / WAVE_WIDTH) + 0.5  // normalise to [0,1]
  const uC = Math.max(0.01, Math.min(0.99, u))
  const bp = computeBreakPhase(uC, t)

  const pos = waveWorldPos(uC, v, bp)

  // Compute normal via finite differences (matches shader approach)
  const eps  = 0.01
  const pu   = waveWorldPos(Math.min(0.99, uC + eps), v, computeBreakPhase(Math.min(0.99, uC + eps), t))
  const pv   = waveWorldPos(uC, Math.min(0.99, v + eps), bp)
  const T    = pu.clone().sub(pos).divideScalar(eps)
  const B    = pv.clone().sub(pos).divideScalar(eps)
  const N    = new THREE.Vector3().crossVectors(T, B).normalize()
  if (N.z < 0) N.negate() // always face toward camera

  const steepness = 1.0 - Math.abs(N.y) // 0=flat, 1=vertical face

  return { position: pos, normal: N, breakPhase: bp, steepness }
}

/**
 * Maps a lateral worldX position to a normalised break-wave UV u-coordinate.
 */
export function worldXToU(worldX: number): number {
  return Math.max(0, Math.min(1, worldX / WAVE_WIDTH + 0.5))
}

/**
 * Maps a normalised u-coordinate to world X.
 */
export function uToWorldX(u: number): number {
  return (u - 0.5) * WAVE_WIDTH
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function smoothstepJS(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}
