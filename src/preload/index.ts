import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { RzrApi } from '@shared/ipc'

const api: RzrApi = {
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  onNavigate: (handler) => {
    const listener = (_e: IpcRendererEvent, route: string): void => handler(route)
    ipcRenderer.on('app:navigate', listener)
    // Tell the main process we're listening, so it can send a tab it was holding.
    ipcRenderer.send('app:ready')
    return () => ipcRenderer.removeListener('app:navigate', listener)
  },
  setAlertBadge: (level) => ipcRenderer.send('app:badge', level)
}

contextBridge.exposeInMainWorld('rzr', api)
