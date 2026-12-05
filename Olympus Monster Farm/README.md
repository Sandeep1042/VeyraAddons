# VeyraAddons – Olympus Monster Farm

A draggable desktop and mobile Tampermonkey userscript for automating **Olympus Regular Monster** fights (`W10`–`W17`) on DemonicScans / Veyra, complete with live resource bars, combat & Plague Event roulette tracking, and private GitHub Gist cross-device sync.

## Features

- ⚔️ **Automated Wave Priority Farming:** Set custom damage limits per monster across all 8 Olympus waves (`Hermes` W10 through `Hades` W17), reorder wave preference (`#1`–`#8`), and automatically return to top priority whenever lower waves clear.
- 🧠 **Smart Attack & Skill Handling:** Supports configurable slash sizing (`1–1,000` stamina), smart damage capping, class skills, mana potions, HP heal potions, and stamina potions (`Large`, `Small`, `Full`, `Adventurer's`, or smallest-first).
- 🎯 **EXP-Aware Looting:** Automatically loots downed monsters after passes (on target waves or all Olympus waves `W10–W17`), and optionally prioritizes looting for rank-up EXP before drinking a stamina potion when remaining EXP is below your configured percentage threshold.
- 📊 **Combat & Roulette Trackers:** Tracks kills, completions, loot count, level-ups, stamina potion usage, real-time Stamina / Heal / Mana + thin green EXP bar, and Plague Event (`event=14`) rat gains per stamina potion, per level-up, daily totals, and LSP/ASP ratios.
- ☁️ **Cross-Device Sync & Remote Control:** Syncs settings, tracker stats, and active sessions between Laptop and Mobile through your own private GitHub Gist, enforces single-active-device mutual exclusion (automatic takeover on Start + multi-tab locking), and adds **Start / Stop / Switch Device** buttons in the Fight tab.
- 🔄 **Reload Auto-Resume & Auto-Update:** Automatically resumes active runs after page reloads and supports Tampermonkey automatic updates via `@updateURL` / `@downloadURL`.

## Cross-Device Sync Setup (Optional)

1. Generate a GitHub Personal Access Token with **`gist`** permission.
2. Open the menu -> **⚙️ Options** -> **Cross-Device Sync (GitHub Gist)**.
3. On your first device (e.g. **Laptop**), enter a device name and your GitHub token, leave **Private Gist ID** blank, and click **Save & Sync Now** to auto-create a private Gist.
4. Copy that **Gist ID** and paste the same **Token** and **Gist ID** into your second device (e.g. **Mobile**).
