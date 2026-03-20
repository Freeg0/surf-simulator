"use client";

/**
 * SurfHeroScene — Main scene composition.
 *
 * Camera is raised slightly and tilted downward compared to v1 to give
 * better readability of swell lines, the breaking wave, and the surfer
 * path — without losing the beach-level feeling.
 */

import { Suspense, useRef, useEffect, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { CAMERA_POSITION, CAMERA_TARGET, CAMERA_FOV } from "@/lib/waveConfig";

import OceanSurface from "./OceanSurface";
import WaveLip from "./WaveLip";
import SurferController from "./SurferController";
import BeachGround from "./BeachGround";
import SprayParticles from "./SprayParticles";
import SceneEnvironment from "./SceneEnvironment";

// ─── Camera ──────────────────────────────────────────────

function CinematicCamera({ enabled }: { enabled: boolean }) {
  const { camera } = useThree();

  useEffect(() => {
    camera.position.set(...CAMERA_POSITION);
    const cam = camera as THREE.PerspectiveCamera;
    cam.fov = CAMERA_FOV;
    cam.near = 0.5;
    cam.far = 600;
    cam.updateProjectionMatrix();
  }, [camera]);

  const basePos = useRef(new THREE.Vector3(...CAMERA_POSITION));
  const target = useRef(new THREE.Vector3(...CAMERA_TARGET));

  useFrame(({ clock }) => {
    if (!enabled) return;
    const t = clock.getElapsedTime();

    // Very subtle handheld drift — reduced amplitude for clarity
    const driftX = Math.sin(t * 0.1) * 0.1 + Math.sin(t * 0.06) * 0.05;
    const driftY = Math.sin(t * 0.08 + 1) * 0.04;
    const driftZ = Math.sin(t * 0.07 + 2) * 0.06;

    camera.position.set(
      basePos.current.x + driftX,
      basePos.current.y + driftY,
      basePos.current.z + driftZ
    );

    // Slight look-target wobble
    const lookX = target.current.x + Math.sin(t * 0.05) * 0.2;
    const lookY = target.current.y + Math.sin(t * 0.07 + 0.5) * 0.03;
    camera.lookAt(lookX, lookY, target.current.z);
  });

  return null;
}

// ─── Quality ─────────────────────────────────────────────

function useDeviceQuality(): "high" | "medium" | "low" {
  const [quality, setQuality] = useState<"high" | "medium" | "low">("high");

  useEffect(() => {
    const dpr = window.devicePixelRatio || 1;
    const width = window.innerWidth;
    if (dpr < 1.5 && width < 1024) {
      setQuality("low");
    } else if (dpr < 2 || width < 1440) {
      setQuality("medium");
    }
  }, []);

  return quality;
}

// ─── Main ────────────────────────────────────────────────

export default function SurfHeroScene() {
  const quality = useDeviceQuality();
  const [orbitEnabled, setOrbitEnabled] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "o" || e.key === "O") {
        setOrbitEnabled((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const dpr: [number, number] =
    quality === "low" ? [1, 1] : quality === "medium" ? [1, 1.5] : [1, 2];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100vh",
        background: "#2a1f14",
      }}
    >
      <Canvas
        dpr={dpr}
        gl={{
          antialias: quality !== "low",
          alpha: false,
          powerPreference: "high-performance",
          toneMapping: THREE.NoToneMapping,
        }}
        style={{ width: "100%", height: "100%" }}
      >
        <Suspense fallback={null}>
          <CinematicCamera enabled={!orbitEnabled} />
          {orbitEnabled ? (
            <OrbitControls
              enableDamping
              dampingFactor={0.08}
              minDistance={8}
              maxDistance={120}
              maxPolarAngle={Math.PI * 0.48}
              target={new THREE.Vector3(...CAMERA_TARGET)}
            />
          ) : null}
          <SceneEnvironment />
          <OceanSurface />
          <WaveLip />
          <BeachGround />
          <SprayParticles />
          <SurferController />
        </Suspense>
      </Canvas>

      <div
        style={{
          position: "absolute",
          bottom: 32,
          left: "50%",
          transform: "translateX(-50%)",
          color: "rgba(255, 255, 255, 0.5)",
          fontSize: 13,
          fontFamily: "system-ui, sans-serif",
          letterSpacing: "0.05em",
          userSelect: "none",
          pointerEvents: "none",
        }}
      >
        A / D or Arrow Keys to surf · Press O for Orbit camera
      </div>
    </div>
  );
}
