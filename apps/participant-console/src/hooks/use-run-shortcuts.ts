import { useEffect, useEffectEvent } from 'react'

/** Label for the platform's modifier key, for shortcut hints. */
export const MOD_KEY = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl'

/**
 * Ctrl/Cmd+Enter = run, Ctrl/Cmd+Shift+Enter = submit - anywhere on the page, including
 * inside the Monaco editor.
 */
export function useRunShortcuts(onRun: () => void, onSubmit: () => void): void {
  // useEffectEvent: always calls the latest handlers without re-attaching the listener.
  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) || event.altKey) return
    event.preventDefault()
    event.stopPropagation()
    if (event.shiftKey) onSubmit()
    else onRun()
  })

  useEffect(() => {
    // Capture phase, so we see the key before Monaco (which would insert a new line).
    const listener = (event: KeyboardEvent) => handleKeyDown(event)
    window.addEventListener('keydown', listener, { capture: true })
    return () => window.removeEventListener('keydown', listener, { capture: true })
  }, [])
}
