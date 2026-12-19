import { app, BrowserWindow, ipcMain, shell, type Tray } from 'electron'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AppInfo } from '@shared/ipc'
import { APP_NAME, APP_USER_MODEL_ID } from './constants'
import { setUpdateState, startController } from './controller'
import { appIconPath, overlayIcon } from './icons'
import { log } from './log'
import { setNotifyHooks } from './notify'
import { applyLoginItem, getSettings } from './settings'
import { createTray } from './tray'
import { startUpdater } from './updater'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
/** A tab to open once the page says it is listening (from a notification, the tray or screenshots). */
let pendingRoute: string | null = null
const startHidden = process.argv.includes('--hidden')

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showWindow())
}

process.on('uncaughtException', (err) => log('error', 'Uncaught exception', err))
process.on('unhandledRejection', (err) => log('error', 'Unhandled rejection', err))

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    title: APP_NAME,
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    icon: appIconPath,
    backgroundColor: '#0B0B0C',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.once('ready-to-show', () => {
    if (!startHidden) win.show()
  })
  if (process.env['RZR_SCREENSHOT']) captureForDocs(win, process.env['RZR_SCREENSHOT'], process.env['RZR_ROUTE'])

  // Closing the window keeps the app in the tray so scheduled checks keep running.
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault()
      win.hide()
    }
  })
  // Seeing the window clears the taskbar alert dot.
  win.on('focus', () => win.setOverlayIcon(null, ''))

  // Links open in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

function showWindow(route?: string): void {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
  if (route) mainWindow.webContents.send('app:navigate', route)
}

function quit(): void {
  quitting = true
  app.quit()
}

function setBadge(level: 'none' | 'info' | 'urgent'): void {
  if (!mainWindow || (level !== 'none' && mainWindow.isFocused())) return
  if (level === 'none') mainWindow.setOverlayIcon(null, '')
  else mainWindow.setOverlayIcon(overlayIcon(level), level === 'urgent' ? 'Urgent alert' : 'New alert')
}

app.whenReady().then(() => {
  app.setAppUserModelId(APP_USER_MODEL_ID)
  app.setName(APP_NAME)
  applyLoginItem(getSettings().startWithWindows)

  ipcMain.handle('app:info', (): AppInfo => ({ name: APP_NAME, version: app.getVersion(), platform: process.platform }))
  ipcMain.on('app:ready', (e) => {
    if (pendingRoute) e.sender.send('app:navigate', pendingRoute)
    pendingRoute = null
  })
  ipcMain.on('app:badge', (_e, level: 'none' | 'info' | 'urgent') => setBadge(level))

  mainWindow = createWindow()
  tray = createTray(() => mainWindow, quit)
  setNotifyHooks({ open: (route) => showWindow(route), badge: (level) => setBadge(level) })
  if (!process.env['RZR_SCREENSHOT'] || process.env['RZR_LIVE']) startController(() => mainWindow)
  else startController(() => mainWindow, { offline: true })
  if (!process.env['RZR_SCREENSHOT']) startUpdater((s, v) => setUpdateState(s, v))
})

app.on('before-quit', () => {
  quitting = true
  tray?.destroy()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow()
})

/** Used by `npm run screenshots` to render docs/ images: open a route, save a PNG, exit. */
function captureForDocs(win: BrowserWindow, file: string, route?: string): void {
  if (route) pendingRoute = route
  win.webContents.once('did-finish-load', () => {
    setTimeout(async () => {
      const image = await win.webContents.capturePage()
      writeFileSync(file, image.toPNG())
      quit()
    }, Number(process.env['RZR_SCREENSHOT_DELAY'] ?? 2500))
  })
}
