import { readFileSync } from 'node:fs'
import { sep } from 'node:path'
import { emptyModel, type Model } from '@engine/model'
import modelAsset from '../../resources/model.json?asset'
import { log } from './log'

/** The calibrated model shipped with the app (built by `npm run calibrate`). */
let cached: Model | null = null

export function getModel(): Model {
  if (cached) return cached
  try {
    const path = modelAsset.replace(`app.asar${sep}`, `app.asar.unpacked${sep}`)
    cached = { ...emptyModel(), ...JSON.parse(readFileSync(path, 'utf8')) } as Model
  } catch (err) {
    log('error', 'Could not read the calibrated model; running without adjustments', err)
    cached = emptyModel()
  }
  return cached
}
