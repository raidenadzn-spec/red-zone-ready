import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AppState, RzrApi } from '@shared/ipc'

function subscribe<T>(channel: string, handler: (v: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, v: T): void => handler(v)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: RzrApi = {
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  getState: () => ipcRenderer.invoke('state:get'),
  onState: (handler) => subscribe<AppState>('app:state', handler),
  refresh: () => ipcRenderer.invoke('state:refresh'),
  signIn: () => ipcRenderer.invoke('espn:signIn'),
  signOut: () => ipcRenderer.invoke('espn:signOut'),
  discoverLeagues: () => ipcRenderer.invoke('leagues:discover'),
  inspectLeague: (link) => ipcRenderer.invoke('leagues:inspect', link),
  saveLeagues: (leagues) => ipcRenderer.invoke('leagues:save', leagues),
  removeLeague: (id) => ipcRenderer.invoke('leagues:remove', id),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  getPlayerNews: (id) => ipcRenderer.invoke('news:player', id),
  getHistory: () => ipcRenderer.invoke('history:get'),
  getAccuracy: () => ipcRenderer.invoke('accuracy:get'),
  resetCache: () => ipcRenderer.invoke('data:reset'),
  copyLog: () => ipcRenderer.invoke('log:copy'),
  aiSummary: (leagueId, tab) => ipcRenderer.invoke('ai:summary', leagueId, tab),
  restartToUpdate: () => ipcRenderer.send('update:restart'),
  onNavigate: (handler) => {
    const off = subscribe<string>('app:navigate', handler)
    // Tell the main process we're listening, so it can send a tab it was holding.
    ipcRenderer.send('app:ready')
    return off
  },
  setAlertBadge: (level) => ipcRenderer.send('app:badge', level)
}

contextBridge.exposeInMainWorld('rzr', api)
