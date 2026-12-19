import { app, BrowserWindow, ipcMain, shell, type Tray } from 'electron'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AppInfo } from '@shared/ipc'
import { APP_NAME, APP_USER_MODEL_ID } from './constants'
import { appIconPath, overlayIcon } from './icons'
import { createTray } from './tray'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
/** A tab to open once the page says it is listening (from a notification, the tray or screenshots). */
let pendingRoute: string | null = null

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    title: APP_NAME,
    width: 1360,
    height: 880,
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

  win.once('ready-to-show', () => win.show())
  if (process.env['RZR_SCREENSHOT']) captureForDocs(win, process.env['RZR_SCREENSHOT'], process.env['RZR_ROUTE'])

  // Closing the window keeps the app in the tray so scheduled checks keep running.
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault()
      win.hide()
    }
  })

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

function quit(): void {
  quitting = true
  app.quit()
}

app.whenReady().then(() => {
  app.setAppUserModelId(APP_USER_MODEL_ID)
  app.setName(APP_NAME)

  ipcMain.handle('app:info', (): AppInfo => ({
    name: APP_NAME,
    version: app.getVersion(),
    platform: process.platform
  }))
  ipcMain.on('app:ready', (e) => {
    if (pendingRoute) e.sender.send('app:navigate', pendingRoute)
    pendingRoute = null
  })
  ipcMain.on('app:badge', (_e, level: 'none' | 'info' | 'urgent') => {
    if (!mainWindow) return
    if (level === 'none') mainWindow.setOverlayIcon(null, '')
    else mainWindow.setOverlayIcon(overlayIcon(level), level === 'urgent' ? 'Urgent alert' : 'New alert')
  })

  mainWindow = createWindow()
  tray = createTray(() => mainWindow, quit)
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
    }, 2000)
  })
}
