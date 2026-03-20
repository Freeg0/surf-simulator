/**
 * JavaScript-side Gerstner wave evaluation.
 *
 * MUST mirror the GPU vertex shader logic exactly so the surfer sits
 * on the actual water surface. Any divergence between this and
 * ocean.vert.glsl will cause the surfer to float or sink.
 *
 * For surfer positioning we sample multiple points (nose, tail, rail)
 * to derive board pitch, roll, and height from the wave surface.
 */

import type { GerstnerWave, WaveSample, WaveCycleState } from './types';
import {
  WAVE_SET,
  DEPTH_BASE_SLOPE,
  SHORE_Z,
  SANDBAR_Z,
  SANDBAR_WIDTH,
  SANDBAR_HEIGHT,
  BREAK_ZONE_Z_MIN,
  BREAK_ZONE_Z_MAX,
  BREAK_STEEPNESS_BOOST,
  WAVE_CYCLE_DURATION,
  WAVE_CYCLE_GAP,
  BREAK_PEEL_START_X,
  BREAK_PEEL_END_X,
} from './waveConfig';

// ─── Bathymetry ───────────────────────────────────────────

export function getDepth(z: number): number {
  const baseDepth = DEPTH_BASE_SLOPE * (SHORE_Z - z);
  const barFactor = Math.exp(
    -((z - SANDBAR_Z) ** 2) / (2 * SANDBAR_WIDTH * SANDBAR_WIDTH)
  );
  const sandbar = SANDBAR_HEIGHT * barFactor;
  return Math.max(0.05, baseDepth - sandbar);
}

export function shoalFactor(depth: number): number {
  const deepRef = 8.0;
  return Math.pow(deepRef / Math.max(depth, 0.3), 0.25);
}

// ─── Wave cycle timing ───────────────────────────────────

export function getWaveCycle(time: number): WaveCycleState {
  const totalCycle = WAVE_CYCLE_DURATION + WAVE_CYCLE_GAP;
  const cycleTime = ((time % totalCycle) + totalCycle) % totalCycle;
  const isBreaking = cycleTime < WAVE_CYCLE_DURATION;
  const peelPhase = isBreaking ? cycleTime / WAVE_CYCLE_DURATION : 0;
  const breakX =
    BREAK_PEEL_START_X + peelPhase * (BREAK_PEEL_END_X - BREAK_PEEL_START_X);
  const rampUp = Math.min(cycleTime / 3, 1);
  const rampDown = isBreaking
    ? 1
    : 1 - Math.min((cycleTime - WAVE_CYCLE_DURATION) / WAVE_CYCLE_GAP, 1);
  const setIntensity = rampUp * rampDown;
  return { phase: peelPhase, breakX, isBreaking, setIntensity };
}

// ─── Gerstner evaluation ─────────────────────────────────

/**
 * Evaluate the combined Gerstner wave surface at a world-space XZ point.
 * This mirrors ocean.vert.glsl exactly, including:
 *   - Gerstner displacement
 *   - Shoaling
 *   - Breaking zone steepness boost
 *   - Crest pitching deformation
 *   - Shore dampening
 */
export function evaluateWaves(
  x: number,
  z: number,
  time: number,
  cycle: WaveCycleState
): WaveSample {
  const depth = getDepth(z);
  const shoal = shoalFactor(depth);

  // Breaking zone factors — match the shader exactly
  const breakZoneFactor =
    smoothstep(BREAK_ZONE_Z_MIN - 4, BREAK_ZONE_Z_MIN, z) *
    (1 - smoothstep(BREAK_ZONE_Z_MAX - 2, BREAK_ZONE_Z_MAX, z));

  const peelFactor = cycle.isBreaking
    ? smoothstep(cycle.breakX - 18, cycle.breakX - 4, x) *
      (1 - smoothstep(cycle.breakX + 22, cycle.breakX + 38, x))
    : 0;

  const breakFactor = breakZoneFactor * peelFactor * cycle.setIntensity;

  let dx = 0, dy = 0, dz = 0;
  let nx = 0, ny = 0, nz = 0;

  for (const wave of WAVE_SET) {
    const dirLen = Math.sqrt(wave.direction[0] ** 2 + wave.direction[1] ** 2);
    const ddx = wave.direction[0] / dirLen;
    const ddz = wave.direction[1] / dirLen;

    const k = (2 * Math.PI) / wave.wavelength;
    const amp = wave.amplitude * shoal * (1 + breakFactor * 0.6);
    const steep = Math.min(
      wave.steepness + breakFactor * BREAK_STEEPNESS_BOOST,
      0.92
    );

    const phase = k * (ddx * x + ddz * z) - wave.speed * time;
    const s = Math.sin(phase);
    const c = Math.cos(phase);

    dx -= steep * amp * ddx * c;
    dy += amp * s;
    dz -= steep * amp * ddz * c;

    const wa = k * amp;
    nx -= ddx * wa * c;
    ny -= steep * wa * s;
    nz -= ddz * wa * c;
  }

  ny = 1.0 + ny;

  // Normalize normal
  const nLen = Math.sqrt(nx * nx + ny * ny + nz * nz);
  nx /= nLen;
  ny /= nLen;
  nz /= nLen;

  // ── Breaking deformation: crest pitching forward ──
  // This MUST match the shader's if(breakFactor > 0.1) block
  if (breakFactor > 0.1) {
    const crestProximity = smoothstep(0.3, 0.9, (dy + 2.0) / 4.0);
    const forwardPush = breakFactor * crestProximity * 1.8;
    dz += forwardPush;
    dy += breakFactor * crestProximity * 0.4;
  }

  // Shore dampening
  const shoreDamp = 1 - smoothstep(SHORE_Z - 3.0, SHORE_Z, z);
  dx *= shoreDamp;
  dy *= shoreDamp;
  dz *= shoreDamp;

  // Foam
  const surfaceSteepness = 1 - ny;
  const foam = Math.min(
    1,
    smoothstep(0.3, 0.7, surfaceSteepness) * 0.5 +
      breakFactor * smoothstep(0.15, 0.4, surfaceSteepness) * 0.8
  );

  const maxAmp = WAVE_SET.reduce((sum, w) => sum + w.amplitude, 0) * shoal;
  const faceHeight = (dy + maxAmp) / (2 * maxAmp);

  return {
    position: [x + dx, dy, z + dz],
    normal: [nx, ny, nz],
    foam,
    steepness: surfaceSteepness,
    faceHeight: Math.max(0, Math.min(1, faceHeight)),
  };
}

