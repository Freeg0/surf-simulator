'use client';

/**
 * SurferController — The surfer's brain.
 *
 * Key improvements over the previous version:
 *
 * 1) BOARD-TO-WATER ATTACHMENT
 *    The board height is derived from the actual wave surface by sampling
 *    4 contact points (nose, tail, left rail, right rail) via sampleBoardPlane().
 *    This ensures the board sits ON the water — no floating.
 *
 * 2) ORIENTATION FROM WAVE NORMALS
 *    Pitch and roll come from the difference in wave height between
 *    nose/tail and left/right rail samples. This creates physically
 *    accurate board tilt that follows the wave shape.
 *
 * 3) SURFER-TO-WATER INTERACTION
 *    Speed and turn rate are written to the shared surferInteractionRef
 *    so the ocean shader can generate wake foam, rail spray, and
 *    disturbed water behind the board.
 */

import { useRef, useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { InputState } from '@/lib/types';
import {
  SURFER_INITIAL_X,
  SURFER_CARVE_SPEED,
  SURFER_BOARD_LENGTH,
  SURFER_BOARD_WIDTH,
  SANDBAR_Z,
} from '@/lib/waveConfig';
import {
  evaluateWaves,
  sampleBoardPlane,
  getWaveCycle,
  damp,
  dampAngle,
} from '@/lib/waveMath';
import {
  createInitialMotionState,
  updateSurferState,
  type SurferMotionState,
} from '@/lib/surferStates';
import { surferInteractionRef } from './OceanSurface';

// ─── Geometry builders ───────────────────────────────────

const SUIT = 0x1a1a2e;
const SKIN = 0xd4a574;

function makeLimb(w: number, h: number, d: number, color: number): THREE.Mesh {
  const r = Math.min(w, d) / 2;
  const geo = new THREE.CapsuleGeometry(r, Math.max(0.01, h - r * 2), 4, 8);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  return new THREE.Mesh(geo, mat);
}

function makeBoard(): THREE.Mesh {
  const geo = new THREE.BoxGeometry(
    SURFER_BOARD_WIDTH,
    0.06,
    SURFER_BOARD_LENGTH,
    4,
    1,
    10
  );
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const nz = z / (SURFER_BOARD_LENGTH / 2);
    pos.setX(i, pos.getX(i) * (1 - Math.pow(Math.abs(nz), 3) * 0.55));
    pos.setY(i, pos.getY(i) + Math.pow(Math.abs(nz), 2.5) * 0.08);
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      color: 0xf0f0e8,
      roughness: 0.25,
      metalness: 0.02,
    })
  );
}

interface Skeleton {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Mesh;
  upperArmL: THREE.Group;
  lowerArmL: THREE.Group;
  upperArmR: THREE.Group;
  lowerArmR: THREE.Group;
  upperLegL: THREE.Group;
  lowerLegL: THREE.Group;
  upperLegR: THREE.Group;
  lowerLegR: THREE.Group;
}

