import { useEffect, useState } from 'react'
import type { AppState } from '@shared/ipc'

/** The app state from the main process, kept live. null until the first load. */
export function useAppState(): AppState | null {
  const [state, setState] = useState<AppState | null>(null)
  useEffect(() => {
    let alive = true
    void window.rzr.getState().then((s) => alive && setState(s))
    const off = window.rzr.onState((s) => setState({ ...s }))
    return () => {
      alive = false
      off()
    }
  }, [])
  return state
}
