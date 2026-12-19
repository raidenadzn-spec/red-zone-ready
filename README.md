<p align="center"><img src="docs/social-preview.png" alt="Red Zone Ready" width="640"></p>

# Red Zone Ready

**Your fantasy game plan, inside the 20.**

Red Zone Ready is a Windows app that helps you manage and win your ESPN fantasy football leagues. Every day it looks at your leagues and tells you who to start, who to claim on waivers and what to bid, which injuries matter, and which trades make sense.

It **only recommends**. It never changes your lineup, roster, claims or trades on ESPN. You make every change yourself.

<p align="center"><img src="docs/screenshots/day-thu.png" alt="The Thursday tab: lineup changes, Thursday night players, the recommended lineup and win probability" width="820"></p>

---

## For users

### Install (about 2 minutes)

You don't need to download the code. Download the installer:

1. Go to the **[Releases page](https://github.com/raidenadzn-spec/red-zone-ready/releases/latest)**.
2. Under **Assets**, click **`Red-Zone-Ready-Setup-….exe`** to download it.
3. Open the downloaded file (it's in your **Downloads** folder).
4. Windows may show a blue box that says **"Windows protected your PC"**. That happens because this free app isn't from a big company that pays for a signing certificate. Click **More info**, then **Run anyway**.
5. Click through the installer. When it finishes, Red Zone Ready opens. It's also in the Start menu and on your desktop.

### First time

1. Click **Get started**.
2. Click **Open ESPN sign-in**. ESPN's own sign-in page opens: use the same email and password you use for ESPN Fantasy. The window closes by itself when you're signed in.
3. Your leagues appear. Tick the ones you want help with. If a league is missing, copy its address from your browser while you're on the league page, and paste it under **Add a league with its link**.
4. Click **Done**. The first download takes a minute or two.

That's it. From then on the app opens on today's tab.

<p align="center"><img src="docs/screenshots/setup.png" alt="The welcome screen" width="640"></p>

### Every day

The tabs along the top are the days of the week. Each day has a job:

| Tab | What it shows |
| --- | --- |
| **Mon** | Last week's score, the best lineup you could have played, standings |
| **Tue** | Your waiver claim plan, in order, with who to drop, what to bid and who you're competing with |
| **Wed** | Who got whom on waivers, the best free agents left, D/ST and kicker streaming |
| **Thu** | Lineup changes to make, Thursday night players, your win probability |
| **Fri** | Injury report, trade ideas, handcuffs, bye-week and playoff holes |
| **Sat** | Weather for your matchup, betting lines that moved, scouting your opponent |
| **Sun** | Starters who won't play, the final lineup, live scoring |

- Click any player to see exactly where his number came from: ESPN's projection in your league's scoring, each adjustment and why, his last 4 weeks, and his latest news.
- **"—" means "not available."** The app never makes up a number.
- **Alerts:** closing the window keeps the app running next to the clock, so it can tell you about a dropped player worth grabbing, an injury to a starter, or a lineup change before kickoff. To quit completely, right-click its icon next to the clock and choose **Quit**. You can turn each alert on or off in **Settings**, and set quiet hours.
- **Text too small?** Open **Settings** (the gear at the bottom left) and drag **Text size**.
- **Updates install themselves.** When one is ready, a bar at the top says **Restart to update**.
- **Something wrong?** Settings → **Copy log**, then paste it in a message to whoever set this up. The log never contains your ESPN sign-in.

### Optional: plain-English summaries with Claude

If you have your own Claude subscription (Pro or Max), the app can write a short summary of each day's page. It uses **your** Claude account on **your** computer, so it counts against your plan and nobody else's.

1. Install **Claude Code** from [claude.com/claude-code](https://claude.com/claude-code).
2. Open it once and sign in with **your own** Claude account.
3. In Red Zone Ready, open **Settings** and turn on **AI summaries**.

Everything else in the app works without this.

<p align="center"><img src="docs/screenshots/day-tue.png" alt="The Tuesday tab: the waiver claim plan" width="820"></p>

### How good are the recommendations?

The **Accuracy** page shows the test. For each NFL season from 2022 to 2025, the app's adjustments were chosen using only earlier seasons and then scored against what actually happened, about 21,000 player-weeks in all, compared with ESPN's own projections:

| | ESPN projections | Red Zone Ready |
| --- | --- | --- |
| Average miss per player | 4.72 points | 4.70 points |
| Close start/sit calls right (players within 3 points of each other) | 51.0% | 51.6% |

It beat ESPN's projections in every one of those seasons. The edge is real but small, because ESPN's projections are already good. Only adjustments that held up in this test are used: 13 of the 45 that were tried. The rest are listed as "didn't help" on the Accuracy page.

Screenshots in this README use a **sample league**: real NFL players, projections, weather and betting lines, with made-up league and team names.

---

## For developers

Requires Node.js 24 on Windows. Development also works on macOS and Linux, except the installer build.

```sh
git clone https://github.com/raidenadzn-spec/red-zone-ready.git
cd red-zone-ready
npm install
npm run dev        # run the app with hot reload
npm test           # unit tests (Vitest)
npm run lint
npm run typecheck
npm run dist       # build the Windows installer into release/
```

| Script | What it does |
| --- | --- |
| `npm run calibrate` | Downloads ESPN weekly projections and results for 2019–2025 plus nflverse schedules, lines, weather, injuries and snap counts; fits every adjustment, the outcome ranges, correlations and injury play rates; runs the rolling backtest; writes `resources/model.json` |
| `npm run backtest` | The same fit and backtest, printing the report without writing anything |
| `npm run demo` | Builds the sample league (real current NFL data, made-up league) into `.cache/` for screenshots |
| `npm run screenshots` | After `npm run build` (and `npm run demo`), saves screens to `docs/screenshots/` (e.g. `npm run screenshots -- day-tue settings`) |
| `npm run icons` | Renders `build/*.svg` into the `.ico`, PNGs, tray glyphs, installer sidebar and social preview |

In `npm run dev`, press **Ctrl+Shift+K** for the design-system page.

### How it works

```
src/engine/     Pure, tested logic: league scoring, adjustments, lineup solver (Hungarian),
                Monte Carlo matchups (10,000 runs), waivers/FAAB, trades, needs, analysis
src/main/       Electron main process: ESPN sign-in and API client, data sources, SQLite
                (node:sqlite), scheduler and notifications, updater, optional AI write-ups
src/preload/    The typed bridge the UI uses (window.rzr)
src/renderer/   React UI
src/shared/     Types shared by both sides
scripts/        calibrate/backtest, sample league, screenshots, icons
resources/      model.json (the calibrated model) and icons the running app loads
```

**Data sources:** ESPN Fantasy API (your leagues, rules, rosters, projections, injuries, news) · ESPN NFL scoreboard (kickoffs, spreads, totals) · [nflverse](https://github.com/nflverse/nflverse-data) (defense vs position, usage, history for calibration) · [Open-Meteo](https://open-meteo.com) (kickoff weather) · [Sleeper](https://docs.sleeper.com) (trending adds) · [DynastyProcess](https://github.com/dynastyprocess/data) player ID map.

**Data integrity rules:**
- Every number shown comes from one of those sources or is computed from them. Missing data shows as "—".
- Every adjustment is a ratio of actual to ESPN-projected points, fitted from history with a bootstrap 95% range. It ships only if that range rules out "no effect" and it lowered error in the rolling backtest.
- Scoring always uses each league's own rules from ESPN.
- Estimates that are heuristics rather than calibrated (for example, "still there" for waiver-order leagues) are labelled as estimates.

**Privacy:** nothing user-specific is in the repo. Leagues, teams and the ESPN sign-in are created at runtime in `%APPDATA%\Red Zone Ready`, and the sign-in cookies are encrypted with Windows (Electron `safeStorage`). The app never logs or displays them.

**Optional AI write-ups** use the user's own Claude Code sign-in (`claude -p`). The child process runs with `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` removed so it can never bill an API account. Only the numbers already on the page are sent. Off by default, limited to 6 a day, and labelled "Written by AI".

### Cutting a release

```sh
npm version minor          # or patch / major
git push --follow-tags
```

Pushing the tag runs `.github/workflows/release.yml`, which lints, tests, builds the installer on Windows and publishes a GitHub Release with it and `latest.yml`. Installed copies update themselves on their next launch.

### Troubleshooting

- **`npm install` warns about install scripts:** this repo pre-approves `electron-winstaller` and `esbuild` in `package.json`. If Electron then fails with "Electron failed to install correctly", run `node node_modules/electron/install.js`.
- **League data:** the ESPN league requests (`src/main/espn/parse.ts`) are covered by fixture tests in `tests/parse.test.ts`. The scoring and rules parser are also checked against ESPN's real default PPR settings by `npm run demo` (every projection must match ESPN's own total).

## License

[MIT](LICENSE)
