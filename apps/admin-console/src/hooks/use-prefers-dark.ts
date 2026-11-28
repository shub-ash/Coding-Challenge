import { useSyncExternalStore } from 'react'

const query = window.matchMedia('(prefers-color-scheme: dark)')

function subscribe(onChange: () => void) {
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

/** Follows the operating system's light/dark setting (and updates when it changes). */
export function usePrefersDark(): boolean {
  return useSyncExternalStore(subscribe, () => query.matches)
}
