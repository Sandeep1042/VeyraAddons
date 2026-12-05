# VeyraAddons – Olympus Monster Farm

A draggable desktop and mobile Tampermonkey userscript for automating **Olympus Regular Monster** fights (`W10`–`W17`) on DemonicScans / Veyra, complete with EXP-aware parallel multi-loot, live resource bars, combat & Plague Event auto-roll tracking, and **Firebase Realtime Database** cross-device sync.

## Install / Auto-Update

- Open the raw script URL in a browser with **Tampermonkey** installed and click **Install**:  
  [`demonicscans-menu.user.js` (Raw)](https://raw.githubusercontent.com/Sandeep1042/VeyraAddons/main/Olympus%20Monster%20Farm/demonicscans-menu.user.js)
- Because `@updateURL` and `@downloadURL` are configured, Tampermonkey will automatically check for and apply future updates pushed to `main`.

## Features

- ⚔️ **Automated Wave Priority Farming:** Set custom damage limits per monster across all 8 Olympus waves (`Hermes` W10 through `Zeus` W17), reorder wave preference (`#1`–`#8`), and automatically return to top priority whenever lower waves clear.
- ⚡ **EXP-Aware Parallel Multi-Loot:** Measures EXP per looted body automatically, calculates how many bodies are needed to reach your next rank-up (`expLeft`), and loots that batch concurrently in parallel (preserving extra corpses when *Keep downed monsters unlooted* is enabled).
- 🧠 **Smart Attack & Skill Handling:** Supports configurable slash sizing (`1–1,000` stamina), smart damage capping, class skills, mana potions, HP heal potions, and stamina potions (`Large`, `Small`, `Full`, `Adventurer's`, or smallest-first).
- 📊 **Combat & Roulette Trackers:** Tracks kills, completions, loot count, level-ups, stamina potion usage, real-time Stamina / Heal / Mana + thin green EXP bar, and Plague Event (`event=14`) rat gains per stamina potion, per level-up, daily totals, and LSP/ASP ratios.
- 🎲 **Auto-Roll Roulette & 7-Day History:** Enter any number of rolls (or **Max**), automatically batch spins in real time, view a concise **Reward History (`Run | Today | 7d`)** table, and automatically archive concise reset snapshots strictly for the **past 7 days** whenever you reset Fight, Combat Tracker, or Roulette stats.
- ☁️ **Firebase RTDB Cross-Device Sync & Switching:** Syncs Laptop and Mobile cleanly without GitHub Gist's 900s rate-limit cooldown:
  - Trying to **Start** while already running on the other device enters an **`Already running on [Other]`** state with **`⚡ Stop [Other], Sync & Start Here`** and **`⏹ Stop [Other]`**.
  - While running locally, click **`⏹ Stop Here & Start on [Other]`** to cleanly stop here, sync data, and start on the other device.
  - **`↻ Sync Data Only`** in Options syncs settings, trackers, and 7-day history without interrupting whichever device is farming.

---

## Cross-Device Sync Setup (Free Firebase Realtime DB)

Firebase Spark is free with a Google account (no credit card required) and has no 900s rate-limit cooldown.

### Step 1: Create Your Free Firebase Realtime Database
1. Sign in with Google at https://console.firebase.google.com/ and click **Add project** (e.g. `veyra-sync`), then create the project (you can turn off Google Analytics).
2. In the left sidebar, open **Build** -> **Realtime Database** -> click **Create Database**.
3. Pick any region and start in **Test mode** (or open the **Rules** tab and allow read/write on `/olympus_sync` or use a Database Secret under Project Settings -> Service accounts -> Database secrets).
4. Copy the database URL shown at the top of the **Data** tab, e.g.:
   ```text
   https://veyra-sync-default-rtdb.firebaseio.com
   ```

### Step 2: Connect Laptop & Mobile
1. Open DemonicScans, tap the floating sword icon -> **⚙️ Options** -> **☁️ Cross-Device Sync (Firebase RTDB)**.
2. Set **This device name** (`Laptop` on PC, `Mobile` on phone).
3. Paste the **exact same Firebase Database URL** on both devices (optionally set a custom **Room Key** like your own secret word/phrase to keep your path private, plus **Auth Secret** only if your RTDB rules require auth).
4. Click **Save & Connect** on both devices.
   - Use **↻ Sync Data Only** anytime in **Options** to sync settings/trackers without affecting the currently running device.
