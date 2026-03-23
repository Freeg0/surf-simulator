'use client'

// ─────────────────────────────────────────────────────────────────────────────
// hooks/useKeyboard.ts
// Tracks held keyboard keys and returns a normalized input vector.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useRef } from 'react'
import type { KeyboardState } from '../types/surf'

/**
 * Returns a ref containing live keyboard state.
 * Using a ref (not state) avoids React re-renders on every keydown/up event —
 * the Three.js useFrame loop reads it directly each tick.
 */
export function useKeyboard(): React.RefObject<KeyboardState> {
  const keys = useRef<KeyboardState>({
    left: false,
    right: false,
    up: false,
    down: false,
  })

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'ArrowLeft':
        case 'KeyA':
          keys.current.left = true
          break
        case 'ArrowRight':
        case 'KeyD':
          keys.current.right = true
          break
        case 'ArrowUp':
        case 'KeyW':
          keys.current.up = true
          break
        case 'ArrowDown':
        case 'KeyS':
          keys.current.down = true
          break
      }
    }

    const onUp = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'ArrowLeft':
        case 'KeyA':
          keys.current.left = false
          break
        case 'ArrowRight':
        case 'KeyD':
          keys.current.right = false
          break
        case 'ArrowUp':
        case 'KeyW':
          keys.current.up = false
          break
        case 'ArrowDown':
        case 'KeyS':
          keys.current.down = false
          break
      }
    }

    // Prevent arrow keys from scrolling the page
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) {
        e.preventDefault()
      }
      onDown(e)
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onUp)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onUp)
    }
  }, [])

  return keys
}

/**
 * Returns a normalised horizontal input: -1 = full left, +1 = full right.
 * Reads directly from the keyboard ref — call inside useFrame.
 */
export function getHorizontalInput(keys: KeyboardState): number {
  const raw = (keys.right ? 1 : 0) - (keys.left ? 1 : 0)
  return raw
}
