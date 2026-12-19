import { nativeImage, nativeTheme, type NativeImage } from 'electron'
import { sep } from 'node:path'
import appIconAsset from '../../resources/icon.png?asset'
import trayLightAsset from '../../resources/tray-light.png?asset'
import trayDarkAsset from '../../resources/tray-dark.png?asset'
import overlayUrgentAsset from '../../resources/overlay-urgent.png?asset'
import overlayInfoAsset from '../../resources/overlay-info.png?asset'

// Windows reads window, tray and notification icons from real files, so use the
// copies electron-builder unpacks next to the app archive (see asarUnpack).
const unpacked = (p: string): string => p.replace(`app.asar${sep}`, `app.asar.unpacked${sep}`)

export const appIconPath = unpacked(appIconAsset)
const trayLight = unpacked(trayLightAsset)
const trayDark = unpacked(trayDarkAsset)
const overlayUrgent = unpacked(overlayUrgentAsset)
const overlayInfo = unpacked(overlayInfoAsset)

export function trayIcon(): NativeImage {
  // A dark taskbar needs the light (white) glyph, and the other way round.
  // The @2x file next to each one is picked up automatically on high-DPI screens.
  return nativeImage.createFromPath(nativeTheme.shouldUseDarkColors ? trayDark : trayLight)
}

export function overlayIcon(level: 'info' | 'urgent'): NativeImage {
  return nativeImage.createFromPath(level === 'urgent' ? overlayUrgent : overlayInfo)
}
