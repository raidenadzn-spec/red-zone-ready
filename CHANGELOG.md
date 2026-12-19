# Changelog

## 0.1.0 (unreleased)

Milestone 1: the shell.

- Electron + React + TypeScript app built with electron-vite.
- Dark dashboard design (black, charcoal glass cards, dark red accents) following `docs/design-reference.jpg`: left sidebar, dark red glow across the top, tiles, pill buttons, segmented controls, toggles, sliders, list rows, compact table and empty states.
- Right column with this week's matchup, a win-probability gauge and the Injuries and news panel.
- Original app icon ("inside the red zone") in black and dark red, Windows `.ico`, tray glyphs, taskbar overlay badges, installer sidebar and social preview, all rendered from `build/*.svg` by `npm run icons`.
- Header with the date, Mon–Sun day tabs that open on today, and the league switcher.
- Settings with a working text-size slider. History and Accuracy pages.
- Tray app: closing the window keeps it running in the tray.
