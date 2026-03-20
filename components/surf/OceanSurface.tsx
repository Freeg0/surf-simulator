'use client';

/**
 * OceanSurface — The hero element of the scene.
 *
 * A large subdivided plane with custom Gerstner wave vertex shader and
 * physically-based ocean fragment shader. Foam is computed from multiple
 * distinct zones (crest, impact, whitewater, residual, surfer wake) rather
 * than a single scrolling mask.
 *
 * Surfer interaction uniforms (position, speed, turn rate) are passed in
 * so the ocean shader can generate board wake foam and rail spray.
 */

import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

import oceanVertSource from '@/shaders/ocean.vert.glsl';
import oceanFragSource from '@/shaders/ocean.frag.glsl';

import {
  OCEAN_WIDTH,
  OCEAN_DEPTH,
  OCEAN_CENTER_Z,
  OCEAN_SEGMENTS_X,
  OCEAN_SEGMENTS_Z,
  WAVE_SET,
  SUN_DIRECTION,
  SUN_COLOR,
  SUN_INTENSITY,
  AMBIENT_COLOR,
  AMBIENT_INTENSITY,
  DEEP_WATER_COLOR,
  SHALLOW_WATER_COLOR,
  FOAM_COLOR,
  SHORE_Z,
  DEPTH_BASE_SLOPE,
  SANDBAR_Z,
  SANDBAR_WIDTH,
  SANDBAR_HEIGHT,
  BREAK_ZONE_Z_MIN,
  BREAK_ZONE_Z_MAX,
  BREAK_STEEPNESS_BOOST,
  BREAK_PEEL_START_X,
  BREAK_PEEL_END_X,
  WAVE_CYCLE_DURATION,
  WAVE_CYCLE_GAP,
  SKY_COLOR_HORIZON,
  SKY_COLOR_ZENITH,
} from '@/lib/waveConfig';

// Shared ref for surfer interaction data (written by SurferController)
export const surferInteractionRef = {
  position: new THREE.Vector3(5, 1.5, 3.5),
  speed: 0,
  turnRate: 0,
};

export default function OceanSurface() {
  const materialRef = useRef<THREE.ShaderMaterial>(null);

  const { waveA, waveB } = useMemo(() => {
    const a: THREE.Vector4[] = [];
    const b: THREE.Vector4[] = [];
    for (const w of WAVE_SET) {
      const len = Math.sqrt(w.direction[0] ** 2 + w.direction[1] ** 2);
      a.push(
        new THREE.Vector4(
          w.direction[0] / len,
          w.direction[1] / len,
          w.amplitude,
          w.wavelength
        )
      );
      b.push(new THREE.Vector4(w.steepness, w.speed, 0, 0));
    }
    return { waveA: a, waveB: b };
  }, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBreakX: { value: BREAK_PEEL_START_X },
      uBreakActive: { value: 1.0 },
      uSetIntensity: { value: 1.0 },
      uWaveA: { value: waveA },
      uWaveB: { value: waveB },
      uShoreZ: { value: SHORE_Z },
      uDepthSlope: { value: DEPTH_BASE_SLOPE },
      uBarZ: { value: SANDBAR_Z },
      uBarWidth: { value: SANDBAR_WIDTH },
      uBarHeight: { value: SANDBAR_HEIGHT },
      uBreakZMin: { value: BREAK_ZONE_Z_MIN },
      uBreakZMax: { value: BREAK_ZONE_Z_MAX },
      uBreakSteepBoost: { value: BREAK_STEEPNESS_BOOST },
      uSunDir: { value: new THREE.Vector3(...SUN_DIRECTION).normalize() },
      uSunColor: { value: new THREE.Vector3(...SUN_COLOR) },
      uSunIntensity: { value: SUN_INTENSITY },
      uAmbientColor: { value: new THREE.Vector3(...AMBIENT_COLOR) },
      uAmbientIntensity: { value: AMBIENT_INTENSITY },
      uDeepColor: { value: new THREE.Vector3(...DEEP_WATER_COLOR) },
      uShallowColor: { value: new THREE.Vector3(...SHALLOW_WATER_COLOR) },
      uFoamColor: { value: new THREE.Vector3(...FOAM_COLOR) },
      uSkyHorizon: { value: new THREE.Vector3(...SKY_COLOR_HORIZON) },
      uSkyZenith: { value: new THREE.Vector3(...SKY_COLOR_ZENITH) },
      uCameraPos: { value: new THREE.Vector3() },
      // Surfer interaction
      uSurferPos: { value: new THREE.Vector3(5, 1.5, 3.5) },
      uSurferSpeed: { value: 0 },
      uSurferTurnRate: { value: 0 },
    }),
    [waveA, waveB]
  );

  useFrame(({ clock, camera }) => {
    const mat = materialRef.current;
    if (!mat) return;

    const t = clock.getElapsedTime();
    mat.uniforms.uTime.value = t;

    // Wave cycle
    const totalCycle = WAVE_CYCLE_DURATION + WAVE_CYCLE_GAP;
    const cycleTime = ((t % totalCycle) + totalCycle) % totalCycle;
    const isBreaking = cycleTime < WAVE_CYCLE_DURATION;
    const peelPhase = isBreaking ? cycleTime / WAVE_CYCLE_DURATION : 0;

    mat.uniforms.uBreakX.value =
      BREAK_PEEL_START_X + peelPhase * (BREAK_PEEL_END_X - BREAK_PEEL_START_X);
    mat.uniforms.uBreakActive.value = isBreaking ? 1.0 : 0.0;

    const rampUp = Math.min(cycleTime / 3, 1);
    const rampDown = isBreaking
      ? 1
      : 1 - Math.min((cycleTime - WAVE_CYCLE_DURATION) / WAVE_CYCLE_GAP, 1);
    mat.uniforms.uSetIntensity.value = rampUp * rampDown;

    mat.uniforms.uCameraPos.value.copy(camera.position);

    // Read surfer interaction data
    mat.uniforms.uSurferPos.value.copy(surferInteractionRef.position);
    mat.uniforms.uSurferSpeed.value = surferInteractionRef.speed;
    mat.uniforms.uSurferTurnRate.value = surferInteractionRef.turnRate;
  });

  const geometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(
      OCEAN_WIDTH,
      OCEAN_DEPTH,
      OCEAN_SEGMENTS_X,
      OCEAN_SEGMENTS_Z
    );
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, OCEAN_CENTER_Z);
    return geo;
  }, []);

  return (
    <mesh geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        ref={materialRef}
        vertexShader={oceanVertSource}
        fragmentShader={oceanFragSource}
        uniforms={uniforms}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}
