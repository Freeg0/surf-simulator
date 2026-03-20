'use client';

/**
 * BeachGround — Sand plane with wet/dry zones and reflections.
 */

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

import beachVertSource from '@/shaders/beach.vert.glsl';
import beachFragSource from '@/shaders/beach.frag.glsl';

import {
  SHORE_Z,
  WET_SAND_WIDTH,
  SUN_DIRECTION,
  SUN_COLOR,
  SKY_COLOR_HORIZON,
} from '@/lib/waveConfig';

export default function BeachGround() {
  const materialRef = useRef<THREE.ShaderMaterial>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uShoreZ: { value: SHORE_Z },
      uWetWidth: { value: WET_SAND_WIDTH },
      uSunDir: { value: new THREE.Vector3(...SUN_DIRECTION).normalize() },
      uSunColor: { value: new THREE.Vector3(...SUN_COLOR) },
      uSkyHorizon: { value: new THREE.Vector3(...SKY_COLOR_HORIZON) },
      uCameraPos: { value: new THREE.Vector3() },
    }),
    []
  );

  useFrame(({ clock, camera }) => {
    if (materialRef.current) {
      materialRef.current.uniforms.uTime.value = clock.getElapsedTime();
      materialRef.current.uniforms.uCameraPos.value.copy(camera.position);
    }
  });

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 22]}>
      <planeGeometry args={[200, 30, 1, 1]} />
      <shaderMaterial
        ref={materialRef}
        vertexShader={beachVertSource}
        fragmentShader={beachFragSource}
        uniforms={uniforms}
      />
    </mesh>
  );
}
