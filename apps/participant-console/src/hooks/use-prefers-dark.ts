import { useEffect, useSyncExternalStore } from 'react'

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)')

function subscribe(onChange: () => void) {
  darkQuery.addEventListener('change', onChange)
  return () => darkQuery.removeEventListener('change', onChange)
}

/** true while the operating system is in dark mode (updates live). */
export function usePrefersDark(): boolean {
  return useSyncExternalStore(subscribe, () => darkQuery.matches)
}

/** Keep the `.dark` class on <html> in sync with the system setting (see index.css). */
export function useSystemTheme(): void {
  const dark = usePrefersDark()
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])
}
