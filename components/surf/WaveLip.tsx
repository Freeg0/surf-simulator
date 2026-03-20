'use client';

/**
 * WaveLip — The curling lip of the breaking wave.
 *
 * A ribbon mesh that follows the wave crest with a parametric C-shaped
 * cross-section. Transitions from unbroken shoulder → barrel → whitewater.
 */

import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

import waveLipVertSource from '@/shaders/waveLip.vert.glsl';
import waveLipFragSource from '@/shaders/waveLip.frag.glsl';

import {
  WAVE_SET,
  SANDBAR_Z,
  BREAK_PEEL_START_X,
  BREAK_PEEL_END_X,
  WAVE_CYCLE_DURATION,
  WAVE_CYCLE_GAP,
  SUN_DIRECTION,
  SUN_COLOR,
  SUN_INTENSITY,
  AMBIENT_COLOR,
  SKY_COLOR_HORIZON,
} from '@/lib/waveConfig';

const RIBBON_SEGMENTS = 120;
const PROFILE_SEGMENTS = 16;

function lipProfile(t: number, curlAmount: number): [number, number] {
  const angle = t * Math.PI * (0.3 + curlAmount * 1.0);
  const radius = 0.4 + curlAmount * 0.6;
  const taper = 1 - t * t * 0.5;
  const y = Math.cos(angle) * radius * taper * curlAmount;
  const z =
    -Math.sin(angle) * radius * taper * curlAmount * 0.8 + t * 0.3;
  return [y, z];
}

export default function WaveLip() {
  const meshRef = useRef<THREE.Mesh>(null);

  const { geometry, posAttr, normalAttr, uvAttr } = useMemo(() => {
    const vertCount = (RIBBON_SEGMENTS + 1) * (PROFILE_SEGMENTS + 1);
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);

    const indices: number[] = [];
    for (let i = 0; i < RIBBON_SEGMENTS; i++) {
      for (let j = 0; j < PROFILE_SEGMENTS; j++) {
        const a = i * (PROFILE_SEGMENTS + 1) + j;
        const b = a + PROFILE_SEGMENTS + 1;
        indices.push(a, b, a + 1);
        indices.push(b, b + 1, a + 1);
      }
    }

    const geo = new THREE.BufferGeometry();
    const posAttribute = new THREE.BufferAttribute(positions, 3);
    posAttribute.setUsage(THREE.DynamicDrawUsage);
    const normalAttribute = new THREE.BufferAttribute(normals, 3);
    normalAttribute.setUsage(THREE.DynamicDrawUsage);
    const uvAttribute = new THREE.BufferAttribute(uvs, 2);
    uvAttribute.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('position', posAttribute);
    geo.setAttribute('normal', normalAttribute);
    geo.setAttribute('uv', uvAttribute);
    geo.setIndex(indices);

    return {
      geometry: geo,
      posAttr: posAttribute,
      normalAttr: normalAttribute,
      uvAttr: uvAttribute,
    };
  }, []);

  const uniforms = useMemo(
    () => ({
      uSunDir: { value: new THREE.Vector3(...SUN_DIRECTION).normalize() },
      uSunColor: { value: new THREE.Vector3(...SUN_COLOR) },
      uSunIntensity: { value: SUN_INTENSITY },
      uAmbientColor: { value: new THREE.Vector3(...AMBIENT_COLOR) },
      uSkyHorizon: { value: new THREE.Vector3(...SKY_COLOR_HORIZON) },
      uCameraPos: { value: new THREE.Vector3() },
    }),
    []
  );

  useFrame(({ clock, camera }) => {
    const t = clock.getElapsedTime();

    const totalCycle = WAVE_CYCLE_DURATION + WAVE_CYCLE_GAP;
    const cycleTime = ((t % totalCycle) + totalCycle) % totalCycle;
    const isBreaking = cycleTime < WAVE_CYCLE_DURATION;
    const peelPhase = isBreaking ? cycleTime / WAVE_CYCLE_DURATION : 0;
    const breakX =
      BREAK_PEEL_START_X +
      peelPhase * (BREAK_PEEL_END_X - BREAK_PEEL_START_X);

    const rampUp = Math.min(cycleTime / 3, 1);
    const intensity = isBreaking ? rampUp : 0;

    const positions = posAttr.array as Float32Array;
    const normals = normalAttr.array as Float32Array;
    const uvs = uvAttr.array as Float32Array;

    const mainWave = WAVE_SET[0];
    const mainK = (2 * Math.PI) / mainWave.wavelength;

    for (let i = 0; i <= RIBBON_SEGMENTS; i++) {
      const xi =
        BREAK_PEEL_START_X -
        10 +
        (i / RIBBON_SEGMENTS) *
          (BREAK_PEEL_END_X - BREAK_PEEL_START_X + 30);

      const distFromBreak = xi - breakX;
      let curl =
        Math.exp(-(((distFromBreak - 2) ** 2) / 80)) * intensity;

      if (distFromBreak > 5) {
        curl *= Math.max(0, 1 - (distFromBreak - 5) / 25);
      }
      if (distFromBreak < -5) {
        curl *= Math.max(0, 1 + (distFromBreak + 5) / 20);
      }
      curl = Math.max(0, Math.min(1, curl));

      const dir = mainWave.direction;
      const dirLen = Math.sqrt(dir[0] ** 2 + dir[1] ** 2);
      const dx = dir[0] / dirLen;
      const dz = dir[1] / dirLen;
      const crestZ = SANDBAR_Z + 1.5;

      const phase =
        mainK * (dx * xi + dz * crestZ) - mainWave.speed * t;
      const crestY =
        mainWave.amplitude *
        Math.sin(phase) *
        1.2 *
        Math.max(intensity, 0.3);

      for (let j = 0; j <= PROFILE_SEGMENTS; j++) {
        const profileT = j / PROFILE_SEGMENTS;
        const [py, pz] = lipProfile(profileT, curl);

        const idx = (i * (PROFILE_SEGMENTS + 1) + j) * 3;
        positions[idx] = xi;
        positions[idx + 1] = crestY + 1.2 + py;
        positions[idx + 2] = crestZ - pz;

        const angle =
          profileT * Math.PI * (0.3 + curl * 1.0);
        normals[idx] = 0;
        normals[idx + 1] = Math.cos(angle);
        normals[idx + 2] = Math.sin(angle);

        const uvIdx = (i * (PROFILE_SEGMENTS + 1) + j) * 2;
        uvs[uvIdx] = curl;
        uvs[uvIdx + 1] = profileT;
      }
    }

    posAttr.needsUpdate = true;
    normalAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
    geometry.computeBoundingSphere();

    uniforms.uCameraPos.value.copy(camera.position);
  });

  return (
    <mesh ref={meshRef} geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        vertexShader={waveLipVertSource}
        fragmentShader={waveLipFragSource}
        uniforms={uniforms}
        transparent
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}
