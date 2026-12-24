# Changelog

## [2.7.2] - 2026-12-24
- **Drag-and-Drop Wave Priority:** Replaced up/down arrow buttons in **🎯 Targets** with tactile **`⋮⋮` drag handles** (`.ds-wv-drag`) using pointer events so wave priority can be reordered by dragging on both desktop mouse and mobile touch (plus `ArrowUp`/`ArrowDown` keyboard support).

## [2.7.1] - 2026-12-24
- **Package Rename:** Renamed package & userscript from `Olympus Monster Farm` (`veyra-olympus-monster-farm`) to **`Auto Monster Farm`** (`veyra-auto-monster-farm` / `auto-monster-farm.user.js`) to reflect multi-gate, realm, and live-event support. All local storage keys and Firebase sync paths remain backward-compatible so existing users keep settings, targets, and history seamlessly.
- **Dragon Realm & Interactive Map Support:** Added `#markerless-config` JSON parsing and PHP-escaped URL decoding (`\/`, `\u0026`) so unlocked areas on realm maps (`event_page.php?event=13` -> `active_wave.php?event=13&wave=116`) are discovered cleanly while ignoring locked locations.
- **Live Headings & Direct Page Scan:** Collapsed multiline `.wave-title` text (`Dragon Realm Wilderness`) and added immediate merging of the currently open wave page during `discoverGameWaves()`.

## [2.7.0] - 2026-12-24
- **Live Event Wave Discovery & Closure Cleanup:** Scans `/gates.php`, `/game_dash.php`, `/event_page.php?event=<id>`, and sub-maps for battle event waves (`E<id>·W<w>` / `LIVE EVENT`), and automatically removes closed events (`HTTP 404`/`410` or `"The gate is closed"`) along with event-exclusive monster limits from Targets and local catalog storage.

## [2.6.0] - 2026-12-24
- **Dynamic Wave & Monster Auto-Discovery:** Dynamically scans `/gates.php`, `/olympus.php`, and `.waves-nav` / `.wave-chip` links to discover new gates, waves, and monsters into **Targets** (`↻ Scan Waves & Mobs`).
- **Regular Mobs vs. Bosses/Heralds Toggle:** Distinguishes regular wave monsters from Heralds / Divine Entities / auto-summons using `data-boss`, race tags, `.auto-summon-card`, and HP thresholds, controlled via the **Include Wave Bosses / Heralds** toggle.
