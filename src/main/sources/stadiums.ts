/**
 * Home stadiums by ESPN team abbreviation: coordinates for the kickoff forecast and roof type.
 * Retractable roofs count as "unknown" (no weather effect) because the roof decision is announced
 * close to kickoff. Neutral-site games (international, etc.) are also treated as unknown.
 */
export interface Stadium {
  name: string
  city: string
  lat: number
  lon: number
  roof: 'outdoor' | 'dome' | 'retractable'
}

export const STADIUMS: Record<string, Stadium> = {
  ARI: { name: 'State Farm Stadium', city: 'Glendale', lat: 33.5276, lon: -112.2626, roof: 'retractable' },
  ATL: { name: 'Mercedes-Benz Stadium', city: 'Atlanta', lat: 33.7554, lon: -84.4008, roof: 'retractable' },
  BAL: { name: 'M&T Bank Stadium', city: 'Baltimore', lat: 39.278, lon: -76.6227, roof: 'outdoor' },
  BUF: { name: 'Highmark Stadium', city: 'Orchard Park', lat: 42.7738, lon: -78.787, roof: 'outdoor' },
  CAR: { name: 'Bank of America Stadium', city: 'Charlotte', lat: 35.2258, lon: -80.8528, roof: 'outdoor' },
  CHI: { name: 'Soldier Field', city: 'Chicago', lat: 41.8623, lon: -87.6167, roof: 'outdoor' },
  CIN: { name: 'Paycor Stadium', city: 'Cincinnati', lat: 39.0955, lon: -84.5161, roof: 'outdoor' },
  CLE: { name: 'Huntington Bank Field', city: 'Cleveland', lat: 41.5061, lon: -81.6995, roof: 'outdoor' },
  DAL: { name: 'AT&T Stadium', city: 'Arlington', lat: 32.7473, lon: -97.0945, roof: 'retractable' },
  DEN: { name: 'Empower Field at Mile High', city: 'Denver', lat: 39.7439, lon: -105.0201, roof: 'outdoor' },
  DET: { name: 'Ford Field', city: 'Detroit', lat: 42.34, lon: -83.0456, roof: 'dome' },
  GB: { name: 'Lambeau Field', city: 'Green Bay', lat: 44.5013, lon: -88.0622, roof: 'outdoor' },
  HOU: { name: 'NRG Stadium', city: 'Houston', lat: 29.6847, lon: -95.4107, roof: 'retractable' },
  IND: { name: 'Lucas Oil Stadium', city: 'Indianapolis', lat: 39.7601, lon: -86.1639, roof: 'retractable' },
  JAX: { name: 'EverBank Stadium', city: 'Jacksonville', lat: 30.3239, lon: -81.6373, roof: 'outdoor' },
  KC: { name: 'GEHA Field at Arrowhead Stadium', city: 'Kansas City', lat: 39.0489, lon: -94.4839, roof: 'outdoor' },
  LV: { name: 'Allegiant Stadium', city: 'Las Vegas', lat: 36.0909, lon: -115.1833, roof: 'dome' },
  LAC: { name: 'SoFi Stadium', city: 'Inglewood', lat: 33.9535, lon: -118.3392, roof: 'dome' },
  LAR: { name: 'SoFi Stadium', city: 'Inglewood', lat: 33.9535, lon: -118.3392, roof: 'dome' },
  MIA: { name: 'Hard Rock Stadium', city: 'Miami Gardens', lat: 25.958, lon: -80.2389, roof: 'outdoor' },
  MIN: { name: 'U.S. Bank Stadium', city: 'Minneapolis', lat: 44.9736, lon: -93.2575, roof: 'dome' },
  NE: { name: 'Gillette Stadium', city: 'Foxborough', lat: 42.0909, lon: -71.2643, roof: 'outdoor' },
  NO: { name: 'Caesars Superdome', city: 'New Orleans', lat: 29.9511, lon: -90.0812, roof: 'dome' },
  NYG: { name: 'MetLife Stadium', city: 'East Rutherford', lat: 40.8135, lon: -74.0745, roof: 'outdoor' },
  NYJ: { name: 'MetLife Stadium', city: 'East Rutherford', lat: 40.8135, lon: -74.0745, roof: 'outdoor' },
  PHI: { name: 'Lincoln Financial Field', city: 'Philadelphia', lat: 39.9008, lon: -75.1675, roof: 'outdoor' },
  PIT: { name: 'Acrisure Stadium', city: 'Pittsburgh', lat: 40.4468, lon: -80.0158, roof: 'outdoor' },
  SF: { name: "Levi's Stadium", city: 'Santa Clara', lat: 37.403, lon: -121.97, roof: 'outdoor' },
  SEA: { name: 'Lumen Field', city: 'Seattle', lat: 47.5952, lon: -122.3316, roof: 'outdoor' },
  TB: { name: 'Raymond James Stadium', city: 'Tampa', lat: 27.9759, lon: -82.5033, roof: 'outdoor' },
  TEN: { name: 'Nissan Stadium', city: 'Nashville', lat: 36.1665, lon: -86.7713, roof: 'outdoor' },
  WSH: { name: 'Northwest Stadium', city: 'Landover', lat: 38.9077, lon: -76.8645, roof: 'outdoor' }
}

/**
 * Whether a game is open-air. `venueCity` comes from the ESPN scoreboard: if it doesn't match the
 * home team's stadium, the game is at a neutral site and we don't know the conditions.
 */
export function isOutdoor(homeAbbrev: string, venueCity: string | null): boolean | null {
  const s = STADIUMS[homeAbbrev]
  if (!s) return null
  if (venueCity && venueCity.toLowerCase() !== s.city.toLowerCase()) return null
  if (s.roof === 'retractable') return null
  return s.roof === 'outdoor'
}
