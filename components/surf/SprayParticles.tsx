'use client';

/**
 * SprayParticles — Sea spray at the lip of the breaking wave.
 *
 * ~200 point particles, fully shader-driven animation.
 */

import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

import sprayVertSource from '@/shaders/spray.vert.glsl';
import sprayFragSource from '@/shaders/spray.frag.glsl';

import {
  SANDBAR_Z,
  BREAK_PEEL_START_X,
  BREAK_PEEL_END_X,
  WAVE_CYCLE_DURATION,
  WAVE_CYCLE_GAP,
  SKY_COLOR_HORIZON,
} from '@/lib/waveConfig';

const PARTICLE_COUNT = 200;

export default function SprayParticles() {
  const materialRef = useRef<THREE.ShaderMaterial>(null);

  const { geometry, uniforms } = useMemo(() => {
    const life = new Float32Array(PARTICLE_COUNT);
    const seed = new Float32Array(PARTICLE_COUNT);
    const velocity = new Float32Array(PARTICLE_COUNT * 3);
    const positions = new Float32Array(PARTICLE_COUNT * 3);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      life[i] = Math.random();
      seed[i] = Math.random();
      velocity[i * 3] = (Math.random() - 0.5) * 2;
      velocity[i * 3 + 1] = 0.5 + Math.random() * 1.5;
      velocity[i * 3 + 2] = Math.random() * 1.5;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aVelocity', new THREE.BufferAttribute(velocity, 3));

    const u = {
      uTime: { value: 0 },
      uBreakX: { value: BREAK_PEEL_START_X },
      uBreakActive: { value: 1.0 },
      uBarZ: { value: SANDBAR_Z },
      uSkyColor: { value: new THREE.Vector3(...SKY_COLOR_HORIZON) },
    };

    return { geometry: geo, uniforms: u };
  }, []);

  useFrame(({ clock }) => {
    const mat = materialRef.current;
    if (!mat) return;

    const t = clock.getElapsedTime();
    mat.uniforms.uTime.value = t;

    const totalCycle = WAVE_CYCLE_DURATION + WAVE_CYCLE_GAP;
    const cycleTime = ((t % totalCycle) + totalCycle) % totalCycle;
    const isBreaking = cycleTime < WAVE_CYCLE_DURATION;
    const peelPhase = isBreaking ? cycleTime / WAVE_CYCLE_DURATION : 0;

    mat.uniforms.uBreakX.value =
      BREAK_PEEL_START_X +
      peelPhase * (BREAK_PEEL_END_X - BREAK_PEEL_START_X);
    mat.uniforms.uBreakActive.value = isBreaking ? 1.0 : 0.0;
  });

  return (
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        ref={materialRef}
        vertexShader={sprayVertSource}
        fragmentShader={sprayFragSource}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}
