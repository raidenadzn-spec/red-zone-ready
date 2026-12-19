import { app, BrowserWindow, session } from 'electron'
import { appIconPath } from '../icons'
import { log } from '../log'
import { clearAuth, saveAuth, type EspnAuth } from '../secure'

const PARTITION = 'persist:espn-login'
const LOGIN_URL = 'https://www.espn.com/login'

/**
 * Opens ESPN's own sign-in page. The user signs in there; when ESPN sets its espn_s2 and SWID
 * cookies we read them from this window's session, encrypt them and close the window.
 * Resolves null if the window is closed first.
 */
export function signIn(parent: BrowserWindow | null): Promise<EspnAuth | null> {
  return new Promise((resolve) => {
    const ses = session.fromPartition(PARTITION)
    const win = new BrowserWindow({
      width: 520,
      height: 760,
      parent: parent ?? undefined,
      modal: !!parent,
      title: 'Sign in to ESPN',
      icon: appIconPath,
      autoHideMenuBar: true,
      webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false }
    })
    let done = false
    const finish = (auth: EspnAuth | null): void => {
      if (done) return
      done = true
      clearInterval(timer)
      if (!win.isDestroyed()) win.close()
      resolve(auth)
    }
    const check = async (): Promise<void> => {
      try {
        const cookies = await ses.cookies.get({ domain: 'espn.com' })
        const s2 = cookies.find((c) => c.name === 'espn_s2')?.value
        const swid = cookies.find((c) => c.name === 'SWID')?.value
        // SWID exists for anonymous visitors too; espn_s2 only after a real sign-in.
        if (s2 && swid && s2.length > 50) {
          const auth = { s2: decodeURIComponent(s2), swid }
          saveAuth(auth)
          log('info', 'ESPN sign-in saved')
          finish(auth)
        }
      } catch (err) {
        log('warn', 'Reading ESPN cookies failed', err)
      }
    }
    const timer = setInterval(check, 1000)
    win.on('closed', () => finish(null))
    win.webContents.setWindowOpenHandler(({ url }) => {
      void win.loadURL(url)
      return { action: 'deny' }
    })
    // ESPN's (Disney's) sign-in can refuse browsers that call themselves Electron: present as plain Chrome.
    win.webContents.setUserAgent(app.userAgentFallback.replace(/ Electron\/\S+/, '').replace(/ red-zone-ready\/\S+/i, '').replace(/ Red Zone Ready\/\S+/i, ''))
    void win.loadURL(LOGIN_URL)
  })
}

export async function signOut(): Promise<void> {
  clearAuth()
  await session.fromPartition(PARTITION).clearStorageData()
  log('info', 'Signed out of ESPN')
}