function buildSkeleton(): Skeleton {
  const root = new THREE.Group();

  root.add(makeBoard());
  const finGeo = new THREE.BoxGeometry(0.01, 0.08, 0.1);
  const finMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
  for (const x of [0, 0.1, -0.1]) {
    const fin = new THREE.Mesh(finGeo, finMat);
    fin.position.set(
      x,
      -0.06,
      -SURFER_BOARD_LENGTH * (x === 0 ? 0.35 : 0.38)
    );
    root.add(fin);
  }

  const hips = new THREE.Group();
  hips.position.set(0, 0.55, 0);
  hips.add(makeLimb(0.24, 0.1, 0.16, SUIT));
  root.add(hips);

  const upperLegL = new THREE.Group();
  upperLegL.position.set(-0.07, -0.06, -0.12);
  const ulml = makeLimb(0.09, 0.28, 0.09, SUIT);
  ulml.position.y = -0.14;
  upperLegL.add(ulml);
  const lowerLegL = new THREE.Group();
  lowerLegL.position.set(0, -0.28, 0);
  const llml = makeLimb(0.07, 0.26, 0.07, SUIT);
  llml.position.y = -0.13;
  lowerLegL.add(llml);
  upperLegL.add(lowerLegL);
  hips.add(upperLegL);

  const upperLegR = new THREE.Group();
  upperLegR.position.set(0.07, -0.06, 0.18);
  const ulmr = makeLimb(0.09, 0.28, 0.09, SUIT);
  ulmr.position.y = -0.14;
  upperLegR.add(ulmr);
  const lowerLegR = new THREE.Group();
  lowerLegR.position.set(0, -0.28, 0);
  const llmr = makeLimb(0.07, 0.26, 0.07, SUIT);
  llmr.position.y = -0.13;
  lowerLegR.add(llmr);
  upperLegR.add(lowerLegR);
  hips.add(upperLegR);

  const torso = new THREE.Group();
  torso.position.set(0, 0.06, 0);
  const torsoMesh = makeLimb(0.26, 0.36, 0.16, SUIT);
  torsoMesh.position.y = 0.18;
  torso.add(torsoMesh);
  hips.add(torso);

  const head = makeLimb(0.13, 0.12, 0.14, SKIN);
  head.position.set(0, 0.46, 0.02);
  torso.add(head);

  const upperArmL = new THREE.Group();
  upperArmL.position.set(-0.18, 0.32, 0);
  const uaml = makeLimb(0.06, 0.2, 0.06, SUIT);
  uaml.position.y = -0.1;
  upperArmL.add(uaml);
  const lowerArmL = new THREE.Group();
  lowerArmL.position.set(0, -0.2, 0);
  const laml = makeLimb(0.05, 0.18, 0.05, SUIT);
  laml.position.y = -0.09;
  lowerArmL.add(laml);
  const handL = makeLimb(0.04, 0.06, 0.03, SKIN);
  handL.position.y = -0.2;
  lowerArmL.add(handL);
  upperArmL.add(lowerArmL);
  torso.add(upperArmL);

  const upperArmR = new THREE.Group();
  upperArmR.position.set(0.18, 0.32, 0);
  const uamr = makeLimb(0.06, 0.2, 0.06, SUIT);
  uamr.position.y = -0.1;
  upperArmR.add(uamr);
  const lowerArmR = new THREE.Group();
  lowerArmR.position.set(0, -0.2, 0);
  const lamr = makeLimb(0.05, 0.18, 0.05, SUIT);
  lamr.position.y = -0.09;
  lowerArmR.add(lamr);
  const handR = makeLimb(0.04, 0.06, 0.03, SKIN);
  handR.position.y = -0.2;
  lowerArmR.add(handR);
  upperArmR.add(lowerArmR);
  torso.add(upperArmR);

  return {
    root,
    hips,
    torso,
    head,
    upperArmL,
    lowerArmL,
    upperArmR,
    lowerArmR,
    upperLegL,
    lowerLegL,
    upperLegR,
    lowerLegR,
  };
}

// ─── Input ───────────────────────────────────────────────

