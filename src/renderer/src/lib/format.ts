/** Display helpers. Missing values always show as "—", never as a made-up number. */
export const DASH = '—'

export function pts(x: number | null | undefined, digits = 1): string {
  return x === null || x === undefined || !Number.isFinite(x) ? DASH : x.toFixed(digits)
}

export function signed(x: number | null | undefined, digits = 1): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return DASH
  return `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(digits)}`
}

export function pct(x: number | null | undefined): string {
  return x === null || x === undefined || !Number.isFinite(x) ? DASH : `${Math.round(x * 100)}%`
}

/** Percent with one decimal, for accuracy figures where small differences matter. */
export function pct1(x: number | null | undefined): string {
  return x === null || x === undefined || !Number.isFinite(x) ? DASH : `${(x * 100).toFixed(1)}%`
}

export function kickoff(t: number | null | undefined): string {
  if (!t) return DASH
  return new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })
}

export function when(t: number | null | undefined): string {
  if (!t) return DASH
  return new Date(t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function ago(t: number | null | undefined): string {
  if (!t) return DASH
  const m = Math.round((Date.now() - t) / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 48) return `${h} hr ago`
  return `${Math.round(h / 24)} days ago`
}

export function initials(name: string): string {
  if (name.endsWith('D/ST')) return 'D'
  const parts = name.replace(/\b(Jr|Sr|II|III|IV)\.?$/i, '').trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.at(-1)?.[0] ?? '')).toUpperCase()
}

export function statusLabel(s: string): string | null {
  switch (s) {
    case 'ACTIVE':
    case 'NORMAL':
      return null
    case 'QUESTIONABLE':
      return 'Questionable'
    case 'DOUBTFUL':
      return 'Doubtful'
    case 'OUT':
      return 'Out'
    case 'INJURY_RESERVE':
      return 'IR'
    case 'SUSPENSION':
      return 'Suspended'
    case 'DAY_TO_DAY':
      return 'Day-to-day'
    default:
      return s.charAt(0) + s.slice(1).toLowerCase().replaceAll('_', ' ')
  }
}

export function statusTone(s: string): 'warn' | 'danger' | undefined {
  if (s === 'QUESTIONABLE' || s === 'DAY_TO_DAY') return 'warn'
  if (s === 'DOUBTFUL' || s === 'OUT' || s === 'INJURY_RESERVE' || s === 'SUSPENSION') return 'danger'
  return undefined
}

export function ordinal(n: number | null | undefined): string {
  if (n === null || n === undefined) return DASH
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0])
}
