# Changelog

## 0.1.0 (unreleased)

Milestone 1: the shell.

- Electron + React + TypeScript app built with electron-vite.
- Design system matching `docs/design-reference.jpg`: tiles, pill buttons, segmented controls, toggles, sliders, list rows, pill table and empty states, with light and dark themes.
- Original app icon ("inside the red zone"), Windows `.ico`, tray glyphs, taskbar overlay badges, installer sidebar and social preview, all rendered from `build/*.svg` by `npm run icons`.
- Top bar with league switcher, Mon–Sun day tabs that open on today, status strip, and a collapsible Injuries and news panel.
- Settings with a working text-size slider and theme switch. History and Accuracy pages.
- Tray app: closing the window keeps it running in the tray.
