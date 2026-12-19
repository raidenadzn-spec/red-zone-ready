import { safeStorage } from 'electron'
import { kvDelete, kvGet, kvSet } from './db'

/**
 * ESPN sign-in cookies, encrypted with Windows (DPAPI via Electron safeStorage) before they are
 * written to disk. They are never logged or shown.
 */
export interface EspnAuth {
  s2: string
  swid: string
}

const KEY = 'espn.auth'

export function saveAuth(auth: EspnAuth): void {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows encryption is not available on this computer.')
  const blob = safeStorage.encryptString(JSON.stringify(auth)).toString('base64')
  kvSet(KEY, blob)
}

export function loadAuth(): EspnAuth | null {
  const blob = kvGet<string | null>(KEY, null)
  if (!blob || !safeStorage.isEncryptionAvailable()) return null
  try {
    return JSON.parse(safeStorage.decryptString(Buffer.from(blob, 'base64'))) as EspnAuth
  } catch {
    return null
  }
}

export function clearAuth(): void {
  kvDelete(KEY)
}

export function cookieHeader(auth: EspnAuth): string {
  return `espn_s2=${auth.s2}; SWID=${auth.swid}`
}
