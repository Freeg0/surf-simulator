/**
 * Surfer state machine.
 *
 * Governs transitions between surfing maneuvers based on:
 *   - user input (lateral / vertical)
 *   - position on the wave face (faceHeight, steepness)
 *   - current velocity and direction
 *
 * Each state produces target pose parameters that the SurferRig
 * interpolates toward, creating believable body mechanics.
 */

import type { SurferState, SurferPose, InputState, WaveSample } from './types';

/** Minimum time (seconds) to hold a state before transition */
const STATE_MIN_DURATION: Record<SurferState, number> = {
  trim: 0.3,
  drive: 0.4,
  bottomTurn: 0.5,
  topTurn: 0.5,
  cutback: 0.7,
  rebound: 0.4,
  pump: 0.3,
};

/** Target pose for each state. Blended toward over time. */
const STATE_POSES: Record<SurferState, SurferPose> = {
  trim: {
    kneeBend: 0.35,
    torsoRotation: 0.0,
    headLead: 0.1,
    shoulderDrop: 0.0,
    railTilt: 0.0,
    weightShift: 0.1, // slightly forward
    compression: 0.0,
  },
  drive: {
    kneeBend: 0.45,
    torsoRotation: 0.15,
    headLead: 0.2,
    shoulderDrop: 0.1,
    railTilt: 0.15,
    weightShift: 0.3,
    compression: 0.15,
  },
  bottomTurn: {
    kneeBend: 0.7,
    torsoRotation: 0.5,
    headLead: 0.6,
    shoulderDrop: 0.35,
    railTilt: -0.6,  // toeside rail
    weightShift: -0.2, // back foot pressure
    compression: 0.5,
  },
  topTurn: {
    kneeBend: 0.5,
    torsoRotation: -0.3,
    headLead: -0.4,
    shoulderDrop: -0.2,
    railTilt: 0.5,   // heelside rail
    weightShift: 0.4, // front foot
    compression: -0.2, // extending upward
  },
  cutback: {
    kneeBend: 0.6,
    torsoRotation: -0.6,
    headLead: -0.7,
    shoulderDrop: -0.3,
    railTilt: 0.7,   // heelside
    weightShift: -0.1,
    compression: 0.3,
  },
  rebound: {
    kneeBend: 0.55,
    torsoRotation: 0.3,
    headLead: 0.4,
    shoulderDrop: 0.2,
    railTilt: -0.4,
    weightShift: 0.0,
    compression: 0.1,
  },
  pump: {
    kneeBend: 0.4,
    torsoRotation: 0.05,
    headLead: 0.15,
    shoulderDrop: 0.05,
    railTilt: 0.0,
    weightShift: 0.0,
    compression: 0.0,  // will be overridden with oscillation
  },
};

export interface SurferMotionState {
  state: SurferState;
  stateTime: number;       // how long in current state
  pose: SurferPose;        // current interpolated pose
  lateralVelocity: number; // current X velocity
  verticalTarget: number;  // target face height 0–1
  travelDirection: number; // angle of travel relative to wave line
  pumpPhase: number;       // pump oscillation phase
}

export function createInitialMotionState(): SurferMotionState {
  return {
    state: 'trim',
    stateTime: 0,
    pose: { ...STATE_POSES.trim },
    lateralVelocity: 0,
    verticalTarget: 0.55,
    travelDirection: 0,
    pumpPhase: 0,
  };
}

/**
 * Update the surfer state machine.
 *
 * Returns the new motion state and target deltas for position.
 */
