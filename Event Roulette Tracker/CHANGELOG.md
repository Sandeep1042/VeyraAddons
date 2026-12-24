# Changelog

## [1.1.0] - 2026-12-24
- **Dynamic Mini-Event Auto-Discovery:** Automatically scans `/event_page.php`, `/game_dash.php`, and `/event_roulette_preview.php` to detect live mini-events, extract event names/currencies/items/action verbs, and archive previous event stats when a new event opens.
- **No Live Event Mode:** When no mini-event is active, displays a `⛔ No Live Event` status banner on top of the Roulette tab (disabling roll actions) and switches default view to **📊 Analytics**.
- **Dynamic Pull-Tier Drop Rates in Analytics:** Computes `LSP`, `ASP`, and `SSP` rates directly from `odds` + `config.odds_tiers` at the current pull count, updating `LSP/Pot`, `ASP/Pot`, `LSP/Lv`, `ASP/Lv`, and refresh-row yield estimates automatically when crossing pull thresholds (`250`, `500`, etc.).

## [1.0.0] - 2026-12-24
- Split Event Roulette Tracker into a standalone userscript with its own movable floating wheel logo (`#ds-evt-fab`) and dedicated Firebase Realtime Database sync (`/event_roulette_sync`).
- Adapted for Winter Event (`event=15` — Wishes, Snowballs 1:1 conversion without double counting, Pity tracking, Eternal Ice Essence & egg rewards).
- Added Auto-Roll (`Max`, `10x` batches, `Stop`), 7-day `Reward History (Run | Today | 7d)` table, and monotonic level-up + stamina potion tracking (standalone + companion bridge support).
