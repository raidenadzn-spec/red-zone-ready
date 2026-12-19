# Changelog

## 1.0.1

- **Fixed:** after first-time setup the app showed "Nothing to show yet" and never downloaded anything, and the refresh button did nothing. The refresh that runs at launch, before sign-in, left a lock behind. Restarting the app also fixed it; this update fixes it for good.
- **Fixed:** injuries and news stayed empty when ESPN's all-players news feed fails (it currently returns errors). The app now asks for news per player, for everyone in your matchups and your top waiver targets.
- If the calibrated model ever fails to load, win probability shows "—" instead of a misleading 0% or 100%.
- Settings and README spell out that AI summaries use the Claude account signed in on that computer.

## 1.0.0

The full app.

- **ESPN sign-in** in ESPN's own page; cookies encrypted with Windows and never logged or shown. Leagues found automatically on the account, or added by pasting a league link.
- **League rules from ESPN:** scoring (including per-position overrides such as TE premium), lineup slots, FAAB or waiver order, process days, playoff weeks. Season and week detected automatically.
- **Data:** ESPN projections, results, injuries and news; NFL kickoffs and betting lines; Open-Meteo kickoff weather; nflverse defense-vs-position and usage; Sleeper trending adds. Cached locally, with a banner when any source is stale.
- **Calibrated model** (`npm run calibrate`): 13 of 45 game-condition adjustments passed a bootstrap significance test and a rolling-origin backtest against ESPN projections (2022–2025: average miss 4.72 → 4.70 points, close start/sit calls 51.0% → 51.6%). Outcome ranges by position and projection, QB/pass-catcher and QB/opposing-D/ST correlations, injury play rates (questionable 64.6%, doubtful 1.2%).
- **Engine:** optimal lineup (with locked players and a late-game tie-break), 10,000-run matchup simulation with live scoring, waiver claim plan with drop, competition and blocking claims, FAAB bid ladder from the league's own bid history, trade ideas that help both sides, handcuffs, D/ST and K streaming, bye and playoff planner, opponent scouting, recaps, 1–3 plain reasons per player.
- **Day tabs** with real content Monday to Sunday, the league switcher with "All leagues", player rows with a full breakdown of every number and its source, the matchup card, win gauge and live win-probability line, and the injuries and news panel.
- **Notifications:** new drops worth claiming (every 30 minutes), waiver competition, starter injury changes, Tuesday 6 PM claim plan, Thursday night changes, weather, Sunday final check, inactives before each kickoff window. Quiet hours, per-alert switches, taskbar badges, click to open the right tab.
- **History** of every recommendation and how it turned out; **Accuracy** page with the backtest and this season's live accuracy.
- **Settings:** account and leagues, notifications, threshold, quiet hours, start with Windows, text size, optional AI write-ups through Claude Code (off by default), copy log, re-download data, updates.
- Auto-update from GitHub Releases.

## 0.1.0

Milestone 1: the shell.

- Electron + React + TypeScript app built with electron-vite.
- Dark dashboard design (black, charcoal glass cards, dark red accents) following `docs/design-reference.jpg`.
- Original app icon ("inside the red zone"), Windows `.ico`, tray glyphs, taskbar overlay badges, installer sidebar and social preview, rendered from `build/*.svg` by `npm run icons`.
- Tray app: closing the window keeps it running in the tray.
