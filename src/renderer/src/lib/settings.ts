import { useCallback, useEffect, useState } from 'react'

/**
 * UI preferences. These live in localStorage for now; Milestone 2 moves the
 * full settings store into the main process (SQLite in the user's app data folder).
 */
export interface UiSettings {
  textSize: number // root font size in px
  theme: 'light' | 'dark' | 'system'
  newsOpen: boolean
}

const DEFAULTS: UiSettings = { textSize: 18, theme: 'light', newsOpen: true }
const KEY = 'rzr.ui'

function load(): UiSettings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return DEFAULTS
  }
}

export function useUiSettings(): [UiSettings, (patch: Partial<UiSettings>) => void] {
  const [settings, setSettings] = useState(load)

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(settings))
    const root = document.documentElement
    root.style.setProperty('--text-scale', `${settings.textSize}px`)
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = (): void => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && media.matches)
      root.dataset.theme = dark ? 'dark' : 'light'
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [settings])

  const update = useCallback((patch: Partial<UiSettings>) => setSettings((s) => ({ ...s, ...patch })), [])
  return [settings, update]
}
