'use client'

// ─────────────────────────────────────────────────────────────────────────────
// components/SurfHeroSceneLoader.tsx
// Client component that owns the dynamic import of SurfHeroScene.
// ssr: false is only permitted inside a 'use client' boundary in Next.js 16.
// ─────────────────────────────────────────────────────────────────────────────

import dynamic from 'next/dynamic'

const SurfHeroScene = dynamic(
  () => import('./SurfHeroScene'),
  {
    ssr: false,
    loading: () => (
      <div
        style={{
          width: '100vw',
          height: '100vh',
          background: 'linear-gradient(180deg, #060b1a 0%, #0b1520 50%, #0a1410 100%)',
        }}
      />
    ),
  }
)

export default function SurfHeroSceneLoader() {
  return <SurfHeroScene />
}