/**
 * Sample the wave at 3 board contact points to compute a stable
 * board plane (position + pitch + roll). This is the key to making
 * the surfer sit ON the water instead of floating above it.
 *
 * Points: nose (front), tail (back), rail (side).
 * We solve for center height, pitch (nose-to-tail slope), and
 * roll (rail-to-rail slope).
 */
export function sampleBoardPlane(
  cx: number,
  cz: number,
  facing: number,
  boardLength: number,
  boardWidth: number,
  time: number,
  cycle: WaveCycleState
): {
  y: number;
  pitch: number;
  roll: number;
  normal: [number, number, number];
  sample: WaveSample;
} {
  // Board forward direction from facing angle
  const fwdX = Math.cos(facing);
  const fwdZ = Math.sin(facing);
  // Board right direction (perpendicular)
  const rightX = -fwdZ;
  const rightZ = fwdX;

  const halfLen = boardLength * 0.45; // slightly less than full half for stability
  const halfWid = boardWidth * 0.4;

  // Sample nose, tail, left rail, right rail
  const nose = evaluateWaves(
    cx + fwdX * halfLen,
    cz + fwdZ * halfLen,
    time,
    cycle
  );
  const tail = evaluateWaves(
    cx - fwdX * halfLen,
    cz - fwdZ * halfLen,
    time,
    cycle
  );
  const railL = evaluateWaves(
    cx + rightX * halfWid,
    cz + rightZ * halfWid,
    time,
    cycle
  );
  const railR = evaluateWaves(
    cx - rightX * halfWid,
    cz - rightZ * halfWid,
    time,
    cycle
  );

  // Center sample for steepness/foam data
  const center = evaluateWaves(cx, cz, time, cycle);

  // Board height = average of 4 contact points
  const y =
    (nose.position[1] + tail.position[1] + railL.position[1] + railR.position[1]) /
    4;

  // Pitch: angle from tail to nose height difference
  const pitchDy = nose.position[1] - tail.position[1];
  const pitch = Math.atan2(pitchDy, boardLength * 0.9);

  // Roll: angle from left rail to right rail
  const rollDy = railR.position[1] - railL.position[1];
  const roll = Math.atan2(rollDy, boardWidth * 0.8);

  // Average normal from all samples
  const avgNx =
    (nose.normal[0] + tail.normal[0] + railL.normal[0] + railR.normal[0]) / 4;
  const avgNy =
    (nose.normal[1] + tail.normal[1] + railL.normal[1] + railR.normal[1]) / 4;
  const avgNz =
    (nose.normal[2] + tail.normal[2] + railL.normal[2] + railR.normal[2]) / 4;
  const nl = Math.sqrt(avgNx ** 2 + avgNy ** 2 + avgNz ** 2);

  return {
    y,
    pitch,
    roll,
    normal: [avgNx / nl, avgNy / nl, avgNz / nl],
    sample: center,
  };
}

// ─── Utility ──────────────────────────────────────────────

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function damp(
  current: number,
  target: number,
  lambda: number,
  dt: number
): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function dampAngle(
  current: number,
  target: number,
  lambda: number,
  dt: number
): number {
  let delta = target - current;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  return current + delta * (1 - Math.exp(-lambda * dt));
}
