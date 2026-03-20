'use client';

/**
 * SceneEnvironment — Lighting, sky, and atmosphere.
 */

import { useMemo } from 'react';
import * as THREE from 'three';

import skyVertSource from '@/shaders/sky.vert.glsl';
import skyFragSource from '@/shaders/sky.frag.glsl';

import {
  SUN_DIRECTION,
  SUN_COLOR,
  SUN_INTENSITY,
  AMBIENT_INTENSITY,
  SKY_COLOR_HORIZON,
  SKY_COLOR_ZENITH,
} from '@/lib/waveConfig';

function SkyDome() {
  const uniforms = useMemo(
    () => ({
      uHorizon: { value: new THREE.Vector3(...SKY_COLOR_HORIZON) },
      uZenith: { value: new THREE.Vector3(...SKY_COLOR_ZENITH) },
      uSunDir: { value: new THREE.Vector3(...SUN_DIRECTION).normalize() },
      uSunColor: { value: new THREE.Vector3(...SUN_COLOR) },
    }),
    []
  );

  return (
    <mesh>
      <sphereGeometry args={[500, 32, 16]} />
      <shaderMaterial
        vertexShader={skyVertSource}
        fragmentShader={skyFragSource}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
      />
    </mesh>
  );
}

export default function SceneEnvironment() {
  const sunDir = useMemo(
    () =>
      new THREE.Vector3(...SUN_DIRECTION).normalize().multiplyScalar(100),
    []
  );

  return (
    <>
      <SkyDome />

      <directionalLight
        position={[sunDir.x, sunDir.y, sunDir.z]}
        color={new THREE.Color(...SUN_COLOR)}
        intensity={SUN_INTENSITY}
      />

      <hemisphereLight
        color={new THREE.Color(0.5, 0.6, 0.8)}
        groundColor={new THREE.Color(0.6, 0.5, 0.35)}
        intensity={AMBIENT_INTENSITY}
      />

      <directionalLight
        position={[20, 5, -50]}
        color={new THREE.Color(0.4, 0.5, 0.6)}
        intensity={0.3}
      />

      <fog
        attach="fog"
        args={[
          new THREE.Color(...SKY_COLOR_HORIZON).multiplyScalar(0.8).getHex(),
          80,
          350,
        ]}
      />
    </>
  );
}
