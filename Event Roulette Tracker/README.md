# VeyraAddons – Event Roulette Tracker (`v1.1.0`)

A standalone draggable desktop and mobile Tampermonkey userscript for tracking and auto-rolling DemonicScans / Veyra mini-event roulette wheels — complete with **dynamic mini-event auto-discovery**, **pull-tier dynamic Analytics drop rates**, a **movable floating wheel logo**, **Auto-Roll**, and **Firebase Realtime Database** cross-device sync.

---

## Package Structure

```text
Event Roulette Tracker/
├── event-roulette-tracker.user.js   # Standalone Tampermonkey userscript (entry point)
├── package.json                     # Package metadata & Tampermonkey update URLs
├── CHANGELOG.md                     # Version history
└── README.md                        # Setup, architecture & Firebase sync guide
```

---

## Install / Auto-Update

1. Install **Tampermonkey** ([Chrome / Edge / Brave](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo) or [Firefox](https://addons.mozilla.org/en-US/firefox/addon/tampermonkey/)).
2. Open the raw script URL and click **Install**:  
   [`event-roulette-tracker.user.js` (Raw)](https://raw.githubusercontent.com/Sandeep1042/VeyraAddons/main/Event%20Roulette%20Tracker/event-roulette-tracker.user.js)
3. Visit `https://demonicscans.org/` — the movable cyan/gold **Roulette Wheel icon** appears above the bottom-right corner (`bottom: 132px, right: 14px`), isolated from other addons.

---

## Features

- 🎡 **Movable Floating Wheel Logo (`#ds-evt-fab`):** Drag anywhere on desktop or mobile (viewport-clamped with **Reset Icon** in footer) and completely isolated (`#ds-evt-*`, `ds_evt_*`) from other VeyraAddons scripts.
- 🔄 **Dynamic Mini-Event Detection:** Automatically scans `/event_page.php`, `/game_dash.php`, and `/event_roulette_preview.php` to detect live mini-events, adapt event ID, currency name/action verb, pity cap, items, and stock — and switches cleanly to **`📊 Analytics`** with a **`⛔ No Live Event`** banner at the top of the Roulette tab whenever no event is active.
- 📈 **Pull-Tier Dynamic Analytics Drop Rates:** Reads `odds` + `config.odds_tiers` dynamically as pull count changes (e.g., `20% -> 10% -> 5%` LSP across pull thresholds), recalculating `LSP/Pot`, `ASP/Pot`, `LSP/Lv`, `ASP/Lv`, and per-refresh estimates automatically.
- 🎲 **Auto-Roll & 7-Day Reward History:** Enter any roll count (or **Max**), roll in batches of 10 with live progress and a **Stop** button, and inspect the concise **Reward History (`Run | Today | 7d`)** table.
- 🧪 **Potion & Level-Up Attribution (Standalone + Bridge):** Tracks gains after every stamina potion and level-up (converting event materials like Winter Snowballs `1:1` into Wishes without double-counting, with monotonic level protection so stale DOM never inflates level counts). Works standalone and listens automatically to events from companion scripts via `ds_olympus_tracker_ev` / `BroadcastChannel`.
- ☁️ **Firebase RTDB Cross-Device Sync (`☁️ Sync` tab):** Syncs roulette balances, 7-day history, and analytics across Laptop & Mobile under `/event_roulette_sync/<room>` using ETag (`304 Not Modified`) polling.

---

## Cross-Device Sync Setup (Free Firebase Realtime DB)

1. In [Firebase Console](https://console.firebase.google.com/), create a project -> **Build** -> **Realtime Database** -> **Create Database** (allow read/write on `/event_roulette_sync` or use an Auth Secret).
2. Copy your database URL (e.g. `https://your-app-default-rtdb.firebaseio.com`).
3. Tap the floating **Wheel Icon** -> **☁️ Sync**, enter **This device name** (`Laptop` / `Mobile`), paste the **Firebase Database URL** (and optional **Room Key** / **Auth Secret**), and click **Save & Connect** on each device.
