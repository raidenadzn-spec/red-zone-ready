/** Minimal RFC 4180 CSV reader (quoted fields, escaped quotes, CRLF). Returns rows as objects. */
export function parseCsv(text: string, keep?: string[]): Record<string, string>[] {
  const rows: string[][] = []
  let field = ''
  let row: string[] = []
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += ch
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  const header = rows.shift() ?? []
  const idx = (keep ?? header).map((k) => [k, header.indexOf(k)] as const).filter(([, i]) => i >= 0)
  return rows
    .filter((r) => r.length > 1)
    .map((r) => {
      const o: Record<string, string> = {}
      for (const [k, i] of idx) o[k] = r[i] ?? ''
      return o
    })
}

export function n(x: string | undefined): number | null {
  if (x === undefined || x === '' || x === 'NA') return null
  const v = Number(x)
  return Number.isFinite(v) ? v : null
}
