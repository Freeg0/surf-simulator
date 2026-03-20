'use client';

import dynamic from 'next/dynamic';

/**
 * Dynamically import the 3D scene with SSR disabled.
 * Three.js requires browser APIs (WebGL, window) that aren't available
 * during server-side rendering.
 */
const SurfHeroScene = dynamic(
  () => import('@/components/surf/SurfHeroScene'),
  { ssr: false }
);

export default function Home() {
  return <SurfHeroScene />;
}