export function updateSurferState(
  current: SurferMotionState,
  input: InputState,
  waveSample: WaveSample,
  dt: number
): SurferMotionState {
  const next = { ...current };
  next.stateTime += dt;
  next.pose = { ...current.pose };

  // ─── State transitions ──────────────────────────────
  const canTransition = current.stateTime >= STATE_MIN_DURATION[current.state];
  const { faceHeight, steepness } = waveSample;
  const hasLateral = Math.abs(input.lateral) > 0.15;
  const hasVertical = Math.abs(input.vertical) > 0.15;

  if (canTransition) {
    const prevState = current.state;
    let nextState: SurferState = current.state;

    switch (current.state) {
      case 'trim':
        if (input.vertical < -0.3 && faceHeight > 0.3) {
          nextState = 'bottomTurn';
        } else if (input.vertical > 0.3 && faceHeight < 0.8) {
          nextState = 'topTurn';
        } else if (input.lateral < -0.3 && faceHeight > 0.4) {
          nextState = 'cutback';
        } else if (hasLateral && !hasVertical) {
          nextState = 'drive';
        } else if (!hasLateral && !hasVertical && steepness < 0.15) {
          nextState = 'pump';
        }
        break;

      case 'drive':
        if (input.vertical < -0.3) {
          nextState = 'bottomTurn';
        } else if (input.vertical > 0.3) {
          nextState = 'topTurn';
        } else if (!hasLateral) {
          nextState = 'trim';
        }
        break;

      case 'bottomTurn':
        if (faceHeight < 0.25 || input.vertical > 0) {
          // Reached bottom or releasing input — transition up
          nextState = faceHeight < 0.3 ? 'drive' : 'trim';
        }
        break;

      case 'topTurn':
        if (faceHeight > 0.85 || input.vertical < 0) {
          nextState = 'rebound';
        }
        break;

      case 'cutback':
        if (input.lateral > 0 || current.stateTime > 1.5) {
          nextState = 'rebound';
        }
        break;

      case 'rebound':
        if (current.stateTime > 0.6) {
          nextState = hasLateral ? 'drive' : 'trim';
        }
        break;

      case 'pump':
        if (hasLateral || hasVertical) {
          nextState = 'drive';
        }
        break;
    }

    if (nextState !== prevState) {
      next.state = nextState;
      next.stateTime = 0;
    }
  }

  // ─── Compute targets ───────────────────────────────

  // Vertical target (where on the wave face the surfer aims)
  const verticalInput = input.vertical;
  if (next.state === 'bottomTurn') {
    next.verticalTarget = lerp(next.verticalTarget, 0.15, 2.5 * dt);
  } else if (next.state === 'topTurn') {
    next.verticalTarget = lerp(next.verticalTarget, 0.9, 2.5 * dt);
  } else if (next.state === 'cutback') {
    next.verticalTarget = lerp(next.verticalTarget, 0.5, 1.5 * dt);
  } else {
    // Trim / drive / pump — aim for mid-face with subtle input influence
    const baseTarget = 0.55 + verticalInput * 0.25;
    next.verticalTarget = lerp(next.verticalTarget, baseTarget, 3 * dt);
  }

  // Lateral velocity (drives X movement along the wave)
  const lateralTarget = input.lateral * getLateralSpeedForState(next.state);
  next.lateralVelocity = lerp(next.lateralVelocity, lateralTarget, 4 * dt);

  // Travel direction — angle derived from lateral + vertical velocities
  const verticalSpeed =
    (next.verticalTarget - faceHeight) * 3;
  next.travelDirection = Math.atan2(verticalSpeed, next.lateralVelocity + 0.5);

  // ─── Pose interpolation ────────────────────────────
  const targetPose = STATE_POSES[next.state];
  const blendSpeed = 5; // how fast pose converges

  for (const key of Object.keys(targetPose) as (keyof SurferPose)[]) {
    next.pose[key] = lerp(current.pose[key], targetPose[key], blendSpeed * dt);
  }

  // Pump oscillation overlay
  if (next.state === 'pump') {
    next.pumpPhase += dt * 5; // pump frequency
    next.pose.compression = Math.sin(next.pumpPhase) * 0.3;
    next.pose.kneeBend = 0.35 + Math.sin(next.pumpPhase) * 0.15;
  }

  // In critical (steep) sections, add extra crouch
  if (steepness > 0.4) {
    next.pose.kneeBend = Math.min(0.85, next.pose.kneeBend + steepness * 0.2);
  }

  return next;
}

function getLateralSpeedForState(state: SurferState): number {
  switch (state) {
    case 'trim': return 0.6;
    case 'drive': return 1.0;
    case 'bottomTurn': return 0.4;
    case 'topTurn': return 0.3;
    case 'cutback': return -0.8; // moves back toward the curl
    case 'rebound': return 0.7;
    case 'pump': return 0.4;
    default: return 0.5;
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.min(t, 1);
}
