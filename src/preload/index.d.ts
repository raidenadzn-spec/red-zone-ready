import type { RzrApi } from '@shared/ipc'

declare global {
  interface Window {
    rzr: RzrApi
  }
}
