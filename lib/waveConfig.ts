/**
 * Scene constants and wave configuration.
 *
 * All spatial units are in meters. The coordinate system:
 *   +X = along the beach (right when facing ocean)
 *   +Y = up
 *   +Z = toward beach (away from ocean)
 *
 * Waves propagate in roughly +Z direction (toward shore).
 */

import type { GerstnerWave } from './types';

// ─── Camera ───────────────────────────────────────────────
// Raised and tilted downward for better wave-layer readability.
// Still feels beach-level but reveals swell lines behind the hero wave.
export const CAMERA_POSITION: [number, number, number] = [0, 5.5, 30];
export const CAMERA_TARGET: [number, number, number] = [3, -0.5, -10];
export const CAMERA_FOV = 52;

// ─── Ocean geometry ───────────────────────────────────────
export const OCEAN_WIDTH = 300;       // X extent
export const OCEAN_DEPTH = 220;       // Z extent
export const OCEAN_CENTER_Z = -80;    // center of the plane in Z
export const OCEAN_SEGMENTS_X = 384;
export const OCEAN_SEGMENTS_Z = 256;

// ─── Beach ────────────────────────────────────────────────
export const BEACH_Z_START = 14;      // where dry sand begins
export const SHORE_Z = 12;            // shoreline
export const WET_SAND_WIDTH = 4;      // wet sand band width

// ─── Bathymetry ───────────────────────────────────────────
/**
 * Simplified depth model:
 *   depth(z) = baseSlope * (SHORE_Z - z) + sandbarBump(z)
 * Positive depth = underwater. At z > SHORE_Z, depth = 0 (beach).
 */
export const DEPTH_BASE_SLOPE = 0.08;     // gentle slope
export const SANDBAR_Z = 2.0;             // Z position of sandbar peak
export const SANDBAR_WIDTH = 6.0;         // Gaussian width
export const SANDBAR_HEIGHT = 0.7;        // how much the bar raises the floor

// ─── Wave breaking ────────────────────────────────────────
export const BREAK_ZONE_Z_MIN = -2;       // where breaking starts in Z
export const BREAK_ZONE_Z_MAX = 8;        // where whitewater dissipates
export const BREAK_PEEL_SPEED = 8.0;      // m/s, how fast the break peels along X
export const BREAK_PEEL_START_X = -40;    // X where break starts each cycle
export const BREAK_PEEL_END_X = 50;       // X where break finishes
export const WAVE_CYCLE_DURATION = 18;    // seconds for one full peel
export const WAVE_CYCLE_GAP = 6;          // calm seconds between waves
export const BREAK_STEEPNESS_BOOST = 0.6; // added steepness in breaking zone

// ─── Gerstner wave set ────────────────────────────────────
/** Primary swell waves + detail chop. Direction is (dx, dz) normalized. */
export const WAVE_SET: GerstnerWave[] = [
  // Main ground swell — dominant undulation
  {
    direction: [0.03, 1.0],
    amplitude: 1.6,
    wavelength: 72,
    steepness: 0.45,
    speed: 2.2,
  },
  // Secondary swell — slightly angled, shorter period
  {
    direction: [-0.12, 0.99],
    amplitude: 0.7,
    wavelength: 50,
    steepness: 0.35,
    speed: 1.8,
  },
  // Third harmonic — adds asymmetry to wave profiles
  {
    direction: [0.08, 1.0],
    amplitude: 0.35,
    wavelength: 34,
    steepness: 0.3,
    speed: 1.5,
  },
  // Medium chop — cross swell texture
  {
    direction: [0.3, 0.95],
    amplitude: 0.12,
    wavelength: 15,
    steepness: 0.2,
    speed: 1.0,
  },
  // Small cross chop
  {
    direction: [-0.25, 0.97],
    amplitude: 0.07,
    wavelength: 9,
    steepness: 0.15,
    speed: 0.8,
  },
  // Fine surface detail
  {
    direction: [0.15, 0.99],
    amplitude: 0.03,
    wavelength: 4.5,
    steepness: 0.1,
    speed: 0.5,
  },
];

// ─── Surfer ───────────────────────────────────────────────
export const SURFER_INITIAL_X = 5;        // starting X on the wave
export const SURFER_TARGET_FACE_HEIGHT = 0.55; // default position on wave face (0=trough, 1=lip)
export const SURFER_BOARD_LENGTH = 1.85;  // shortboard ~6'1"
export const SURFER_BOARD_WIDTH = 0.48;
export const SURFER_MOVE_DAMPING = 0.06;  // spring smoothing factor
export const SURFER_CARVE_SPEED = 6.0;    // lateral speed in m/s at full input
export const SURFER_VERTICAL_SPEED = 3.0; // vertical face traversal speed

// ─── Lighting ─────────────────────────────────────────────
/** Sun direction — low angle, golden hour, from the left */
export const SUN_DIRECTION: [number, number, number] = [-0.6, 0.25, -0.4];
export const SUN_COLOR: [number, number, number] = [1.0, 0.85, 0.6];
export const SUN_INTENSITY = 2.5;
export const AMBIENT_COLOR: [number, number, number] = [0.35, 0.5, 0.7];
export const AMBIENT_INTENSITY = 0.6;

// ─── Colors ───────────────────────────────────────────────
export const DEEP_WATER_COLOR: [number, number, number] = [0.01, 0.05, 0.12];
export const SHALLOW_WATER_COLOR: [number, number, number] = [0.02, 0.15, 0.18];
export const FOAM_COLOR: [number, number, number] = [0.9, 0.92, 0.88];
export const SKY_COLOR_HORIZON: [number, number, number] = [0.85, 0.65, 0.45];
export const SKY_COLOR_ZENITH: [number, number, number] = [0.25, 0.4, 0.7];
