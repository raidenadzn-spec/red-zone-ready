import { app } from 'electron'
import electronUpdater from 'electron-updater'
import { log } from './log'

/**
 * Checks GitHub Releases for a newer version on launch (and every 6 hours), downloads it in the
 * background, and lets the user restart to install. Publishing a release is all it takes.
 */
export function startUpdater(onState: (state: 'none' | 'downloading' | 'ready', version: string | null) => void): void {
  if (!app.isPackaged) return
  const { autoUpdater } = electronUpdater
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('update-available', (info) => onState('downloading', info.version))
  autoUpdater.on('update-downloaded', (info) => onState('ready', info.version))
  autoUpdater.on('error', (err) => log('warn', 'Update check failed', err))
  const check = (): void => void autoUpdater.checkForUpdates().catch((err) => log('warn', 'Update check failed', err))
  check()
  setInterval(check, 6 * 3600_000)
}

export function restartToUpdate(): void {
  electronUpdater.autoUpdater.quitAndInstall(false, true)
}
