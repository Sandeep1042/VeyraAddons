# VeyraAddons – Auto Monster Farm (`v2.7.1`)

*(Formerly **Olympus Monster Farm** — existing settings, wave limits, stats, and Firebase sync rooms migrate automatically with zero setup.)*

A draggable desktop and mobile Tampermonkey userscript for automating monster fights across **all DemonicScans / Veyra Gates, Olympus, The Dragon Realm, and Live Events**, complete with dynamic wave & monster auto-discovery, closed-event cleanup, EXP-aware parallel multi-loot, live resource bars, combat tracking, and **Firebase Realtime Database** cross-device sync & remote control.

> **Looking for Event Roulette / Auto-Roll?** The Event Roulette Tracker lives in its own companion package: [`Event Roulette Tracker`](../Event%20Roulette%20Tracker/). When both scripts are installed, stamina potions and level-ups from **Auto Monster Farm** automatically sync into **Event Roulette Tracker**.

---

## Package Structure

```text
Auto Monster Farm/
├── auto-monster-farm.user.js   # Standalone Tampermonkey userscript (entry point)
├── package.json                # Package metadata & Tampermonkey update URLs
├── CHANGELOG.md                # Version history
└── README.md                   # Setup, features & Firebase sync guide
```

---

## Install / Auto-Update

1. Install **Tampermonkey** ([Chrome / Edge / Brave](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo) or [Firefox](https://addons.mozilla.org/en-US/firefox/addon/tampermonkey/)).
2. Open the raw script URL and click **Install**:  
   [`auto-monster-farm.user.js` (Raw)](https://raw.githubusercontent.com/Sandeep1042/VeyraAddons/main/Auto%20Monster%20Farm/auto-monster-farm.user.js)
3. Visit `https://demonicscans.org/` — tap the movable sword icon and open **🎯 Targets** -> **`↻ Scan Waves & Mobs`** to auto-populate every gate, realm, and live event wave.

---

## Features

- 🌐 **Dynamic Gate, Realm & Event Discovery:** Automatically scans `/gates.php`, `/olympus.php`, `/game_dash.php`, `/event_page.php?event=...` (`#markerless-config`), and `.waves-nav` chips to add waves (`Hermes` W10–`Zeus` W17, `Hades`, `Grakthar`, `Dragon Realm Wilderness`, and active live battle events) directly into **🎯 Targets**, and cleans up closed event waves automatically once an event ends.
- 👑 **Wave Bosses / Heralds Toggle:** Keeps regular wave farming enabled by default and lets you toggle **Include Wave Bosses / Heralds** on when you also want to target Divine Entities or Heralds (`BOSS` badge).
- ⚡ **EXP-Aware Parallel Multi-Loot:** Measures EXP per looted body automatically, calculates how many bodies are needed to reach your next rank-up (`expLeft`), and loots that batch concurrently in parallel (preserving extra corpses when *Keep downed monsters unlooted* is enabled).
- 🧠 **Smart Attack & Skill Handling:** Supports configurable slash sizing (`1–1,000` stamina), smart damage capping, class skills, mana potions, HP heal potions, and stamina potions (`Large`, `Small`, `Full`, `Adventurer's`, or smallest-first).
- 📊 **Combat Tracker & 7-Day History:** Tracks kills, completions, loot count, level-ups, stamina potion usage, monster damage breakdowns, live Stamina / Heal / Mana + thin green EXP bar, and past-7-day concise reset snapshots.
- ☁️ **Firebase RTDB Cross-Device Sync & Switching:** Syncs Laptop and Mobile cleanly without GitHub Gist's 900s rate-limit cooldown:
  - Trying to **Start** while already running on the other device enters **`Already running on [Other]`** with **`⚡ Stop [Other], Sync & Start Here`** and **`⏹ Stop [Other]`**.
  - While running locally, click **`⏹ Stop Here & Start on [Other]`** to cleanly stop here, sync data, and start on the other device.
  - **`↻ Sync Data Only`** in **⚙️ Options** syncs settings, trackers, and 7-day history without interrupting whichever device is farming.

---

## Cross-Device Sync Setup (Free Firebase Realtime DB)

Firebase Spark is free with a Google account (no credit card required) and has no 900s rate-limit cooldown.

1. Sign in with Google at https://console.firebase.google.com/ and create a project (e.g. `veyra-sync`), then open **Build** -> **Realtime Database** -> **Create Database**.
2. Copy the database URL shown at the top of the **Data** tab (e.g. `https://veyra-sync-default-rtdb.firebaseio.com`).
3. Tap the floating sword icon -> **⚙️ Options** -> **☁️ Cross-Device Sync (Firebase RTDB)**, set **This device name** (`Laptop` / `Mobile`), paste the **same Firebase Database URL** (and optional **Room Key** / **Auth Secret**) on each device, and click **Save & Connect**.
