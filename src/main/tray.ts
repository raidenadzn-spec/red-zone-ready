import { Menu, Tray, nativeTheme, type BrowserWindow } from 'electron'
import { APP_NAME } from './constants'
import { trayIcon } from './icons'

export function createTray(getWindow: () => BrowserWindow | null, quit: () => void): Tray {
  const tray = new Tray(trayIcon())
  tray.setToolTip(APP_NAME)

  const show = (route?: string): void => {
    const win = getWindow()
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    if (route) win.webContents.send('app:navigate', route)
  }

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Open ${APP_NAME}`, click: () => show() },
      { label: 'Settings', click: () => show('settings') },
      { type: 'separator' },
      { label: 'Quit', click: quit }
    ])
  )
  tray.on('click', () => show())
  nativeTheme.on('updated', () => tray.setImage(trayIcon()))
  return tray
}
