# VeyraAddons – Olympus Monster Farm

A draggable desktop and mobile Tampermonkey userscript for automating **Olympus Regular Monster** fights (`W10`–`W17`) on DemonicScans / Veyra, complete with live resource bars, combat & Plague Event roulette tracking, and private GitHub Gist cross-device sync.

## Install / Auto-Update

- Open the raw script URL in a browser with **Tampermonkey** installed and click **Install**:  
  [`demonicscans-menu.user.js` (Raw)](https://raw.githubusercontent.com/Sandeep1042/VeyraAddons/main/Olympus%20Monster%20Farm/demonicscans-menu.user.js)
- Because `@updateURL` and `@downloadURL` are configured, Tampermonkey will automatically check for and apply future updates pushed to `main`.

## Features

- ⚔️ **Automated Wave Priority Farming:** Set custom damage limits per monster across all 8 Olympus waves (`Hermes` W10 through `Hades` W17), reorder wave preference (`#1`–`#8`), and automatically return to top priority whenever lower waves clear.
- 🧠 **Smart Attack & Skill Handling:** Supports configurable slash sizing (`1–1,000` stamina), smart damage capping, class skills, mana potions, HP heal potions, and stamina potions (`Large`, `Small`, `Full`, `Adventurer's`, or smallest-first).
- 🎯 **EXP-Aware Looting:** Automatically loots downed monsters after passes (on target waves or all Olympus waves `W10–W17`), and optionally prioritizes looting for rank-up EXP before drinking a stamina potion when remaining EXP is below your configured percentage threshold.
- 📊 **Combat & Roulette Trackers:** Tracks kills, completions, loot count, level-ups, stamina potion usage, real-time Stamina / Heal / Mana + thin green EXP bar, and Plague Event (`event=14`) rat gains per stamina potion, per level-up, daily totals, and LSP/ASP ratios.
- 🎲 **Auto-Roll Roulette & 7-Day History:** Enter any number of rolls (or **Max**), automatically batch spins in real time, view a concise **Reward History (`Run | Today | 7d`)** table, and automatically archive concise reset snapshots strictly for the **past 7 days** whenever you reset Fight, Combat Tracker, or Roulette stats.
- ☁️ **Cross-Device Sync & Remote Control:** Syncs settings, tracker stats, and active sessions between Laptop and Mobile through your own private GitHub Gist, enforces single-active-device mutual exclusion (automatic takeover on Start + multi-tab locking), and adds **Start / Stop / Switch Device** buttons in the Fight tab.
- 🔄 **Reload Auto-Resume & Auto-Update:** Automatically resumes active runs after page reloads and supports Tampermonkey automatic updates via `@updateURL` / `@downloadURL`.

---

## Cross-Device Sync Setup (GitHub Token & Gist ID)

To keep your Laptop and Mobile in sync (and ensure only one device farms at a time), create a GitHub Token and connect a private Gist. Your token stays strictly inside your browser's local storage and is never uploaded.

### Step 1: How to Get a GitHub Token

You can use either a **Classic Token** (fastest) or a **Fine-Grained Token**:

#### Option A — Personal Access Token (Classic) *(Recommended)*
1. Log in to GitHub and open **Settings** -> **Developer settings** -> **Personal access tokens** -> **Tokens (classic)**:  
   https://github.com/settings/tokens
2. Click **Generate new token** -> **Generate new token (classic)**.
3. Enter a **Note** (e.g. `Veyra Olympus Sync`) and choose an **Expiration** (e.g. `No expiration` or `90 days`).
4. Under **Select scopes**, check **`gist`** *(Create gists)*. *(No other repository permissions are needed.)*
5. Click **Generate token** at the bottom and copy the token immediately (`ghp_...`).

#### Option B — Fine-Grained Personal Access Token
1. Go to **GitHub Settings** -> **Developer settings** -> **Personal access tokens** -> **Fine-grained tokens**:  
   https://github.com/settings/personal-access-tokens/new
2. Give the token a name (e.g. `Veyra Olympus Sync`) and expiration.
3. Under **Permissions** -> **Account permissions**, find **Gists** and set it to **Read and write**.
4. Click **Generate token** and copy the token (`github_pat_...`).

---

### Step 2: How to Get Your Private Gist ID

#### Option A — Auto-Create Inside the Script *(Easiest)*
1. Open DemonicScans on your first device (e.g. **Laptop**), tap the floating sword icon, and open the **⚙️ Options** tab.
2. Scroll to **☁️ Cross-Device Sync (GitHub Gist)**:
   - **This device name:** Enter `Laptop` (or `Mobile`).
   - **GitHub Token:** Paste your `ghp_...` / `github_pat_...` token.
   - **Private Gist ID:** Leave this field **blank**.
3. Click **Save & Sync Now**.
4. The script automatically creates a private Gist in your GitHub account and fills in the **Private Gist ID** field. Click **Copy** next to it.

#### Option B — Create / Copy Manually on GitHub Gist
1. Open https://gist.github.com/ while signed into GitHub.
2. Set the filename to **`ds-olympus-sync.json`** and put **`{}`** as the content.
3. Click the dropdown arrow next to *Create secret gist* and click **Create secret gist** *(keep it secret/private)*.
4. Look at the browser address bar URL:
   ```text
   https://gist.github.com/<your-username>/<GIST_ID>
   ```
   The long string after your username (for example, `a1b2c3d4e5f678901234567890abcdef`) is your **Gist ID**.

---

### Step 3: Connect Your Second Device (Mobile / Laptop)
1. Install the same script in Tampermonkey on your second device.
2. Open **⚙️ Options** -> **☁️ Cross-Device Sync (GitHub Gist)**.
3. Enter **This device name** (e.g. `Mobile`), paste the **same GitHub Token** and **same Private Gist ID**, and click **Save & Sync Now**.
4. Both devices will now stay in sync, allow only one device to farm at once, and display **Start / Stop / Switch** controls in the **⚔️ Fight** tab.
