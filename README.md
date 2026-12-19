<p align="center"><img src="docs/social-preview.png" alt="Red Zone Ready" width="640"></p>

# Red Zone Ready

**Your fantasy game plan, inside the 20.**

Red Zone Ready is a Windows app that helps you manage and win your ESPN fantasy football leagues. It looks at your leagues every day and tells you who to start, who to claim on waivers, which injuries matter and which trades make sense.

It **only recommends**. It never changes your lineup, roster, claims or trades in ESPN: you make every change yourself.

> **Status:** early development. Milestone 1 (the app shell, design and icon) is done. ESPN sign-in and real data come next. See [CHANGELOG.md](CHANGELOG.md).

<p align="center"><img src="docs/screenshots/day-fri.png" alt="The Friday tab" width="800"></p>

---

## For users

### Install

1. Go to the [Releases page](https://github.com/raidenadzn-spec/red-zone-ready/releases/latest).
2. Under **Assets**, click the file that ends in `Setup-….exe` to download it.
3. Open the downloaded file.
4. Windows may show a blue box that says **"Windows protected your PC"**. This happens because the app isn't from a big company that pays for a signing certificate. Click **More info**, then click **Run anyway**.
5. Follow the installer. When it finishes, Red Zone Ready opens, and you'll find it in the Start menu.

### First time

1. Click **Get started**.
2. Sign in to ESPN on the page that opens. This is ESPN's own sign-in page.
3. Tick the leagues you want, and check that the right team is marked as yours.

That's it. The app opens on today's tab.

### Every day

- The tabs along the top are the days of the week. Each day has its own job: Tuesday is waiver claims, Thursday is your lineup, Sunday is the final check before kickoff.
- Closing the window keeps Red Zone Ready running next to the clock, so it can send you alerts. To quit completely, right-click its icon next to the clock and choose **Quit**.
- Text too small? Open **Settings** (the gear in the top right) and drag **Text size**.
- Updates install themselves. When one is ready, the app asks you to restart.

---

## For developers

Requires Node.js 24 and Windows (the app targets Windows; development also works on macOS and Linux, except for the installer build).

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

Other scripts:

| Script | What it does |
| --- | --- |
| `npm run icons` | Renders `build/icon.svg`, `build/icon-small.svg` and `build/tray.svg` into the `.ico`, PNGs, tray glyphs, installer sidebar and `docs/social-preview.png` |
| `npm run screenshots` | After `npm run build`, saves screens to `docs/screenshots/` (e.g. `npm run screenshots -- day-tue settings`) |

In `npm run dev`, press **Ctrl+Shift+K** to open the design-system page.

### Project layout

```
src/main/       Electron main process: window, tray, (later) data sources, scheduler, notifications
src/preload/    The small, typed bridge the UI uses (window.rzr)
src/renderer/   React UI: components/, views/, styles/
src/shared/     Types and pure logic shared by both sides
build/          Icon sources and installer art
resources/      Icons the running app loads
```

Nothing user-specific lives in the repo. League IDs, team IDs and the ESPN sign-in are created at runtime and kept in the user's app data folder (`%APPDATA%\Red Zone Ready`), with the sign-in encrypted by Windows.

### Cutting a release

```sh
npm version minor          # or patch / major
git push --follow-tags
```

Pushing the tag runs `.github/workflows/release.yml`, which tests the app, builds the installer on Windows and attaches it to a GitHub Release. Installed copies pick up the new version on their next launch.

### Troubleshooting

- **`npm install` warns about install scripts:** run `npm install-scripts ls` to see them. This repo pre-approves `electron-winstaller` in `package.json`.
- **Electron fails to start with "Electron failed to install correctly":** run `node node_modules/electron/install.js`.
- **The app opens dark or with tiny text:** those are saved per computer; change them in Settings.

## License

[MIT](LICENSE)
