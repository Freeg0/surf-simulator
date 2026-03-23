"use client";

// ─────────────────────────────────────────────────────────────────────────────
// components/SurfHeroScene.tsx
// Root client component — wraps the R3F Canvas and composes all scene elements.
//
// Camera setup:
//   Position: (0, 2.5, 14)  — on the beach, slightly above dry sand
//   Target:   (0, 1.5, 0)   — looking out at the wave and ocean
//   FOV: 55° — cinematic feel (narrower than default 75°)
//
// Subtle camera idle drift is applied in a useFrame callback to simulate
// a handheld/tripod micro-movement. Very restrained — just enough to give
// the scene life without distracting from the wave and surfer.
//
// Performance notes:
//   - shadows are disabled (cost/quality tradeoff for dynamic geometry)
//   - flat toneMapping + exposure gives the best colour fidelity for custom
//     shader colours vs. tone-mapping artefacts
//   - pixelRatio is capped at 2 (desktop HiDPI) to limit fragment shader load
// ─────────────────────────────────────────────────────────────────────────────

import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import Environment from "./Environment";
import Ocean from "./Ocean";
import SurferController from "./SurferController";

// ── Inner scene component ─────────────────────────────────────────────────────
function Scene() {
  return (
    <>
      {/*
        OrbitControls — left-drag to orbit, right-drag to pan, scroll to zoom.
        Limits keep the camera above the waterline and at a useful distance.
        target is the wave/surfer focal point (slightly above sea level).
        dampingFactor gives the smooth deceleration after releasing the mouse.
      */}
      <OrbitControls
        target={[0, 1.5, 0]}
        minDistance={3}
        maxDistance={60}
        minPolarAngle={0.1} // prevent flipping over the top
        maxPolarAngle={Math.PI / 2 - 0.05} // prevent going below the waterline
        enableDamping
        dampingFactor={0.06}
        rotateSpeed={0.55}
        zoomSpeed={0.8}
        panSpeed={0.6}
      />
      <Environment />
      <Ocean />
      <SurferController />
    </>
  );
}

// ── Canvas loading fallback ───────────────────────────────────────────────────
function LoadingFallback() {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background:
          "linear-gradient(180deg, #080e22 0%, #0f1a2e 60%, #1a2a1a 100%)",
        color: "rgba(255,255,255,0.4)",
        fontFamily: "system-ui, sans-serif",
        fontSize: "0.85rem",
        letterSpacing: "0.15em",
        textTransform: "uppercase",
      }}
    >
      loading scene…
    </div>
  );
}

// ── Public export: the full Canvas + scene ────────────────────────────────────
export default function SurfHeroScene() {
  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <Suspense fallback={<LoadingFallback />}>
        <Canvas
          camera={{
            position: [0, 2.5, 14],
            fov: 55,
            near: 0.1,
            far: 300,
          }}
          gl={{
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.1,
            outputColorSpace: THREE.SRGBColorSpace,
          }}
          dpr={[1, 2]} // cap at 2× DPR for performance
          style={{ display: "block" }}
        >
          <Scene />
        </Canvas>
      </Suspense>

      {/* ── UI Overlay ─────────────────────────────────────────────────── */}
      <UIOverlay />
    </div>
  );
}

// ── Portfolio text overlay ────────────────────────────────────────────────────
function UIOverlay() {
  return (
    <>
      {/* Vignette: subtle dark edge burn for cinematic feel */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)",
          pointerEvents: "none",
          zIndex: 1,
        }}
      />

      {/* Portfolio text — top left */}
      <div
        style={{
          position: "absolute",
          top: "2.5rem",
          left: "3rem",
          zIndex: 2,
          pointerEvents: "none",
        }}
      >
        <p
          style={{
            margin: 0,
            color: "rgba(255,255,255,0.45)",
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: "0.7rem",
            letterSpacing: "0.22em",
            textTransform: "uppercase",
            marginBottom: "0.6rem",
          }}
        >
          Fullstack Developer
        </p>
        <h1
          style={{
            margin: 0,
            color: "rgba(255,255,255,0.92)",
            fontFamily: 'Georgia, "Times New Roman", serif',
            fontSize: "clamp(2rem, 4.5vw, 3.8rem)",
            fontWeight: 400,
            lineHeight: 1.12,
            letterSpacing: "-0.01em",
          }}
        >
          Julien Mori
        </h1>
        <p
          style={{
            margin: "0.9rem 0 0",
            color: "rgba(255,255,255,0.38)",
            fontFamily: "system-ui, sans-serif",
            fontSize: "0.82rem",
            letterSpacing: "0.04em",
          }}
        >
          Node.js · React · Real-time 3D
        </p>
      </div>

      {/* Scroll / controls hint — bottom centre */}
      <div
        style={{
          position: "absolute",
          bottom: "2rem",
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 2,
          pointerEvents: "none",
          textAlign: "center",
        }}
      >
        <p
          style={{
            margin: 0,
            color: "rgba(255,255,255,0.28)",
            fontFamily: "system-ui, sans-serif",
            fontSize: "0.68rem",
            letterSpacing: "0.18em",
            textTransform: "uppercase",
          }}
        >
          ← A / D → to surf
        </p>
      </div>

      {/* Thin horizontal rule — bottom decorative element */}
      <div
        style={{
          position: "absolute",
          bottom: "3.8rem",
          left: "50%",
          transform: "translateX(-50%)",
          width: "2rem",
          height: "1px",
          background: "rgba(255,255,255,0.18)",
          zIndex: 2,
          pointerEvents: "none",
        }}
      />
    </>
  );
}
