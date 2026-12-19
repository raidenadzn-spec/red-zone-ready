import { describe, expect, it } from 'vitest'
import { dayKeyFor, DAY_KEYS } from './days'

describe('dayKeyFor', () => {
  it('maps each weekday to its Monday-first tab', () => {
    // 2026-12-14 is a Monday
    const keys = DAY_KEYS.map((_, i) => dayKeyFor(new Date(2026, 11, 14 + i)))
    expect(keys).toEqual([...DAY_KEYS])
  })

  it('treats Sunday as the last tab, not the first', () => {
    expect(dayKeyFor(new Date(2026, 11, 20))).toBe('sun')
  })
})