function useInput(): React.RefObject<InputState> {
  const input = useRef<InputState>({
    lateral: 0,
    vertical: 0,
    keys: new Set(),
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      input.current.keys.add(e.key);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      input.current.keys.delete(e.key);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  return input;
}

function readAxes(keys: Set<string>) {
  let lat = 0,
    vert = 0;
  if (keys.has('ArrowRight') || keys.has('d') || keys.has('D')) lat += 1;
  if (keys.has('ArrowLeft') || keys.has('a') || keys.has('A')) lat -= 1;
  if (keys.has('ArrowUp') || keys.has('w') || keys.has('W')) vert += 1;
  if (keys.has('ArrowDown') || keys.has('s') || keys.has('S')) vert -= 1;
  return { lateral: lat, vertical: vert };
}

// ─── Component ───────────────────────────────────────────

export default function SurferController() {
  const inputRef = useInput();
  const skeleton = useMemo(() => buildSkeleton(), []);
  const groupRef = useRef<THREE.Group>(null);

  // Mutable motion state
  const surferX = useRef(SURFER_INITIAL_X);
  const surferZ = useRef(SANDBAR_Z + 1.5);
  const surferY = useRef(1.5);
  const motionState = useRef<SurferMotionState>(createInitialMotionState());
  const smoothFacing = useRef(Math.PI / 2);
  const smoothPitch = useRef(0);
  const smoothRoll = useRef(0);
  const smoothLateral = useRef(0);
  const smoothVertical = useRef(0);
  const prevX = useRef(SURFER_INITIAL_X);
  const prevZ = useRef(SANDBAR_Z + 1.5);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = performance.now() / 1000;

    // Smooth input
    const raw = readAxes(inputRef.current.keys);
    smoothLateral.current = damp(smoothLateral.current, raw.lateral, 8, dt);
    smoothVertical.current = damp(smoothVertical.current, raw.vertical, 8, dt);

    const input: InputState = {
      lateral: smoothLateral.current,
      vertical: smoothVertical.current,
      keys: inputRef.current.keys,
    };

    // Wave cycle
    const cycle = getWaveCycle(t);

    // Evaluate wave at current position (for state machine input)
    const sample = evaluateWaves(
      surferX.current,
      surferZ.current,
      t,
      cycle
    );

    // State machine
    const newState = updateSurferState(
      motionState.current,
      input,
      sample,
      dt
    );
    motionState.current = newState;

    // ── Position update ──

    // Lateral: carve along the wave + pocket pull
    const pocketPull = (cycle.breakX + 5 - surferX.current) * 0.3;
    const lateralDrive =
      newState.lateralVelocity * SURFER_CARVE_SPEED + pocketPull;
    surferX.current += lateralDrive * dt;
    surferX.current = Math.max(
      cycle.breakX - 25,
      Math.min(cycle.breakX + 30, surferX.current)
    );

    // Vertical: face height → Z position
    const faceZRange = 6;
    const targetZ =
      SANDBAR_Z - faceZRange / 2 + newState.verticalTarget * faceZRange;
    surferZ.current = damp(surferZ.current, targetZ, 4, dt);

    // ── 3-POINT BOARD SAMPLING ──
    // Sample the wave at nose, tail, and rails to derive board plane.
    // This is what makes the surfer sit ON the water.
    const boardPlane = sampleBoardPlane(
      surferX.current,
      surferZ.current,
      smoothFacing.current,
      SURFER_BOARD_LENGTH,
      SURFER_BOARD_WIDTH,
      t,
      cycle
    );

    // Board height directly from the wave surface (no offset — board touches water)
    surferY.current = damp(surferY.current, boardPlane.y, 18, dt);

    // Pitch and roll from the wave shape at the contact points.
    // We add the pose rail tilt ON TOP of the wave-derived roll.
    const wavePitch = boardPlane.pitch;
    const waveRoll = boardPlane.roll;

    // Target pitch = wave surface pitch + slight adjustment from compression
    const targetPitch = wavePitch;
    smoothPitch.current = dampAngle(
      smoothPitch.current,
      targetPitch,
      10,
      dt
    );

    // Target roll = wave surface roll + rail engagement from carving
    const targetRoll = waveRoll + newState.pose.railTilt * 0.35;
    smoothRoll.current = dampAngle(
      smoothRoll.current,
      targetRoll,
      10,
      dt
    );

    // Facing: along +X (down the line) with carve influence
    const targetFacing =
      Math.PI / 2 +
      newState.travelDirection * 0.3 +
      newState.pose.torsoRotation * 0.15;
    smoothFacing.current = dampAngle(
      smoothFacing.current,
      targetFacing,
      5,
      dt
    );

    // ── Compute speed & turn rate for water interaction ──
    const speedX = (surferX.current - prevX.current) / Math.max(dt, 0.001);
    const speedZ = (surferZ.current - prevZ.current) / Math.max(dt, 0.001);
    const speed = Math.sqrt(speedX * speedX + speedZ * speedZ);
    const turnRate = Math.abs(newState.pose.railTilt);

    prevX.current = surferX.current;
    prevZ.current = surferZ.current;

    // Write to shared interaction ref (read by ocean shader)
    surferInteractionRef.position.set(
      surferX.current,
      surferY.current,
      surferZ.current
    );
    surferInteractionRef.speed = Math.min(speed, 15);
    surferInteractionRef.turnRate = turnRate;

    // ── Apply to group ──
    if (groupRef.current) {
      groupRef.current.position.set(
        surferX.current,
        surferY.current,
        surferZ.current
      );
    }

    // ── Skeleton animation ──
    const {
      root,
      hips,
      torso,
      head,
      upperArmL,
      lowerArmL,
      upperArmR,
      lowerArmR,
      upperLegL,
      lowerLegL,
      upperLegR,
      lowerLegR,
    } = skeleton;

    root.rotation.set(
      smoothPitch.current,
      smoothFacing.current,
      smoothRoll.current
    );

    const {
      kneeBend,
      torsoRotation,
      headLead,
      shoulderDrop,
      railTilt,
      weightShift,
      compression,
    } = newState.pose;

    const stanceY =
      0.55 - kneeBend * 0.22 - Math.max(compression, 0) * 0.06;
    hips.position.y = stanceY;
    hips.position.z = weightShift * 0.06;
    hips.rotation.set(0, torsoRotation * 0.25, railTilt * 0.08);

    torso.rotation.set(
      -Math.max(compression, 0) * 0.12,
      torsoRotation * 0.6,
      shoulderDrop * 0.12
    );

    head.rotation.set(0, headLead * 0.8, shoulderDrop * 0.06);

    const legAngle = kneeBend * 0.7;
    const kneeAngle = kneeBend * 1.1;
    upperLegL.rotation.set(-legAngle * 1.1, 0, 0.04);
    lowerLegL.rotation.set(kneeAngle * 1.2, 0, 0);
    upperLegR.rotation.set(-legAngle * 0.85, 0, -0.04);
    lowerLegR.rotation.set(kneeAngle * 0.9, 0, 0);

    upperArmL.rotation.set(
      -0.1 - compression * 0.2,
      torsoRotation * 0.2,
      -1.1 + shoulderDrop * 0.35
    );
    lowerArmL.rotation.set(-0.25 - compression * 0.2, 0, 0);
    upperArmR.rotation.set(
      -0.1 - compression * 0.2,
      torsoRotation * 0.2,
      1.1 - shoulderDrop * 0.35
    );
    lowerArmR.rotation.set(-0.25 - compression * 0.2, 0, 0);
  });

  return (
    <group ref={groupRef}>
      <primitive object={skeleton.root} />
    </group>
  );
}
