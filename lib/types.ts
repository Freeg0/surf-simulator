/**
 * Shared types for the surf scene.
 */

/** Gerstner wave component definition */
export interface GerstnerWave {
  /** Normalized propagation direction in XZ plane */
  direction: [number, number];
  /** Wave amplitude in scene units (meters) */
  amplitude: number;
  /** Wavenumber k = 2π / wavelength */
  wavelength: number;
  /** Gerstner steepness Q ∈ [0, 1]. 1 = cusp crests */
  steepness: number;
  /** Phase speed multiplier (artistic override of dispersion) */
  speed: number;
}

/** Surfer state machine states */
export type SurferState =
  | 'trim'
  | 'drive'
  | 'bottomTurn'
  | 'topTurn'
  | 'cutback'
  | 'rebound'
  | 'pump';

/** Surfer pose parameters for body mechanics */
export interface SurferPose {
  /** Knee bend 0–1 (0 = standing, 1 = deep crouch) */
  kneeBend: number;
  /** Torso rotation in radians (positive = toward wave face) */
  torsoRotation: number;
  /** Head/gaze lead angle in radians */
  headLead: number;
  /** Shoulder drop 0–1 (inner shoulder into turn) */
  shoulderDrop: number;
  /** Rail engagement -1 to 1 (negative = toeside, positive = heelside) */
  railTilt: number;
  /** Weight shift -1 to 1 (back foot to front foot) */
  weightShift: number;
  /** Vertical compression -1 to 1 (extension to compression) */
  compression: number;
}

/** Wave surface sample — returned by JS-side wave evaluation */
export interface WaveSample {
  /** Displaced world position */
  position: [number, number, number];
  /** Surface normal at this point */
  normal: [number, number, number];
  /** Foam intensity 0–1 */
  foam: number;
  /** Slope steepness 0–1 (used by surfer logic) */
  steepness: number;
  /** Height on the wave face, normalized 0 (trough) to 1 (crest) */
  faceHeight: number;
}

/** Scene timing state */
export interface WaveCycleState {
  /** Current cycle time 0–1 */
  phase: number;
  /** X position of the active breaking point */
  breakX: number;
  /** Whether a wave is actively breaking */
  isBreaking: boolean;
  /** Current wave set amplitude multiplier */
  setIntensity: number;
}

/** Input state from keyboard / mouse */
export interface InputState {
  /** Lateral input: -1 (toward beach/cutback) to +1 (toward shoulder) */
  lateral: number;
  /** Vertical input: -1 (bottom turn) to +1 (top turn / lip) */
  vertical: number;
  /** Raw pressed keys */
  keys: Set<string>;
}
