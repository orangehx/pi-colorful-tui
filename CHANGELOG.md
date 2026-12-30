# Changelog

All notable changes to this project will be documented in this file.

## 0.1.0 - 2026-12-29

First release of the `pi-colorful-tui` fork, based on [smithyyang/pi-beautiful-tui](https://github.com/smithyyang/pi-beautiful-tui).

### Added

- Thin rounded line frames around user messages with a `你` / `you` label (toggle: `userFrame`), so they stand out without a filled background.
- Thin rounded line frames around tool calls and results, joined into a single box per tool execution; error states switch the frame to the error color.
- `toolFrame` toggle and `toolFrameColor` setting (theme color tokens) in the `/pi-colorful-tui` settings UI.
- `editorCursor` setting for the input editor cursor: bar, underline, block, or follow terminal, rendered with the terminal's native cursor (DECSCUSR) so it does not cover text.
- Pebrel is detected as a Nerd Font terminal so footer icons render correctly.
- Bundled `armada-dark` theme ported from [Armada Core Themes for IntelliJ-based IDEs](https://github.com/DavidSeptimus/armada-theme-intellij-plugin).
- `toolContentColor` setting for tool call content (default `muted`), with color swatches for frame color options.
- `userFrameColor` setting and color swatch preview for frame color options.
- User message frame width aligned with tool call frames.

### Fixed

- Cursor shape no longer reverts to a block after `/reload` when the hardware cursor setting is re-applied by Pi.
- User message frame patch no longer stacks into double frames after repeated `/reload`.

### Changed

- Renamed the package, settings command and config file to `pi-colorful-tui` (`~/.pi/agent/pi-colorful-tui.json`).
- Moved extension sources into `src/` and updated the `pi` manifest.
- Updated README with upstream attribution and fork changes.

### Removed

- Filled `toolPendingBg` / `toolSuccessBg` / `toolErrorBg` blocks in the custom theme in favor of line frames.

---

Based on [smithyyang/pi-beautiful-tui](https://github.com/smithyyang/pi-beautiful-tui); see that repository's CHANGELOG for the upstream 0.1.0–0.2.3 history.
