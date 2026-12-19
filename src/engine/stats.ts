/** Small, dependency-free statistics helpers used by the engine and the calibration. */

export function sum(xs: number[]): number {
  let s = 0
  for (const x of xs) s += x
  return s
}

export function mean(xs: number[]): number {
  return xs.length ? sum(xs) / xs.length : NaN
}

export function sd(xs: number[]): number {
  if (xs.length < 2) return NaN
  const m = mean(xs)
  return Math.sqrt(sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1))
}

/** Linear-interpolated quantile of an unsorted array (q in 0..1). */
export function quantile(xs: number[], q: number): number {
  if (!xs.length) return NaN
  const s = [...xs].sort((a, b) => a - b)
  const pos = (s.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return s[lo] + (s[hi] - s[lo]) * (pos - lo)
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x))
}

export function round(x: number, digits = 1): number {
  const f = 10 ** digits
  return Math.round(x * f) / f
}

/** Pearson correlation. */
export function correlation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length)
  if (n < 3) return NaN
  const mx = mean(xs.slice(0, n))
  const my = mean(ys.slice(0, n))
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my)
    sxx += (xs[i] - mx) ** 2
    syy += (ys[i] - my) ** 2
  }
  return sxy / Math.sqrt(sxx * syy)
}

/** 95% confidence interval for a correlation (Fisher z). */
export function correlationCI(r: number, n: number): [number, number] {
  if (n < 4 || !Number.isFinite(r)) return [NaN, NaN]
  const z = Math.atanh(clamp(r, -0.999999, 0.999999))
  const se = 1 / Math.sqrt(n - 3)
  return [Math.tanh(z - 1.96 * se), Math.tanh(z + 1.96 * se)]
}

/**
 * Ratio of sums with a 95% CI from a nonparametric bootstrap.
 * Used for "actual / projected" effects: a value of 0.93 means outcomes ran 7% below projection.
 */
export function ratioOfSums(actual: number[], projected: number[], rng: Rng, resamples = 400): {
  ratio: number
  lo: number
  hi: number
  n: number
} {
  const n = Math.min(actual.length, projected.length)
  const ratio = sum(actual.slice(0, n)) / sum(projected.slice(0, n))
  if (n < 2) return { ratio, lo: NaN, hi: NaN, n }
  const boots: number[] = []
  for (let b = 0; b < resamples; b++) {
    let a = 0
    let p = 0
    for (let i = 0; i < n; i++) {
      const k = Math.floor(rng() * n)
      a += actual[k]
      p += projected[k]
    }
    if (p > 0) boots.push(a / p)
  }
  return { ratio, lo: quantile(boots, 0.025), hi: quantile(boots, 0.975), n }
}

export type Rng = () => number

/** Deterministic PRNG (mulberry32) so simulations and backtests are reproducible. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Standard normal sample (Box–Muller). */
export function normal(rng: Rng): number {
  let u = 0
  while (u === 0) u = rng()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng())
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26). */
export function normCdf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2)
  const y =
    1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2)
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2
}
