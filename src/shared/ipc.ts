/** The surface the preload script exposes to the renderer as `window.rzr`. */
export interface AppInfo {
  name: string
  version: string
  platform: string
}

export interface RzrApi {
  getAppInfo(): Promise<AppInfo>
  /** Fires when a notification or the tray asks the window to open a tab. */
  onNavigate(handler: (route: string) => void): () => void
  setAlertBadge(level: 'none' | 'info' | 'urgent'): void
}
