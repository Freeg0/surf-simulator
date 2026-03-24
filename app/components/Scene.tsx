"use client";

import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import Ocean from "./Ocean";

export default function Scene() {
  return (
    <Canvas
      camera={{ position: [0, 8, 30], fov: 60 }}
      style={{ width: "100vw", height: "100vh", background: "#87ceeb" }}
    >
      <ambientLight intensity={0.6} />
      <directionalLight position={[10, 20, 10]} intensity={1.2} />
      <Ocean />
      <OrbitControls target={[0, 0, 0]} />
    </Canvas>
  );
}
