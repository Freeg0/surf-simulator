// ─────────────────────────────────────────────────────────────────────────────
// app/page.tsx
// Server component shell — imports the client-side loader which handles
// the dynamic import with ssr: false (only allowed in client components).
// ─────────────────────────────────────────────────────────────────────────────

import SurfHeroSceneLoader from '../components/SurfHeroSceneLoader'

export default function Home() {
  return (
    <main
      style={{
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        margin: 0,
        padding: 0,
        background: '#060b1a',
      }}
    >
      <SurfHeroSceneLoader />
    </main>
  )
}
