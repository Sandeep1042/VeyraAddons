// ==UserScript==
// @name         DemonicScans Event Roulette Tracker
// @namespace    https://demonicscans.org/
// @version      1.1.0
// @description  Standalone draggable Roulette Tracker & Auto-Roll that dynamically adapts to DemonicScans live mini-events, pull-tier drop rates, and cross-device Firebase sync
// @author       Sandeep1042
// @match        https://demonicscans.org/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        unsafeWindow
// @connect      firebaseio.com
// @connect      firebasedatabase.app
// @updateURL    https://raw.githubusercontent.com/Sandeep1042/VeyraAddons/main/Event%20Roulette%20Tracker/event-roulette-tracker.user.js
// @downloadURL  https://raw.githubusercontent.com/Sandeep1042/VeyraAddons/main/Event%20Roulette%20Tracker/event-roulette-tracker.user.js
// @homepageURL  https://github.com/Sandeep1042/VeyraAddons
// @supportURL   https://github.com/Sandeep1042/VeyraAddons/issues
// ==/UserScript==

(function () {
    'use strict';
    const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    if (window.__dsEventRouletteTracker || pageWin.__dsEventRouletteTracker) return;
    window.__dsEventRouletteTracker = true;
    pageWin.__dsEventRouletteTracker = true;

    const GAME_PAGE_RE = /\/(game_dash|active_wave|battle|gates|olympus|pvp|pets|inventory|merchant|guild|blacksmith|relics|stats|event_page|battle_pass)\.php/i;
    const isGamePage = Boolean(document.querySelector('.game-topbar')) || GAME_PAGE_RE.test(location.pathname);
    if (!isGamePage) return;

    // =========================================================================
    // Constants & Keys (Isolated from Olympus Monster Farm)
    // =========================================================================
    const POS_KEY = 'ds_evt_rl_pos_v1';
    const RL_KEY = 'ds_evt_roulette_state_v1';
    const CLOUD_CFG_KEY = 'ds_evt_rl_cloud_cfg_v1';
    const CLOUD_META_KEY = 'ds_evt_rl_cloud_meta_v1';
    const CLOUD_POLLER_KEY = 'ds_evt_rl_poller_v1';
    const CLOUD_BC_NAME = 'ds_evt_rl_sync_v1';
    const BRIDGE_BC_NAME = 'ds_event_tracker_bridge_v1';
    const TAB_ID = 'rl_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
    const DEFAULT_EVENT_ID = 15; // Winter Event: "The Winter That Stole Midnight"
    const LSP_ITEM_ID = 251;
    const ASP_ITEM_ID = 359;
    const SSP_ITEM_ID = 30;
    const MARGIN = 8;
    const DRAG_THRESHOLD = 6;
    const DEFAULT_POS = { edgeX: 'right', offsetX: 14, edgeY: 'bottom', offsetY: 132 };
    const SEVEN_DAYS_MS = 7 * 86400000;
    const rawFetch = pageWin.fetch.bind(pageWin);

    const DEFAULT_ITEM_NAMES = {
        30: 'Small Stamina Potion',
        32: 'Arcane Treat S',
        36: 'Arcane Treat XL',
        96: 'Arcane Treat M',
        108: 'Full Hp Potion',
        194: 'Hellfrost Reindeer Egg',
        251: 'Large Stamina Potion',
        359: 'Adventurer Stamina Potion',
        944: 'Norrik Egg',
        945: 'Eternal Ice Essence',
        90003: 'Midnight Sovereign'
    };

    // =========================================================================
    // Storage & Formatting Helpers
    // =========================================================================
    function loadJSON(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? { ...fallback, ...JSON.parse(raw) } : { ...fallback };
        } catch {
            return { ...fallback };
        }
    }

    function saveJSON(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch { /* ignore */ }
    }

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    const clock = () => new Date().toTimeString().slice(0, 8);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmt = n => Number(n || 0).toLocaleString();
    const pretty = s => String(s || '').replace(/[_-]+/g, ' ').replace(/\b([a-z])/g, (m, c) => c.toUpperCase());

    function getTodayKey() {
        const el = document.getElementById('server_time');
        if (el) {
            const ep = parseInt(el.getAttribute('data-epoch'), 10);
            const tz = parseInt(el.getAttribute('data-tzoff'), 10);
            if (Number.isFinite(ep) && Number.isFinite(tz)) {
                return new Date((ep + tz) * 1000).toISOString().slice(0, 10);
            }
        }
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    function prune7dHistory(arr, now = Date.now()) {
        const cutoff = now - SEVEN_DAYS_MS;
        return (Array.isArray(arr) ? arr : [])
            .filter(x => x && Number(x.ts) >= cutoff)
            .sort((a, b) => Number(b.ts) - Number(a.ts))
            .slice(0, 30);
    }

    function unionHistory7d(a, b, now = Date.now()) {
        const byId = new Map();
        [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])].forEach(item => {
            if (!item || !item.ts) return;
            const key = item.id || item.ts;
            if (!byId.has(key)) byId.set(key, item);
        });
        return prune7dHistory(Array.from(byId.values()), now);
    }

    function pruneDaily7d(dailyMap) {
        const out = {};
        const todayMs = Date.parse(getTodayKey() + 'T00:00:00Z');
        Object.entries(dailyMap || {}).forEach(([k, v]) => {
            const dMs = Date.parse(k + 'T00:00:00Z');
            if (Number.isFinite(dMs) && Number.isFinite(todayMs) && (todayMs - dMs) < SEVEN_DAYS_MS && (todayMs - dMs) >= -86400000) {
                out[k] = v;
            }
        });
        return out;
    }

    function maxNumMap(a = {}, b = {}) {
        const out = { ...a };
        Object.entries(b || {}).forEach(([k, v]) => {
            const n = Number(v) || 0;
            out[k] = Math.max(Number(out[k]) || 0, n);
        });
        return out;
    }

    // =========================================================================
    // Winter Event (Event 15) & Generic Event Roulette State
    // =========================================================================
    function extractEventIdsFromText(text) {
        const ids = [];
        const src = String(text || '').slice(0, 500000);
        const pats = [
            /event_roulette_preview\.php\?[^"'\s>]*?\bevent=(\d+)/gi,
            /event_page\.php\?[^"'\s>]*?\bevent=(\d+)/gi,
            /data-event(?:-id)?=["']?(\d+)/gi,
            /\bevent_?id["']?\s*[:=]\s*["']?(\d+)/gi
        ];
        pats.forEach(re => {
            re.lastIndex = 0;
            let m;
            while ((m = re.exec(src))) {
                const n = Number(m[1]);
                if (Number.isFinite(n) && n > 0 && !ids.includes(n)) ids.push(n);
            }
        });
        return ids;
    }

    function detectPageEventId() {
        const m = location.search.match(/[?&]event=(\d+)/i);
        if (m) return Number(m[1]) || null;
        const link = document.querySelector('a[href*="event_page.php?event="]');
        if (link) {
            const lm = String(link.getAttribute('href') || '').match(/event=(\d+)/i);
            if (lm) return Number(lm[1]) || null;
        }
        const domIds = extractEventIdsFromText(Array.from(document.scripts || []).filter(s => !s.src).map(s => s.textContent).join('\n'));
        return domIds.length ? domIds[0] : null;
    }

    const KNOWN_CURRENCIES = {
        wishes: ['Wishes', 'wish', 'Snowballs'],
        rats: ['Rats', 'rat', 'Rats'],
        tokens: ['Tokens', 'token', 'Tokens'],
        tickets: ['Tickets', 'ticket', 'Tickets'],
        shards: ['Shards', 'shard', 'Shards'],
        petals: ['Petals', 'petal', 'Petals'],
        embers: ['Embers', 'ember', 'Embers'],
        souls: ['Souls', 'soul', 'Souls'],
        stars: ['Stars', 'star', 'Stars'],
        coins: ['Coins', 'coin', 'Coins'],
        points: ['Points', 'point', 'Points']
    };
    const STATE_META_KEYS = new Set(['v', 'pulls', 'miss', 'claimed', 'pity_hits', 'reserved', 'gems', 'pity_limit', 'spins', 'level']);

    const DEFAULT_ROULETTE = {
        eventId: DEFAULT_EVENT_ID,
        eventName: 'Event 15',
        isLiveEvent: null,
        lastDiscoveryAt: 0,
        currencyKey: 'wishes',
        currencyName: 'Wishes',
        currencyUnit: 'wish',
        materialName: 'Snowballs',
        spinAction: '',
        lastBalance: null,
        lastSnowAvail: null,
        lastSnowSpent: null,
        lastPulls: null,
        lastPityMiss: null,
        pityLimit: 200,
        lastLspStock: null,
        lastAspStock: null,
        lastSspStock: null,
        lastKnownLevel: null,
        price: 1,
        lspOdds: 0.20,
        aspOdds: 0.05,
        sspOdds: 0.20,
        oddsAtPulls: 0,
        oddsTiers: [],
        totalEarned: 0,
        earnedFromPotions: 0,
        earnedFromLevelUps: 0,
        potionUses: 0,
        levelUps: 0,
        totalSpins: 0,
        spentOnWheel: 0,
        lspWon: 0,
        aspWon: 0,
        sspWon: 0,
        lastRollText: '',
        lastSyncAt: 0,
        itemNames: { ...DEFAULT_ITEM_NAMES },
        daily: {},
        potionLog: [],
        history: [],
        activeBatchId: null,
        updatedAt: 0,
        resetAt: 0
    };

    function loadRoulette() {
        const raw = loadJSON(RL_KEY, DEFAULT_ROULETTE);
        const r = { ...DEFAULT_ROULETTE, ...raw };
        r.eventId = Number(r.eventId) > 0 ? Number(r.eventId) : DEFAULT_EVENT_ID;
        r.oddsTiers = Array.isArray(r.oddsTiers) ? r.oddsTiers : [];
        r.daily = pruneDaily7d(r.daily);
        r.itemNames = { ...DEFAULT_ITEM_NAMES, ...(r.itemNames || {}) };
        r.potionLog = Array.isArray(r.potionLog) ? r.potionLog.slice(0, 40) : [];
        r.history = prune7dHistory(r.history);
        r.updatedAt = Number(r.updatedAt) || 0;
        r.resetAt = Number(r.resetAt) || 0;
        return r;
    }

    let roulette = loadRoulette();
    let posState = loadJSON(POS_KEY, DEFAULT_POS);
    let isOpen = false;
    let activeTab = 'wheel';
    let userSelectedTab = false;

    const saveRoulette = (fromRemote = false) => {
        if (!fromRemote) roulette.updatedAt = Date.now();
        saveJSON(RL_KEY, roulette);
        if (!fromRemote && typeof onLocalStateMutated === 'function') onLocalStateMutated();
    };

    const getWheelUrl = (evtId = roulette.eventId || DEFAULT_EVENT_ID) => `/event_roulette_preview.php?event=${encodeURIComponent(evtId)}&board=live`;

    function ensureDailyBucket(dateKey = getTodayKey()) {
        roulette.daily = pruneDaily7d(roulette.daily);
        if (!roulette.daily[dateKey]) {
            roulette.daily[dateKey] = {
                earned: 0,
                stamPotions: 0,
                levelUps: 0,
                earnedFromPotions: 0,
                earnedFromLevelUps: 0,
                spins: 0,
                lspWon: 0,
                aspWon: 0,
                sspWon: 0,
                rewards: {}
            };
        }
        if (!roulette.daily[dateKey].rewards || typeof roulette.daily[dateKey].rewards !== 'object') {
            roulette.daily[dateKey].rewards = {};
        }
        return roulette.daily[dateKey];
    }

    function parseOddRate(raw, fallback) {
        const n = Number(raw);
        if (!Number.isFinite(n) || n <= 0) return fallback;
        return n > 1 ? n / 100 : n;
    }

    function detectCurrencyKey(st) {
        if (!st || typeof st !== 'object') return '';
        for (const k of Object.keys(KNOWN_CURRENCIES)) {
            if (st[k] !== undefined && Number.isFinite(Number(st[k]))) return k;
        }
        for (const [k, v] of Object.entries(st)) {
            if (!STATE_META_KEYS.has(k) && typeof v === 'number' && Number.isFinite(v)) return k;
        }
        return '';
    }

    function normalizeOddsTiers(rawTiers) {
        if (!Array.isArray(rawTiers)) return [];
        return rawTiers
            .filter(t => t && Number.isFinite(Number(t.after)) && t.overrides && typeof t.overrides === 'object')
            .map(t => ({ after: Number(t.after), overrides: { ...t.overrides } }))
            .sort((a, b) => a.after - b.after);
    }

    function getActiveWheelRates() {
        const curPulls = Number(roulette.lastPulls) || 0;
        const oddsAtPulls = Number(roulette.oddsAtPulls ?? curPulls);
        let lspRate = roulette.lspOdds || 0.20;
        let aspRate = roulette.aspOdds || 0.05;
        let sspRate = roulette.sspOdds || 0.20;
        const tiers = Array.isArray(roulette.oddsTiers) ? roulette.oddsTiers : [];
        tiers.forEach(t => {
            if (curPulls >= t.after && (t.after > oddsAtPulls || curPulls !== oddsAtPulls)) {
                if (t.overrides[LSP_ITEM_ID] != null) lspRate = parseOddRate(t.overrides[LSP_ITEM_ID], lspRate);
                if (t.overrides[ASP_ITEM_ID] != null) aspRate = parseOddRate(t.overrides[ASP_ITEM_ID], aspRate);
                if (t.overrides[SSP_ITEM_ID] != null) sspRate = parseOddRate(t.overrides[SSP_ITEM_ID], sspRate);
            }
        });
        const nextTier = tiers.find(t => curPulls < t.after) || null;
        return { lspRate, aspRate, sspRate, curPulls, nextTier };
    }

    function extractWheelMeta(j) {
        if (!j || typeof j !== 'object') return;
        if (j.state) {
            const cKey = detectCurrencyKey(j.state);
            if (cKey) {
                roulette.currencyKey = cKey;
                const known = KNOWN_CURRENCIES[cKey];
                const cfgCurName = j.config && j.config.currency != null && j.config.items && j.config.items[j.config.currency]?.name
                    ? String(j.config.items[j.config.currency].name)
                    : '';
                if (known) {
                    roulette.currencyName = known[0];
                    roulette.currencyUnit = known[1];
                    roulette.materialName = known[2];
                } else {
                    const disp = cfgCurName || pretty(cKey);
                    roulette.currencyName = disp;
                    roulette.currencyUnit = cKey.replace(/(?:es|s)$/i, '').toLowerCase() || cKey.toLowerCase();
                    roulette.materialName = j.court ? 'Materials' : disp;
                }
            }
            if (j.state.pulls !== undefined && Number.isFinite(Number(j.state.pulls))) {
                roulette.oddsAtPulls = Number(j.state.pulls);
            }
        }
        if (j.config && Number(j.config.price) > 0) roulette.price = Number(j.config.price);
        if (j.config && Array.isArray(j.config.odds_tiers)) roulette.oddsTiers = normalizeOddsTiers(j.config.odds_tiers);
        if (Number(j.pity_limit) > 0) roulette.pityLimit = Number(j.pity_limit);
        else if (j.config && Number(j.config.pity) > 0) roulette.pityLimit = Number(j.config.pity);
        if (j.config && j.config.ultimate && j.config.items && j.config.items[j.config.ultimate]?.name && !roulette.eventName) {
            roulette.eventName = `${j.config.items[j.config.ultimate].name} Event`;
        }

        if (j.config && j.config.items && typeof j.config.items === 'object') {
            Object.entries(j.config.items).forEach(([id, info]) => {
                if (info && info.name) roulette.itemNames[id] = String(info.name);
            });
        }
        if (Array.isArray(j.rewards)) {
            j.rewards.forEach(item => {
                const rid = item && (item.item_id ?? item.id);
                if (rid != null && item.name) roulette.itemNames[rid] = String(item.name);
            });
        }
        if (j.odds) {
            if (Array.isArray(j.odds)) {
                const l = j.odds.find(x => Number(x.id ?? x.item_id) === LSP_ITEM_ID);
                const a = j.odds.find(x => Number(x.id ?? x.item_id) === ASP_ITEM_ID);
                const s = j.odds.find(x => Number(x.id ?? x.item_id) === SSP_ITEM_ID);
                if (l) roulette.lspOdds = parseOddRate(l.odds ?? l.chance ?? l.pct ?? l.rate, roulette.lspOdds);
                if (a) roulette.aspOdds = parseOddRate(a.odds ?? a.chance ?? a.pct ?? a.rate, roulette.aspOdds);
                if (s) roulette.sspOdds = parseOddRate(s.odds ?? s.chance ?? s.pct ?? s.rate, roulette.sspOdds);
            } else if (typeof j.odds === 'object') {
                if (j.odds[LSP_ITEM_ID] != null) roulette.lspOdds = parseOddRate(j.odds[LSP_ITEM_ID], roulette.lspOdds);
                if (j.odds[ASP_ITEM_ID] != null) roulette.aspOdds = parseOddRate(j.odds[ASP_ITEM_ID], roulette.aspOdds);
                if (j.odds[SSP_ITEM_ID] != null) roulette.sspOdds = parseOddRate(j.odds[SSP_ITEM_ID], roulette.sspOdds);
            }
        }
    }

    function readBalanceFromState(st) {
        if (!st || typeof st !== 'object') return NaN;
        if (roulette.currencyKey && st[roulette.currencyKey] !== undefined) return Number(st[roulette.currencyKey]);
        const cKey = detectCurrencyKey(st);
        return cKey ? Number(st[cKey]) : NaN;
    }

    function creditEarnedCurrency(earned) {
        if (!(earned > 0)) return;
        const today = ensureDailyBucket();
        roulette.totalEarned += earned;
        today.earned += earned;
        const active = roulette.potionLog.find(x => x.id === roulette.activeBatchId);
        if (active) {
            active.earned += earned;
            if (active.sourceType === 'levelup') {
                roulette.earnedFromLevelUps = (roulette.earnedFromLevelUps || 0) + earned;
                today.earnedFromLevelUps = (today.earnedFromLevelUps || 0) + earned;
            } else if (active.sourceType === 'potion' || active.isPotion) {
                roulette.earnedFromPotions = (roulette.earnedFromPotions || 0) + earned;
                today.earnedFromPotions = (today.earnedFromPotions || 0) + earned;
            }
        }
    }

    function handleWheelPayload(j, isSpin = false) {
        if (!j || !j.ok || !j.state) return;
        roulette.isLiveEvent = true;
        extractWheelMeta(j);
        const newBal = readBalanceFromState(j.state);
        const newPulls = Number(j.state.pulls);
        const newMiss = j.state.miss !== undefined ? Number(j.state.miss) : roulette.lastPityMiss;
        const hasCourt = Boolean(j.court && typeof j.court === 'object');
        const newSnowAvail = hasCourt && j.court.available !== undefined ? Number(j.court.available) : roulette.lastSnowAvail;
        const newSnowSpent = hasCourt && j.court.spent !== undefined ? Number(j.court.spent) : roulette.lastSnowSpent;
        const newLsp = j.stock && j.stock[LSP_ITEM_ID] != null ? Number(j.stock[LSP_ITEM_ID]) : roulette.lastLspStock;
        const newAsp = j.stock && j.stock[ASP_ITEM_ID] != null ? Number(j.stock[ASP_ITEM_ID]) : roulette.lastAspStock;
        const newSsp = j.stock && j.stock[SSP_ITEM_ID] != null ? Number(j.stock[SSP_ITEM_ID]) : roulette.lastSspStock;
        const price = roulette.price || 1;
        const today = ensureDailyBucket();

        const convertedToWishes = (roulette.lastSnowSpent !== null && Number.isFinite(newSnowSpent))
            ? Math.max(0, newSnowSpent - roulette.lastSnowSpent)
            : 0;
        const rawSnowEarned = (roulette.lastSnowAvail !== null && Number.isFinite(newSnowAvail))
            ? Math.max(0, (newSnowAvail - roulette.lastSnowAvail) + convertedToWishes)
            : 0;

        let spinCost = 0;
        if (isSpin && Array.isArray(j.result) && j.result.length) {
            const getEntryId = entry => (entry && typeof entry === 'object' ? (entry.item_id ?? entry.id) : entry);
            const spins = j.result.length;
            spinCost = spins * price;
            const lsp = j.result.filter(entry => Number(getEntryId(entry)) === LSP_ITEM_ID).length;
            const asp = j.result.filter(entry => Number(getEntryId(entry)) === ASP_ITEM_ID).length;
            const ssp = j.result.filter(entry => Number(getEntryId(entry)) === SSP_ITEM_ID).length;
            roulette.totalSpins += spins;
            roulette.spentOnWheel += spinCost;
            roulette.lspWon += lsp;
            roulette.aspWon += asp;
            roulette.sspWon = (roulette.sspWon || 0) + ssp;
            today.spins += spins;
            today.lspWon += lsp;
            today.aspWon += asp;
            today.sspWon = (today.sspWon || 0) + ssp;

            const counts = {};
            if (!today.rewards || typeof today.rewards !== 'object') today.rewards = {};
            j.result.forEach(entry => {
                const id = getEntryId(entry);
                const rawNm = entry && typeof entry === 'object' && entry.name ? String(entry.name) : '';
                const nm = rawNm || (id != null ? roulette.itemNames[id] : '') || (id != null ? `Item #${id}` : 'Reward');
                counts[nm] = (counts[nm] || 0) + 1;
                today.rewards[nm] = (today.rewards[nm] || 0) + 1;
            });
            roulette.lastRollText = Object.entries(counts).map(([n, c]) => `${c}× ${n}`).join(', ');
        } else if (roulette.lastPulls !== null && Number.isFinite(newPulls)) {
            spinCost = Math.max(0, newPulls - roulette.lastPulls) * price;
        }

        // Prevent double-counting Snowballs converted 1:1 into Winter Wishes via Guild Snowman build
        const directWishGained = (roulette.lastBalance !== null && Number.isFinite(newBal))
            ? Math.max(0, (newBal - roulette.lastBalance) + spinCost - convertedToWishes)
            : 0;
        const gainedNow = rawSnowEarned + directWishGained;
        if (gainedNow > 0) creditEarnedCurrency(gainedNow);

        if (Number.isFinite(newBal)) roulette.lastBalance = newBal;
        if (Number.isFinite(newPulls)) roulette.lastPulls = newPulls;
        if (Number.isFinite(newMiss)) roulette.lastPityMiss = newMiss;
        if (Number.isFinite(newSnowAvail)) roulette.lastSnowAvail = newSnowAvail;
        if (Number.isFinite(newSnowSpent)) roulette.lastSnowSpent = newSnowSpent;
        if (Number.isFinite(newLsp)) roulette.lastLspStock = newLsp;
        if (Number.isFinite(newAsp)) roulette.lastAspStock = newAsp;
        if (Number.isFinite(newSsp)) roulette.lastSspStock = newSsp;
        roulette.lastSyncAt = Date.now();
        saveRoulette();
    }

    function startPotionBatch(label, sourceType = 'potion', count = 1) {
        const today = ensureDailyBucket();
        if (sourceType === 'levelup') {
            roulette.levelUps = (roulette.levelUps || 0) + count;
            today.levelUps = (today.levelUps || 0) + count;
        } else {
            roulette.potionUses = (roulette.potionUses || 0) + count;
            today.stamPotions = (today.stamPotions || 0) + count;
        }
        const batch = {
            id: Date.now() + Math.floor(Math.random() * 1000),
            time: clock(),
            dateKey: getTodayKey(),
            potionName: label || (sourceType === 'levelup' ? 'Level Up' : 'Stamina Potion'),
            sourceType,
            isPotion: sourceType === 'potion',
            earned: 0
        };
        roulette.potionLog.unshift(batch);
        if (roulette.potionLog.length > 40) roulette.potionLog.length = 40;
        roulette.activeBatchId = batch.id;
        saveRoulette();
    }

    let levelUpQueue = Promise.resolve();
    let deferBootLevelCheck = false;
    function handleObservedLevel(newLevel, { isInitialDom = false } = {}) {
        if (!Number.isFinite(newLevel) || newLevel <= 0) return null;
        if (isInitialDom && deferBootLevelCheck) return null;
        if (roulette.lastKnownLevel === null || roulette.lastKnownLevel === undefined) {
            roulette.lastKnownLevel = newLevel;
            saveRoulette();
            return null;
        }
        if (newLevel <= roulette.lastKnownLevel) return null;

        const diff = newLevel - roulette.lastKnownLevel;
        roulette.lastKnownLevel = newLevel;
        saveRoulette();

        levelUpQueue = levelUpQueue.then(async () => {
            await syncWheelState(true);
            startPotionBatch(`Level Up (LV ${newLevel})`, 'levelup', diff);
            if (typeof paint === 'function') paint();
        }).catch(() => {});
        return levelUpQueue;
    }

    function checkDomLevel(doc = document, { isInitialDom = false } = {}) {
        const lvEl = doc.querySelector('.gtb-level');
        if (!lvEl) return;
        const m = lvEl.textContent.replace(/,/g, '').match(/\d+/);
        const lv = m ? parseInt(m[0], 10) : NaN;
        if (Number.isFinite(lv) && lv > 0) handleObservedLevel(lv, { isInitialDom });
    }

    function archiveCurrentEventIfNonEmpty(now = Date.now()) {
        const hasData = (roulette.totalSpins || 0) > 0 || (roulette.totalEarned || 0) > 0
            || (roulette.potionUses || 0) > 0 || (roulette.levelUps || 0) > 0
            || (roulette.lspWon || 0) > 0 || (roulette.aspWon || 0) > 0;
        if (!hasData) return prune7dHistory(roulette.history, now);
        const prevHist = prune7dHistory(roulette.history, now);
        const rewardTotals = {};
        Object.values(pruneDaily7d(roulette.daily)).forEach(d => {
            Object.entries((d && d.rewards) || {}).forEach(([k, v]) => {
                rewardTotals[k] = (rewardTotals[k] || 0) + (Number(v) || 0);
            });
        });
        prevHist.unshift({
            id: now,
            ts: now,
            eventId: roulette.eventId,
            eventName: roulette.eventName || `Event ${roulette.eventId}`,
            dateKey: getTodayKey(),
            time: clock(),
            earned: roulette.totalEarned || 0,
            pots: roulette.potionUses || 0,
            lvls: roulette.levelUps || 0,
            spins: roulette.totalSpins || 0,
            lsp: roulette.lspWon || 0,
            asp: roulette.aspWon || 0,
            rewards: rewardTotals
        });
        return prune7dHistory(prevHist, now);
    }

    function switchToEvent(newEventId, meta = {}) {
        const idNum = Number(newEventId);
        if (!Number.isFinite(idNum) || idNum <= 0) return;
        if (idNum === roulette.eventId) {
            if (meta.eventName && meta.eventName !== roulette.eventName) {
                roulette.eventName = meta.eventName;
                saveRoulette();
            }
            return;
        }
        const now = Date.now();
        const keepLv = roulette.lastKnownLevel;
        const archivedHist = archiveCurrentEventIfNonEmpty(now);
        const keptDaily = pruneDaily7d(roulette.daily);
        // Keep past 7d daily rewards history while resetting active run balances & counters cleanly for the new mini-event
        Object.values(keptDaily).forEach(d => {
            if (d) {
                d.earned = 0; d.stamPotions = 0; d.levelUps = 0;
                d.earnedFromPotions = 0; d.earnedFromLevelUps = 0;
                d.spins = 0; d.lspWon = 0; d.aspWon = 0; d.sspWon = 0;
            }
        });
        roulette = {
            ...DEFAULT_ROULETTE,
            eventId: idNum,
            eventName: meta.eventName || `Event ${idNum}`,
            isLiveEvent: true,
            lastDiscoveryAt: now,
            lastKnownLevel: keepLv,
            currencyKey: '',
            currencyName: 'Points',
            currencyUnit: 'point',
            materialName: 'Points',
            spinAction: '',
            daily: keptDaily,
            potionLog: [],
            history: archivedHist,
            updatedAt: now,
            resetAt: now
        };
        autoRoll.target = 0;
        autoRoll.done = 0;
        autoRoll.spent = 0;
        autoRoll.status = '';
        autoRoll.counts = {};
        saveRoulette();
        if (typeof syncCloudInputs === 'function') syncCloudInputs();
    }

    async function probeEventWheel(evtId) {
        try {
            const res = await rawFetch(`${getWheelUrl(evtId)}&_=${Date.now()}`, { credentials: 'same-origin', cache: 'no-store' });
            if (!res.ok) return null;
            const j = await res.json();
            if (j && j.ok && j.state) return j;
            return null;
        } catch {
            return null;
        }
    }

    let discoveryInFlight = null;
    async function discoverActiveEvent(force = false) {
        if (!force && roulette.lastDiscoveryAt && (Date.now() - roulette.lastDiscoveryAt) < 120000) {
            return { live: roulette.isLiveEvent, eventId: roulette.eventId };
        }
        if (discoveryInFlight) return discoveryInFlight;
        discoveryInFlight = (async () => {
            try {
                const candidates = [];
                let foundName = '';
                const pushCand = n => {
                    const num = Number(n);
                    if (Number.isFinite(num) && num > 0 && !candidates.includes(num)) candidates.push(num);
                };

                const pageId = detectPageEventId();
                if (pageId) pushCand(pageId);

                const parseEventHtml = htmlText => {
                    if (!htmlText) return { closed: false, ids: [], title: '' };
                    const closed = /gate is closed|no event available|no active event|event has ended/i.test(htmlText);
                    const ids = extractEventIdsFromText(htmlText);
                    let title = '';
                    try {
                        const doc = new DOMParser().parseFromString(htmlText, 'text/html');
                        const h = (doc.querySelector('.event-title,.hero-title,h1')?.textContent || '').trim();
                        const t = (doc.querySelector('title')?.textContent || '').replace(/\s*\|\s*(?:Veyra|DemonicScans).*$/i, '').trim();
                        const candidate = h || t;
                        if (candidate && !/gate is closed|404|error/i.test(candidate)) title = candidate;
                    } catch { /* ignore */ }
                    return { closed, ids, title };
                };

                for (const url of [`/event_page.php?_=${Date.now()}`, `/game_dash.php?_=${Date.now()}`]) {
                    try {
                        const res = await rawFetch(url, { credentials: 'same-origin', cache: 'no-store' });
                        if (res.ok) {
                            const txt = await res.text();
                            const info = parseEventHtml(txt);
                            info.ids.forEach(pushCand);
                            if (url.includes('event_page') && !info.closed && info.title && !foundName) foundName = info.title;
                        }
                    } catch { /* ignore */ }
                }

                if (roulette.eventId) {
                    pushCand(roulette.eventId);
                    pushCand(roulette.eventId + 1);
                } else {
                    pushCand(DEFAULT_EVENT_ID);
                }

                for (const id of candidates) {
                    const j = await probeEventWheel(id);
                    if (j) {
                        if (id !== roulette.eventId) {
                            switchToEvent(id, { eventName: foundName || `Event ${id}` });
                        } else {
                            if (foundName && foundName !== roulette.eventName) roulette.eventName = foundName;
                            roulette.isLiveEvent = true;
                        }
                        roulette.lastDiscoveryAt = Date.now();
                        handleWheelPayload(j, false);
                        if (typeof paint === 'function') paint();
                        return { live: true, eventId: id, payload: j };
                    }
                }

                // No live roulette event active right now
                const wasLive = roulette.isLiveEvent !== false;
                roulette.isLiveEvent = false;
                roulette.lastDiscoveryAt = Date.now();
                saveRoulette();
                if (wasLive && !userSelectedTab && !autoRoll.on && typeof switchTab === 'function') {
                    switchTab('stats', { programmatic: true });
                } else if (typeof paint === 'function') {
                    paint();
                }
                return { live: false, eventId: roulette.eventId, payload: null };
            } finally {
                discoveryInFlight = null;
            }
        })();
        return discoveryInFlight;
    }

    let syncInFlight = null;
    async function syncWheelState(force = false) {
        if (!force && Date.now() - (roulette.lastSyncAt || 0) < 4000) return null;
        if (syncInFlight) return syncInFlight;
        syncInFlight = (async () => {
            try {
                checkDomLevel(document);
                if (roulette.isLiveEvent === false && !force) {
                    return null;
                }
                const j = await probeEventWheel(roulette.eventId);
                if (j) {
                    roulette.isLiveEvent = true;
                    handleWheelPayload(j, false);
                    if (typeof paint === 'function') paint();
                    return j;
                }
                const disc = await discoverActiveEvent(true);
                return disc ? disc.payload : null;
            } catch {
                return null;
            } finally {
                syncInFlight = null;
            }
        })();
        return syncInFlight;
    }

    let syncTimer = null;
    function scheduleWheelSync() {
        if (syncTimer) return;
        syncTimer = setTimeout(() => {
            syncTimer = null;
            syncWheelState(false);
        }, 1200);
    }

    // =========================================================================
    // Auto-Roll Engine (Winter Event 15 + Generic Roulette Action Auto-Detect)
    // =========================================================================
    const autoRoll = {
        on: false,
        stopReq: false,
        target: 0,
        done: 0,
        spent: 0,
        status: '',
        counts: {}
    };

    function recordAutoRollWins(resultArr) {
        if (!Array.isArray(resultArr)) return;
        resultArr.forEach(entry => {
            const id = entry && typeof entry === 'object' ? (entry.item_id ?? entry.id) : entry;
            const rawName = entry && typeof entry === 'object' && entry.name ? String(entry.name) : '';
            const name = rawName || (id != null ? roulette.itemNames[id] : '') || (id != null ? `Item #${id}` : 'Reward');
            autoRoll.counts[name] = (autoRoll.counts[name] || 0) + 1;
        });
    }

    function stopAutoRoll() {
        if (!autoRoll.on) return;
        autoRoll.stopReq = true;
        autoRoll.status = 'Stopping…';
        paint();
    }

    async function startAutoRoll(requestedRolls) {
        if (autoRoll.on) {
            stopAutoRoll();
            return;
        }
        const totalTarget = Math.max(1, Math.floor(Number(requestedRolls) || 0));
        if (!totalTarget) {
            autoRoll.status = 'Enter how many rolls to run (at least 1).';
            paint();
            return;
        }

        autoRoll.on = true;
        autoRoll.stopReq = false;
        autoRoll.target = totalTarget;
        autoRoll.done = 0;
        autoRoll.spent = 0;
        autoRoll.counts = {};
        autoRoll.status = 'Syncing wheel state…';
        paint();

        try {
            const info = await syncWheelState(true);
            if (!info || !info.ok || !info.csrf || !info.state) {
                autoRoll.status = roulette.isLiveEvent === false ? 'No live event active right now.' : `Could not load Event ${roulette.eventId} roulette state.`;
                return;
            }
            let curCsrf = info.csrf;
            let curVer = info.state.v;
            let curBal = readBalanceFromState(info.state);
            let price = roulette.price || 1;
            let staleRetries = 0;

            const actionCandidates = [];
            [roulette.spinAction, roulette.currencyUnit, roulette.currencyKey, 'wish', 'wishes', 'roll', 'spin', 'rat', 'play']
                .filter(Boolean)
                .forEach(a => { const s = String(a).toLowerCase(); if (!actionCandidates.includes(s)) actionCandidates.push(s); });
            let actIdx = 0;

            while (autoRoll.done < autoRoll.target && !autoRoll.stopReq) {
                const unitLabel = roulette.currencyName.toLowerCase();
                if (Number.isFinite(curBal) && curBal < price) {
                    autoRoll.status = `Out of ${unitLabel} after ${fmt(autoRoll.done)} roll${autoRoll.done === 1 ? '' : 's'}.`;
                    break;
                }
                const remaining = autoRoll.target - autoRoll.done;
                const canTen = remaining >= 10 && (!Number.isFinite(curBal) || curBal >= price * 10);
                const batch = canTen ? 10 : 1;
                const currentAction = actionCandidates[actIdx] || actionCandidates[0];

                const body = new URLSearchParams({
                    csrf: curCsrf,
                    version: String(curVer),
                    action: currentAction
                });
                if (batch > 1) body.set('quantity', String(batch));

                autoRoll.status = `Rolling ${fmt(autoRoll.done)} / ${fmt(autoRoll.target)}…`;
                paint();

                const res = await rawFetch(getWheelUrl(), {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: body.toString()
                });
                let j = null;
                try { j = await res.json(); } catch { j = null; }

                if (!j || !j.ok) {
                    const msg = String((j && j.message) || `HTTP ${res.status}`);
                    if (/slow|rate|limit|429/i.test(msg) || res.status === 429) {
                        autoRoll.status = `Rate limited (${fmt(autoRoll.done)} / ${fmt(autoRoll.target)}), waiting…`;
                        paint();
                        await sleep(750);
                        continue;
                    }
                    if (!roulette.spinAction && /invalid|unknown|bad\s*action|unsupported/i.test(msg) && actIdx + 1 < actionCandidates.length) {
                        actIdx++;
                        continue;
                    }
                    if (/version|csrf|stale|expired|reload|refresh/i.test(msg) && staleRetries < 3) {
                        staleRetries++;
                        const refreshed = await syncWheelState(true);
                        if (refreshed && refreshed.ok && refreshed.csrf && refreshed.state) {
                            curCsrf = refreshed.csrf;
                            curVer = refreshed.state.v;
                            curBal = readBalanceFromState(refreshed.state);
                            price = roulette.price || price;
                            continue;
                        }
                    }
                    autoRoll.status = `Stopped at ${fmt(autoRoll.done)} / ${fmt(autoRoll.target)}: ${msg}`;
                    break;
                }

                if (roulette.spinAction !== currentAction) {
                    roulette.spinAction = currentAction;
                    saveRoulette();
                }
                staleRetries = 0;
                handleWheelPayload(j, true);
                const rolledNow = Array.isArray(j.result) && j.result.length ? j.result.length : batch;
                recordAutoRollWins(j.result);
                autoRoll.done += rolledNow;
                autoRoll.spent += rolledNow * price;
                if (j.csrf) curCsrf = j.csrf;
                if (j.state && j.state.v !== undefined) curVer = j.state.v;
                const nextBal = readBalanceFromState(j.state);
                if (Number.isFinite(nextBal)) curBal = nextBal;
                price = roulette.price || price;

                autoRoll.status = autoRoll.done >= autoRoll.target
                    ? `Finished ${fmt(autoRoll.done)} roll${autoRoll.done === 1 ? '' : 's'} (-${fmt(autoRoll.spent)} ${roulette.currencyName.toLowerCase()})`
                    : `Rolling ${fmt(autoRoll.done)} / ${fmt(autoRoll.target)}…`;
                paint();

                if (autoRoll.done < autoRoll.target && !autoRoll.stopReq) {
                    await sleep(180);
                }
            }

            if (autoRoll.stopReq && autoRoll.done < autoRoll.target) {
                autoRoll.status = `Stopped at ${fmt(autoRoll.done)} / ${fmt(autoRoll.target)} (-${fmt(autoRoll.spent)} ${roulette.currencyName.toLowerCase()})`;
            }
        } catch (e) {
            autoRoll.status = `Error at ${fmt(autoRoll.done)}: ${e.message || String(e)}`;
        } finally {
            autoRoll.on = false;
            autoRoll.stopReq = false;
            paint();
        }
    }

    // =========================================================================
    // Bridges & Fetch Hooks (Works Standalone + Paired with Olympus Monster Farm)
    // =========================================================================
    const knownPotionsById = {};
    function cacheDomPotions(doc = document) {
        doc.querySelectorAll('.potion-card').forEach(c => {
            const name = ((c.querySelector('.potion-name span') || c.querySelector('.potion-name') || {}).textContent || '').trim();
            const id = c.getAttribute('data-inv-id') || c.getAttribute('data-item-id') || '';
            if (name && id) knownPotionsById[id] = name;
        });
    }
    cacheDomPotions(document);

    function handleBridgeEvent(evDetail) {
        if (!evDetail || typeof evDetail !== 'object') return;
        if (evDetail.type === 'potion_used') {
            syncWheelState(true).then(() => {
                startPotionBatch(evDetail.name || 'Stamina Potion', 'potion', Number(evDetail.count) || 1);
                paint();
            });
        } else if (evDetail.type === 'level_up' && Number(evDetail.level) > 0) {
            handleObservedLevel(Number(evDetail.level));
        } else if (evDetail.type === 'damage' || evDetail.type === 'loot') {
            scheduleWheelSync();
        }
    }

    window.addEventListener('ds_olympus_tracker_ev', ev => handleBridgeEvent(ev && ev.detail));
    const bridgeBc = typeof BroadcastChannel === 'function' ? new BroadcastChannel(BRIDGE_BC_NAME) : null;
    if (bridgeBc) {
        bridgeBc.onmessage = ev => handleBridgeEvent(ev && ev.data);
    }

    if (!pageWin.__dsRouletteFetchHooked) {
        pageWin.__dsRouletteFetchHooked = true;
        const prevPageFetch = pageWin.fetch.bind(pageWin);
        pageWin.fetch = async function (...args) {
            const url = String(typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '');
            const init = args[1] || {};
            const method = String(init.method || 'GET').toUpperCase();
            const res = await prevPageFetch(...args);
            try {
                if (/event_roulette_preview\.php/i.test(url)) {
                    const bodyStr = typeof init.body === 'string' ? init.body : (init.body instanceof URLSearchParams ? init.body.toString() : '');
                    const params = new URLSearchParams(bodyStr);
                    const postedAction = params.get('action') || '';
                    const isSpin = method === 'POST' && Boolean(postedAction);
                    res.clone().json().then(j => {
                        if (isSpin && j && j.ok && Array.isArray(j.result) && j.result.length) {
                            roulette.spinAction = postedAction;
                        }
                        handleWheelPayload(j, isSpin && Boolean(j && Array.isArray(j.result) && j.result.length));
                        paint();
                    }).catch(() => {});
                } else if (/event_page\.php/i.test(url) && method === 'POST') {
                    scheduleWheelSync();
                } else if (/\/(damage|user_heal_potion|loot)\.php/i.test(url)) {
                    scheduleWheelSync();
                } else if (/\/use_item\.php/i.test(url) && method === 'POST') {
                    cacheDomPotions(document);
                    const bodyStr = typeof init.body === 'string' ? init.body : (init.body instanceof URLSearchParams ? init.body.toString() : '');
                    const invId = new URLSearchParams(bodyStr).get('inv_id') || '';
                    const potName = knownPotionsById[invId] || '';
                    res.clone().text().then(t => {
                        if ((/success/i.test(t) || (t.trim() !== '' && !/error|fail|invalid|not enough|not found/i.test(t))) && invId && /stamina/i.test(potName)) {
                            syncWheelState(true).then(() => {
                                startPotionBatch(potName);
                                paint();
                            });
                        }
                    }).catch(() => {});
                }
            } catch { /* ignore observer errors */ }
            return res;
        };
    }

    // =========================================================================
    // Dedicated Cross-Device Cloud Sync (Firebase RTDB)
    // =========================================================================
    const CLOUD_ACTIVE_POLL_MS = 4000;
    const CLOUD_IDLE_POLL_MS = 8000;
    const CLOUD_MIN_WRITE_GAP_MS = 4000;
    const TAB_POLLER_TTL_MS = 14000;

    const defaultDeviceName = () => (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ? 'Mobile' : 'Laptop');

    function normalizeDbUrl(raw) {
        let s = String(raw || '').trim();
        if (!s) return '';
        if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
        return s.replace(/\/+$/, '').replace(/\.json$/i, '');
    }

    function normalizeRoomKey(raw) {
        const clean = String(raw || 'main').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
        return clean || 'main';
    }

    function loadCloudCfg() {
        const raw = loadJSON(CLOUD_CFG_KEY, {});
        const out = {
            dbUrl: normalizeDbUrl(raw.dbUrl || ''),
            roomKey: normalizeRoomKey(raw.roomKey || 'main'),
            authSecret: String(raw.authSecret || '').trim(),
            deviceId: String(raw.deviceId || '').trim(),
            deviceName: String(raw.deviceName || '').trim() || defaultDeviceName()
        };
        if (!out.deviceId) {
            out.deviceId = 'dev_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
            saveJSON(CLOUD_CFG_KEY, out);
        }
        return out;
    }

    function loadCloudMeta() {
        const raw = loadJSON(CLOUD_META_KEY, {});
        return {
            lastSyncAt: Number(raw.lastSyncAt) || 0,
            lastWriteAt: Number(raw.lastWriteAt) || 0,
            etag: String(raw.etag || ''),
            lastRemoteDoc: raw.lastRemoteDoc && typeof raw.lastRemoteDoc === 'object' ? raw.lastRemoteDoc : null,
            lastError: String(raw.lastError || ''),
            devices: raw.devices && typeof raw.devices === 'object' ? raw.devices : {}
        };
    }

    let cloudCfg = loadCloudCfg();
    let cloudMeta = loadCloudMeta();
    const saveCloudCfg = () => saveJSON(CLOUD_CFG_KEY, cloudCfg);
    const saveCloudMeta = () => {
        saveJSON(CLOUD_META_KEY, cloudMeta);
        broadcastTabSync('meta');
    };
    const isCloudConfigured = () => Boolean(normalizeDbUrl(cloudCfg.dbUrl));

    function firebaseUrl(subPath = '') {
        const base = normalizeDbUrl(cloudCfg.dbUrl);
        if (!base) return '';
        const room = normalizeRoomKey(cloudCfg.roomKey);
        const sub = subPath ? '/' + subPath.replace(/^\/+/, '') : '';
        const authQ = cloudCfg.authSecret ? `?auth=${encodeURIComponent(cloudCfg.authSecret)}` : '';
        return `${base}/event_roulette_sync/${encodeURIComponent(room)}${sub}.json${authQ}`;
    }

    const cloudBc = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CLOUD_BC_NAME) : null;
    function broadcastTabSync(kind) {
        if (!cloudBc) return;
        try { cloudBc.postMessage({ tabId: TAB_ID, kind, ts: Date.now() }); } catch { /* ignore */ }
    }

    function readLease(key) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : null;
        } catch { return null; }
    }

    function tryAcquireLease(key, ttlMs, force = false) {
        const cur = readLease(key);
        const now = Date.now();
        if (!force && cur && cur.tabId !== TAB_ID && (now - Number(cur.ts || 0)) < ttlMs) return false;
        try {
            localStorage.setItem(key, JSON.stringify({ tabId: TAB_ID, ts: now }));
            const verify = readLease(key);
            return Boolean(verify && verify.tabId === TAB_ID);
        } catch { return false; }
    }

    function releaseLease(key) {
        const cur = readLease(key);
        if (cur && cur.tabId === TAB_ID) {
            try { localStorage.removeItem(key); } catch { /* ignore */ }
        }
    }

    if (cloudBc) {
        cloudBc.onmessage = ev => {
            const data = ev && ev.data;
            if (!data || data.tabId === TAB_ID) return;
            if (data.kind === 'roulette' || data.kind === 'all') roulette = loadRoulette();
            if (data.kind === 'meta' || data.kind === 'all') cloudMeta = loadCloudMeta();
            paint();
        };
    }

    window.addEventListener('storage', ev => {
        if (!ev || !ev.key) return;
        if (ev.key === RL_KEY) { roulette = loadRoulette(); paint(); }
        if (ev.key === CLOUD_META_KEY) { cloudMeta = loadCloudMeta(); paint(); }
        if (ev.key === CLOUD_CFG_KEY) { cloudCfg = loadCloudCfg(); paint(); }
    });

    function parseRawHeaders(raw) {
        const out = {};
        String(raw || '').split(/\r?\n/).forEach(line => {
            const idx = line.indexOf(':');
            if (idx > 0) out[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
        });
        return out;
    }

    function cloudHttp({ method = 'GET', url, body = null, headers: extraHeaders = null }) {
        return new Promise((resolve, reject) => {
            const gmReq = typeof GM_xmlhttpRequest === 'function'
                ? GM_xmlhttpRequest
                : (typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function' ? GM.xmlHttpRequest : null);
            if (!gmReq) {
                reject(new Error('Tampermonkey GM_xmlhttpRequest permission missing.'));
                return;
            }
            const headers = { Accept: 'application/json', ...(extraHeaders || {}) };
            if (body !== null) headers['Content-Type'] = 'application/json';
            gmReq({
                method,
                url,
                headers,
                data: body !== null ? JSON.stringify(body) : undefined,
                timeout: 12000,
                onload: res => {
                    let json = null;
                    try { json = res.responseText && res.responseText !== 'null' ? JSON.parse(res.responseText) : null; } catch { /* ignore */ }
                    resolve({ status: res.status, text: res.responseText || '', json, headers: parseRawHeaders(res.responseHeaders) });
                },
                onerror: () => reject(new Error('Network error reaching Firebase RTDB')),
                ontimeout: () => reject(new Error('Firebase RTDB request timed out'))
            });
        });
    }

    function formatCloudErr(res, prefix) {
        const msg = (res && res.json && (res.json.error || res.json.message)) ? String(res.json.error || res.json.message) : `HTTP ${res ? res.status : 0}`;
        if (res && (res.status === 401 || res.status === 403)) {
            return new Error(`${prefix} (Permission denied — set Firebase RTDB rules or Auth Secret)`);
        }
        return new Error(`${prefix} (${msg})`);
    }

    function mergeRouletteState(remoteRl) {
        if (!remoteRl || typeof remoteRl !== 'object') return false;
        const rReset = Number(remoteRl.resetAt) || 0;
        const lReset = Number(roulette.resetAt) || 0;
        const mergedHist = unionHistory7d(roulette.history, remoteRl.history);
        if (rReset > lReset) {
            roulette = {
                ...DEFAULT_ROULETTE,
                ...remoteRl,
                oddsTiers: normalizeOddsTiers(remoteRl.oddsTiers),
                itemNames: { ...DEFAULT_ITEM_NAMES, ...(remoteRl.itemNames || {}) },
                daily: pruneDaily7d(remoteRl.daily),
                potionLog: Array.isArray(remoteRl.potionLog) ? remoteRl.potionLog.slice(0, 40) : [],
                history: mergedHist,
                resetAt: rReset,
                updatedAt: Math.max(Date.now(), Number(remoteRl.updatedAt) || rReset)
            };
            saveRoulette(true);
            return true;
        }
        if (rReset < lReset) {
            if (JSON.stringify(mergedHist) !== JSON.stringify(roulette.history || [])) {
                roulette.history = mergedHist;
                saveRoulette(true);
            }
            return false;
        }

        let changed = false;
        if (JSON.stringify(mergedHist) !== JSON.stringify(roulette.history || [])) {
            roulette.history = mergedHist;
            changed = true;
        }
        const maxKeys = ['totalEarned', 'earnedFromPotions', 'earnedFromLevelUps', 'potionUses', 'levelUps', 'totalSpins', 'spentOnWheel', 'lspWon', 'aspWon', 'sspWon'];
        maxKeys.forEach(k => {
            const nv = Math.max(Number(roulette[k]) || 0, Number(remoteRl[k]) || 0);
            if (nv !== (Number(roulette[k]) || 0)) { roulette[k] = nv; changed = true; }
        });
        if (Number(remoteRl.lastKnownLevel) > (Number(roulette.lastKnownLevel) || 0)) {
            roulette.lastKnownLevel = Number(remoteRl.lastKnownLevel);
            changed = true;
        }
        const rSync = Number(remoteRl.lastSyncAt) || 0;
        const lSync = Number(roulette.lastSyncAt) || 0;
        if (rSync > lSync) {
            ['eventId', 'eventName', 'isLiveEvent', 'currencyKey', 'currencyName', 'currencyUnit', 'materialName', 'spinAction', 'lastBalance', 'lastSnowAvail', 'lastSnowSpent', 'lastPulls', 'lastPityMiss', 'pityLimit', 'lastLspStock', 'lastAspStock', 'lastSspStock', 'lastRollText', 'activeBatchId', 'price', 'lspOdds', 'aspOdds', 'sspOdds', 'oddsAtPulls', 'oddsTiers'].forEach(k => {
                if (remoteRl[k] !== undefined && remoteRl[k] !== roulette[k]) {
                    roulette[k] = k === 'oddsTiers' ? normalizeOddsTiers(remoteRl[k]) : remoteRl[k];
                    changed = true;
                }
            });
            roulette.lastSyncAt = rSync;
        }

        const mergedDaily = { ...(roulette.daily || {}) };
        Object.entries(remoteRl.daily || {}).forEach(([day, rDay]) => {
            const cur = mergedDaily[day] || {};
            mergedDaily[day] = {
                earned: Math.max(Number(cur.earned) || 0, Number(rDay.earned) || 0),
                stamPotions: Math.max(Number(cur.stamPotions) || 0, Number(rDay.stamPotions) || 0),
                levelUps: Math.max(Number(cur.levelUps) || 0, Number(rDay.levelUps) || 0),
                earnedFromPotions: Math.max(Number(cur.earnedFromPotions) || 0, Number(rDay.earnedFromPotions) || 0),
                earnedFromLevelUps: Math.max(Number(cur.earnedFromLevelUps) || 0, Number(rDay.earnedFromLevelUps) || 0),
                spins: Math.max(Number(cur.spins) || 0, Number(rDay.spins) || 0),
                lspWon: Math.max(Number(cur.lspWon) || 0, Number(rDay.lspWon) || 0),
                aspWon: Math.max(Number(cur.aspWon) || 0, Number(rDay.aspWon) || 0),
                sspWon: Math.max(Number(cur.sspWon) || 0, Number(rDay.sspWon) || 0),
                rewards: maxNumMap(cur.rewards, rDay.rewards)
            };
        });
        const prunedDaily = pruneDaily7d(mergedDaily);
        if (JSON.stringify(prunedDaily) !== JSON.stringify(roulette.daily || {})) {
            roulette.daily = prunedDaily;
            changed = true;
        }

        const byId = new Map();
        [...(Array.isArray(roulette.potionLog) ? roulette.potionLog : []), ...(Array.isArray(remoteRl.potionLog) ? remoteRl.potionLog : [])]
            .forEach(item => {
                if (!item || item.id === undefined) return;
                const prev = byId.get(item.id);
                if (!prev || (Number(item.earned) || 0) >= (Number(prev.earned) || 0)) byId.set(item.id, item);
            });
        const mergedLog = Array.from(byId.values()).sort((a, b) => Number(b.id) - Number(a.id)).slice(0, 40);
        if (JSON.stringify(mergedLog) !== JSON.stringify(roulette.potionLog || [])) {
            roulette.potionLog = mergedLog;
            changed = true;
        }
        if ((Number(remoteRl.updatedAt) || 0) > (Number(roulette.updatedAt) || 0)) roulette.updatedAt = Number(remoteRl.updatedAt);
        if (changed) saveRoulette(true);
        return changed;
    }

    let cloudDirty = false;
    let cloudPushTimer = null;
    let cloudQueue = Promise.resolve();

    function enqueueCloud(fn) {
        const next = cloudQueue.then(fn, fn);
        cloudQueue = next.catch(() => {});
        return next;
    }

    function syncCloud({ pushLocal = false, immediate = false } = {}) {
        if (!isCloudConfigured()) return Promise.resolve({ ok: false, skipped: true });
        return enqueueCloud(async () => {
            try {
                const dbEndpoint = firebaseUrl();
                const getHeaders = { 'X-Firebase-ETag': 'true' };
                if (cloudMeta.etag && !immediate) getHeaders['If-None-Match'] = cloudMeta.etag;

                const res = await cloudHttp({ method: 'GET', url: dbEndpoint, headers: getHeaders });
                let remote = null;
                if (res.status === 304 && cloudMeta.lastRemoteDoc) {
                    remote = cloudMeta.lastRemoteDoc;
                } else {
                    if (res.status < 200 || res.status >= 300) throw formatCloudErr(res, 'Sync read failed');
                    if (res.headers && res.headers.etag) cloudMeta.etag = res.headers.etag;
                    remote = res.json && typeof res.json === 'object' ? res.json : null;
                    if (remote) cloudMeta.lastRemoteDoc = remote;
                }

                let localAhead = !remote;
                if (remote && remote.roulette) {
                    const rReset = Number(remote.roulette.resetAt) || 0;
                    const lReset = Number(roulette.resetAt) || 0;
                    if (lReset > rReset || (Number(roulette.updatedAt) || 0) > (Number(remote.roulette.updatedAt) || 0)) {
                        localAhead = true;
                    }
                    mergeRouletteState(remote.roulette);
                }

                const now = Date.now();
                const mergedDevices = { ...(cloudMeta.devices || {}), ...((remote && remote.devices) || {}) };
                mergedDevices[cloudCfg.deviceId] = { name: cloudCfg.deviceName, lastSeen: now };
                Object.keys(mergedDevices).forEach(k => {
                    if (k !== cloudCfg.deviceId && (Number(mergedDevices[k]?.lastSeen) || 0) < now - 14 * 86400000) delete mergedDevices[k];
                });

                const deviceMissing = !(remote && remote.devices && remote.devices[cloudCfg.deviceId]);
                const wantWrite = Boolean(pushLocal || localAhead || !remote || deviceMissing);
                const sinceWrite = now - (cloudMeta.lastWriteAt || 0);
                const doWrite = wantWrite && (immediate || sinceWrite >= CLOUD_MIN_WRITE_GAP_MS);

                if (doWrite) {
                    const payload = {
                        version: 1,
                        updatedAt: now,
                        updatedBy: cloudCfg.deviceId,
                        roulette: { ...roulette, updatedAt: roulette.updatedAt || now, resetAt: roulette.resetAt || 0 },
                        devices: mergedDevices
                    };
                    const writeRes = await cloudHttp({
                        method: 'PUT',
                        url: dbEndpoint,
                        body: payload,
                        headers: { 'X-Firebase-ETag': 'true' }
                    });
                    if (writeRes.status < 200 || writeRes.status >= 300) throw formatCloudErr(writeRes, 'Sync write failed');
                    cloudMeta.etag = (writeRes.headers && writeRes.headers.etag) || '';
                    cloudMeta.lastRemoteDoc = payload;
                    cloudMeta.lastWriteAt = Date.now();
                    cloudDirty = false;
                } else if (wantWrite) {
                    cloudDirty = true;
                }

                cloudMeta.lastSyncAt = Date.now();
                cloudMeta.lastError = '';
                cloudMeta.devices = mergedDevices;
                saveCloudMeta();
                paint();
                return { ok: true, remote: cloudMeta.lastRemoteDoc };
            } catch (e) {
                cloudMeta.lastError = e.message || String(e);
                saveCloudMeta();
                paint();
                return { ok: false, error: cloudMeta.lastError };
            }
        });
    }

    function scheduleCloudPush(delayMs = 4000) {
        if (!isCloudConfigured()) return;
        cloudDirty = true;
        if (cloudPushTimer) return;
        const effectiveDelay = Math.max(delayMs, (cloudMeta.lastWriteAt || 0) + CLOUD_MIN_WRITE_GAP_MS - Date.now());
        cloudPushTimer = setTimeout(() => {
            cloudPushTimer = null;
            if (cloudDirty) syncCloud({ pushLocal: true });
        }, Math.max(800, effectiveDelay));
    }

    function onLocalStateMutated() {
        broadcastTabSync('roulette');
        scheduleCloudPush(4000);
    }

    let lastCloudPollAt = 0;
    setInterval(() => {
        if (!isCloudConfigured()) return;
        if (!tryAcquireLease(CLOUD_POLLER_KEY, TAB_POLLER_TTL_MS, autoRoll.on)) return;
        const now = Date.now();
        const interval = autoRoll.on ? CLOUD_ACTIVE_POLL_MS : CLOUD_IDLE_POLL_MS;
        if (now - lastCloudPollAt >= interval) {
            lastCloudPollAt = now;
            syncCloud({ pushLocal: cloudDirty });
        }
    }, 2500);

    window.addEventListener('pagehide', () => releaseLease(CLOUD_POLLER_KEY));

    // =========================================================================
    // Standalone UI & Movable Logo (#ds-evt-fab)
    // =========================================================================
    document.getElementById('ds-evt-root')?.remove();
    document.getElementById('ds-evt-style')?.remove();

    const style = document.createElement('style');
    style.id = 'ds-evt-style';
    style.textContent = `
        #ds-evt-root {
            position: fixed;
            inset: 0;
            pointer-events: none;
            z-index: 10062;
            font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        #ds-evt-root * { box-sizing: border-box; }
        #ds-evt-fab {
            position: fixed;
            left: 0;
            top: 0;
            width: 46px;
            height: 46px;
            border-radius: 50%;
            border: 1.5px solid #63d7ff;
            background: linear-gradient(145deg, #1b2840, #101524);
            color: #7ee3ff;
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.55), 0 0 12px rgba(99, 215, 255, 0.25);
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: grab;
            pointer-events: auto;
            touch-action: none;
            user-select: none;
            -webkit-user-select: none;
            -webkit-tap-highlight-color: transparent;
            padding: 0;
            z-index: 10063;
            transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
        }
        #ds-evt-fab.ds-dragging { cursor: grabbing; transform: scale(1.08); transition: none; }
        #ds-evt-fab.ds-running {
            border-color: #36d399;
            box-shadow: 0 0 0 3px rgba(54, 211, 153, 0.28), 0 4px 14px rgba(0, 0, 0, 0.55);
        }
        #ds-evt-fab svg { width: 22px; height: 22px; pointer-events: none; }
        #ds-evt-dot {
            position: absolute;
            top: 2px;
            right: 2px;
            width: 10px;
            height: 10px;
            border-radius: 50%;
            background: #6b7088;
            border: 1.5px solid #101524;
            pointer-events: none;
        }
        #ds-evt-fab[data-s="rolling"] #ds-evt-dot { background: #36d399; animation: dsEvtPulse 1.1s infinite; }
        #ds-evt-fab[data-s="synced"] #ds-evt-dot { background: #63d7ff; }
        #ds-evt-fab[data-s="error"] #ds-evt-dot { background: #e24a4a; }
        @keyframes dsEvtPulse { 50% { opacity: 0.35; } }

        #ds-evt-panel {
            position: fixed;
            width: min(365px, calc(100vw - 20px));
            max-height: min(565px, calc(100vh - 84px));
            background: #171a26;
            color: #f1f1f1;
            border: 1px solid #2b324c;
            border-radius: 14px;
            box-shadow: 0 14px 36px rgba(0, 0, 0, 0.78);
            pointer-events: auto;
            display: none;
            flex-direction: column;
            overflow: hidden;
            z-index: 10066;
        }
        #ds-evt-panel.ds-open { display: flex; }
        .dse-hd {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 10px 12px;
            background: #111420;
            border-bottom: 1px solid #23283d;
            gap: 8px;
        }
        .dse-title {
            font-size: 13.5px;
            font-weight: 700;
            color: #7ee3ff;
            margin: 0;
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .dse-badge {
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            padding: 2px 7px;
            border-radius: 999px;
            background: #252b44;
            color: #c5d6f5;
        }
        .dse-badge[data-s="rolling"] { background: #193e31; color: #7fe3a7; }
        .dse-badge[data-s="synced"] { background: #183548; color: #7ee3ff; }
        .dse-badge[data-s="error"] { background: #421d23; color: #ff9a9a; }
        .dse-close {
            background: transparent;
            border: none;
            color: #9da1bd;
            font-size: 20px;
            line-height: 1;
            cursor: pointer;
            padding: 2px 6px;
            border-radius: 6px;
        }
        .dse-close:hover { background: #2b324c; color: #fff; }
        .dse-tabs {
            display: flex;
            gap: 5px;
            padding: 8px 10px;
            background: #121521;
            border-bottom: 1px solid #23283d;
        }
        .dse-tab {
            flex: 1;
            border: 1px solid #2b324c;
            background: #1b2032;
            color: #b5b9d6;
            border-radius: 8px;
            padding: 7px 4px;
            font-size: 11.5px;
            font-weight: 700;
            cursor: pointer;
            white-space: nowrap;
        }
        .dse-tab.on {
            background: linear-gradient(135deg, #2b8cff, #2058d8);
            border-color: transparent;
            color: #fff;
        }
        .dse-body {
            padding: 12px;
            overflow-y: auto;
            overscroll-behavior: contain;
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .dse-pane[hidden] { display: none; }
        .dse-nolive[hidden] { display: none !important; }
        .dse-nolive {
            display: flex;
            align-items: center;
            gap: 8px;
            background: #332028;
            border: 1px solid #6b3544;
            color: #ffd0d9;
            border-radius: 9px;
            padding: 8px 10px;
            font-size: 12px;
        }
        .dse-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            background: #121521;
            border: 1px solid #23283d;
            border-radius: 9px;
            padding: 8px 10px;
            font-size: 12px;
        }
        .dse-card {
            background: #121521;
            border: 1px solid #23283d;
            border-radius: 9px;
            padding: 8px 10px;
        }
        .dse-card h4 {
            margin: 0 0 6px;
            font-size: 12px;
            color: #7ee3ff;
            font-weight: 700;
        }
        .dse-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 6px;
        }
        .dse-grid div {
            background: #171a26;
            border: 1px solid #23283d;
            border-radius: 8px;
            padding: 7px 5px;
            text-align: center;
        }
        .dse-grid b { display: block; font-size: 14px; color: #FFD369; }
        .dse-grid span { font-size: 10px; color: #8f93b0; text-transform: uppercase; }
        .dse-list {
            display: flex;
            flex-direction: column;
            gap: 4px;
            max-height: 165px;
            overflow-y: auto;
            font-size: 12px;
        }
        .dse-row {
            display: flex;
            justify-content: space-between;
            gap: 8px;
            padding: 3px 0;
            border-top: 1px solid #1e2336;
        }
        .dse-row:first-child { border-top: 0; }
        .dse-row b { color: #7fe3a7; white-space: nowrap; }
        .dse-autorow { display: flex; gap: 6px; align-items: center; }
        .dse-prog {
            height: 6px;
            background: #23283d;
            border-radius: 999px;
            overflow: hidden;
            margin: 6px 0;
        }
        .dse-prog > i {
            display: block;
            height: 100%;
            width: 0%;
            background: linear-gradient(90deg, #63d7ff, #36d399);
            transition: width .15s;
        }
        .dse-tbl {
            width: 100%;
            border-collapse: collapse;
            font-size: 11.5px;
        }
        .dse-tbl th {
            text-align: right;
            font-size: 10px;
            font-weight: 700;
            color: #8f93b0;
            text-transform: uppercase;
            padding: 3px 5px 5px;
            border-bottom: 1px solid #23283d;
        }
        .dse-tbl th:first-child { text-align: left; }
        .dse-tbl td {
            padding: 5px;
            border-top: 1px solid #1e2336;
            text-align: right;
            color: #d6d9ec;
            font-variant-numeric: tabular-nums;
        }
        .dse-tbl td:first-child {
            text-align: left;
            color: #e6e7f2;
            max-width: 155px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .dse-in, .dse-sel {
            width: 100%;
            background: #0e101a;
            border: 1px solid #2b324c;
            color: #f1f1f1;
            border-radius: 8px;
            padding: 7px 9px;
            font-size: 13px;
            min-width: 0;
        }
        .dse-lbl {
            display: flex;
            flex-direction: column;
            gap: 4px;
            font-size: 12px;
            color: #9da1bd;
        }
        .dse-note { font-size: 11.5px; color: #9da1bd; line-height: 1.4; }
        .dse-btn {
            background: #252b44;
            color: #f1f1f1;
            border: 1px solid #353e61;
            border-radius: 8px;
            padding: 7px 10px;
            font-size: 12px;
            font-weight: 700;
            cursor: pointer;
            white-space: nowrap;
        }
        .dse-btn:hover { background: #313959; }
        .dse-btn.accent {
            background: linear-gradient(135deg, #2b8cff, #2058d8);
            border-color: transparent;
            color: #fff;
        }
        .dse-btn.warn { background: #4a1e28; border-color: #7a3140; color: #ffd4dc; }
        .dse-btn:disabled { opacity: 0.45; cursor: not-allowed; }
        .dse-ft {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 8px 12px;
            background: #111420;
            border-top: 1px solid #23283d;
            font-size: 11px;
            color: #8f93b0;
        }
        @media (max-width: 480px) {
            #ds-evt-fab { width: 44px; height: 44px; }
        }
    `;
    document.head.appendChild(style);

    const root = document.createElement('div');
    root.id = 'ds-evt-root';

    const fab = document.createElement('button');
    fab.id = 'ds-evt-fab';
    fab.type = 'button';
    fab.title = 'Event Roulette Tracker (Drag to move)';
    fab.setAttribute('aria-label', 'Event Roulette Tracker');
    fab.dataset.s = 'idle';
    fab.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9"></circle>
            <circle cx="12" cy="12" r="3"></circle>
            <path d="M12 3v6"></path>
            <path d="M12 15v6"></path>
            <path d="M3 12h6"></path>
            <path d="M15 12h6"></path>
            <path d="M5.64 5.64l4.24 4.24"></path>
            <path d="M14.12 14.12l4.24 4.24"></path>
            <path d="M18.36 5.64l-4.24 4.24"></path>
            <path d="M9.88 14.12l-4.24 4.24"></path>
        </svg>
        <span id="ds-evt-dot"></span>
    `;

    const panel = document.createElement('div');
    panel.id = 'ds-evt-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Event Roulette Tracker');
    panel.innerHTML = `
        <div class="dse-hd">
            <h3 class="dse-title"><span data-r="evtTitle">Winter Roulette</span> <span class="dse-badge" data-r="badge">Idle</span></h3>
            <button type="button" class="dse-close" aria-label="Close roulette menu">&times;</button>
        </div>
        <div class="dse-tabs">
            <button type="button" class="dse-tab on" data-tab="wheel">🎡 Roulette</button>
            <button type="button" class="dse-tab" data-tab="stats">📊 Analytics</button>
            <button type="button" class="dse-tab" data-tab="sync">☁️ Sync</button>
        </div>
        <div class="dse-body">
            <div class="dse-pane" data-pane="wheel">
                <div style="display:flex;flex-direction:column;gap:9px;">
                    <div class="dse-nolive" data-r="noLiveBanner" hidden>
                        <span>⛔ <b>No Live Event</b> — Viewing past 7d rewards &amp; analytics.</span>
                        <button type="button" class="dse-btn" id="ds-evt-check-live" style="padding:4px 8px;font-size:11px;margin-left:auto;">↻ Check</button>
                    </div>
                    <div class="dse-bar">
                        <div style="min-width:0;">
                            <div style="font-weight:700;color:#FFD369;" data-r="purse">Wishes: —</div>
                            <div class="dse-note" data-r="subPurse">Snowballs: — · Pity: —</div>
                            <div class="dse-note" data-r="bag">Bag: —</div>
                        </div>
                        <button type="button" class="dse-btn" id="ds-evt-sync-wheel">↻ Sync</button>
                    </div>
                    <div class="dse-card">
                        <h4>Auto Roll</h4>
                        <div class="dse-autorow">
                            <input type="number" class="dse-in" id="ds-evt-qty" min="1" step="1" inputmode="numeric" placeholder="Rolls (e.g. 100)" style="flex:1;">
                            <button type="button" class="dse-btn" id="ds-evt-max" title="Fill max affordable rolls">Max</button>
                            <button type="button" class="dse-btn accent" id="ds-evt-auto">▶ Auto Roll</button>
                        </div>
                        <div class="dse-prog"><i data-r="autoBar"></i></div>
                        <div class="dse-note" data-r="autoStat">Enter how many rolls to run automatically.</div>
                        <div class="dse-note" style="margin-top:3px;" data-r="lastRoll"></div>
                    </div>
                    <div class="dse-card">
                        <h4>Reward History (Past 7 Days)</h4>
                        <div class="dse-list" style="max-height:190px;" data-r="rewardTbl"></div>
                    </div>
                </div>
            </div>
            <div class="dse-pane" data-pane="stats" hidden>
                <div style="display:flex;flex-direction:column;gap:9px;">
                    <div class="dse-card">
                        <h4>Daily Gain (<span data-r="todayKey">—</span>)</h4>
                        <div class="dse-grid">
                            <div><b data-r="dayEarned">0</b><span data-r="dayUnit">Wishes</span></div>
                            <div><b data-r="dayPots">0</b><span>Stam Pots</span></div>
                            <div><b data-r="dayLvls">0</b><span>Level Ups</span></div>
                            <div><b data-r="daySpins">0</b><span>Spins</span></div>
                            <div><b data-r="dayLsp">0</b><span>LSP Won</span></div>
                            <div><b data-r="dayAsp">0</b><span>ASP Won</span></div>
                        </div>
                        <div class="dse-note" style="margin-top:6px;" data-r="dayAvgs"></div>
                    </div>
                    <div class="dse-card">
                        <h4>Per Stamina Potion Yield</h4>
                        <div class="dse-grid">
                            <div><b data-r="avgPot">—</b><span data-r="perPotLbl">Wish/Pot</span></div>
                            <div><b data-r="perPotLsp">—</b><span>LSP/Pot</span></div>
                            <div><b data-r="perPotAsp">—</b><span>ASP/Pot</span></div>
                        </div>
                    </div>
                    <div class="dse-card">
                        <h4>Per Level-Up Yield</h4>
                        <div class="dse-grid">
                            <div><b data-r="avgLv">—</b><span data-r="perLvLbl">Wish/Lv</span></div>
                            <div><b data-r="perLvLsp">—</b><span>LSP/Lv</span></div>
                            <div><b data-r="perLvAsp">—</b><span>ASP/Lv</span></div>
                        </div>
                        <div class="dse-note" style="margin-top:6px;" data-r="oddsNote"></div>
                    </div>
                    <div class="dse-card">
                        <h4>Gains After Each Stamina Refresh</h4>
                        <div class="dse-list" data-r="potLog"></div>
                    </div>
                    <div class="dse-card">
                        <h4>Past 7 Days Resets</h4>
                        <div class="dse-list" data-r="histTbl"></div>
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                        <span class="dse-note" data-r="allTotals"></span>
                        <button type="button" class="dse-btn" id="ds-evt-reset">Reset Tracker</button>
                    </div>
                </div>
            </div>
            <div class="dse-pane" data-pane="sync" hidden>
                <div style="display:flex;flex-direction:column;gap:9px;">
                    <div class="dse-card" style="display:flex;flex-direction:column;gap:7px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                            <b style="font-size:12.5px;color:#7ee3ff;">☁️ Roulette Firebase Sync</b>
                            <span class="dse-note" data-r="cloudBadge" style="font-size:11px;">Off</span>
                        </div>
                        <label class="dse-lbl">This device name
                            <input type="text" class="dse-in" id="ds-evt-cloud-name" maxlength="24" placeholder="Laptop or Mobile">
                        </label>
                        <label class="dse-lbl">Firebase Database URL
                            <input type="url" class="dse-in" id="ds-evt-cloud-url" autocomplete="off" placeholder="https://your-app-default-rtdb.firebaseio.com">
                        </label>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                            <label class="dse-lbl">Room Key (optional)
                                <input type="text" class="dse-in" id="ds-evt-cloud-room" autocomplete="off" placeholder="main">
                            </label>
                            <label class="dse-lbl">Auth Secret (optional)
                                <input type="password" class="dse-in" id="ds-evt-cloud-secret" autocomplete="off" placeholder="None">
                            </label>
                        </div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                            <button type="button" class="dse-btn accent" style="flex:1;" id="ds-evt-cloud-save">Save &amp; Connect</button>
                            <button type="button" class="dse-btn" id="ds-evt-cloud-now">↻ Sync Now</button>
                            <button type="button" class="dse-btn" id="ds-evt-cloud-clear">Disconnect</button>
                        </div>
                        <div class="dse-note" data-r="cloudInfo">Syncs roulette history, rolls, and potion/level-up tracking independently under /event_roulette_sync.</div>
                    </div>
                    <div class="dse-card" style="display:flex;flex-direction:column;gap:7px;">
                        <h4>Dynamic Event Detection</h4>
                        <div style="display:flex;gap:6px;align-items:flex-end;">
                            <label class="dse-lbl" style="flex:1;">Event ID (auto-detected)
                                <input type="number" class="dse-in" id="ds-evt-id-in" min="1" step="1">
                            </label>
                            <button type="button" class="dse-btn" id="ds-evt-id-save">Apply</button>
                        </div>
                        <div class="dse-note">Automatically detects active mini-events and switches currencies, items, and pull-tier odds.</div>
                    </div>
                </div>
            </div>
        </div>
        <div class="dse-ft">
            <button type="button" class="dse-btn" id="ds-evt-reset-pos">Reset Icon</button>
            <span>Drag wheel icon · desktop &amp; mobile</span>
        </div>
    `;

    root.appendChild(fab);
    root.appendChild(panel);
    document.body.appendChild(root);

    const R = key => panel.querySelector(`[data-r="${key}"]`);

    // =========================================================================
    // UI Switching & Rendering
    // =========================================================================
    function switchTab(tabName, opts = {}) {
        if (!opts || !opts.programmatic) userSelectedTab = true;
        activeTab = tabName;
        panel.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tabName));
        panel.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== tabName; });
        if (tabName === 'wheel' || tabName === 'stats') syncWheelState(false);
        if (isOpen) positionPanel();
    }
    panel.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

    const rollQtyIn = panel.querySelector('#ds-evt-qty');
    const rollMaxBtn = panel.querySelector('#ds-evt-max');
    const rollAutoBtn = panel.querySelector('#ds-evt-auto');
    const syncWheelBtn = panel.querySelector('#ds-evt-sync-wheel');
    const checkLiveBtn = panel.querySelector('#ds-evt-check-live');
    const resetBtn = panel.querySelector('#ds-evt-reset');
    const evtIdIn = panel.querySelector('#ds-evt-id-in');
    const evtIdSaveBtn = panel.querySelector('#ds-evt-id-save');
    const cloudNameIn = panel.querySelector('#ds-evt-cloud-name');
    const cloudUrlIn = panel.querySelector('#ds-evt-cloud-url');
    const cloudRoomIn = panel.querySelector('#ds-evt-cloud-room');
    const cloudSecretIn = panel.querySelector('#ds-evt-cloud-secret');
    const cloudSaveBtn = panel.querySelector('#ds-evt-cloud-save');
    const cloudNowBtn = panel.querySelector('#ds-evt-cloud-now');
    const cloudClearBtn = panel.querySelector('#ds-evt-cloud-clear');

    function syncCloudInputs() {
        cloudNameIn.value = cloudCfg.deviceName || defaultDeviceName();
        cloudUrlIn.value = cloudCfg.dbUrl || '';
        cloudRoomIn.value = cloudCfg.roomKey || 'main';
        cloudSecretIn.value = cloudCfg.authSecret || '';
        evtIdIn.value = String(roulette.eventId || DEFAULT_EVENT_ID);
    }
    syncCloudInputs();

    syncWheelBtn.addEventListener('click', async () => {
        syncWheelBtn.disabled = true;
        await discoverActiveEvent(true);
        syncWheelBtn.disabled = false;
    });

    checkLiveBtn.addEventListener('click', async () => {
        checkLiveBtn.disabled = true;
        checkLiveBtn.textContent = 'Checking…';
        await discoverActiveEvent(true);
        checkLiveBtn.disabled = false;
        checkLiveBtn.textContent = '↻ Check';
    });

    rollMaxBtn.addEventListener('click', async () => {
        if (autoRoll.on || roulette.isLiveEvent === false) return;
        if (roulette.lastBalance === null) await syncWheelState(true);
        const price = roulette.price || 1;
        const maxRolls = Math.max(0, Math.floor((roulette.lastBalance || 0) / price));
        rollQtyIn.value = maxRolls > 0 ? String(maxRolls) : '';
        paint();
    });

    rollAutoBtn.addEventListener('click', () => {
        if (autoRoll.on) stopAutoRoll();
        else if (roulette.isLiveEvent !== false) startAutoRoll(rollQtyIn.value);
    });

    evtIdSaveBtn.addEventListener('click', async () => {
        const nextId = Math.max(1, Math.floor(Number(evtIdIn.value) || DEFAULT_EVENT_ID));
        switchToEvent(nextId, { eventName: `Event ${nextId}` });
        await syncWheelState(true);
        paint();
    });

    resetBtn.addEventListener('click', async () => {
        if (autoRoll.on) return;
        const keepLv = roulette.lastKnownLevel;
        const keepEvt = roulette.eventId || DEFAULT_EVENT_ID;
        const keepAction = roulette.spinAction || '';
        const keepCur = roulette.currencyName || 'Wishes';
        const keepUnit = roulette.currencyUnit || 'wish';
        const keepMat = roulette.materialName || 'Snowballs';
        const now = Date.now();
        const prevHist = prune7dHistory(roulette.history, now);
        const hasData = (roulette.totalSpins || 0) > 0 || (roulette.totalEarned || 0) > 0
            || (roulette.potionUses || 0) > 0 || (roulette.levelUps || 0) > 0
            || (roulette.lspWon || 0) > 0 || (roulette.aspWon || 0) > 0;
        if (hasData) {
            const rewardTotals = {};
            Object.values(pruneDaily7d(roulette.daily)).forEach(d => {
                Object.entries((d && d.rewards) || {}).forEach(([k, v]) => {
                    rewardTotals[k] = (rewardTotals[k] || 0) + (Number(v) || 0);
                });
            });
            prevHist.unshift({
                id: now,
                ts: now,
                dateKey: getTodayKey(),
                time: clock(),
                earned: roulette.totalEarned || 0,
                pots: roulette.potionUses || 0,
                lvls: roulette.levelUps || 0,
                spins: roulette.totalSpins || 0,
                lsp: roulette.lspWon || 0,
                asp: roulette.aspWon || 0,
                rewards: rewardTotals
            });
        }
        roulette = {
            ...DEFAULT_ROULETTE,
            eventId: keepEvt,
            currencyName: keepCur,
            currencyUnit: keepUnit,
            materialName: keepMat,
            spinAction: keepAction,
            lastKnownLevel: keepLv,
            itemNames: { ...DEFAULT_ITEM_NAMES },
            daily: {},
            potionLog: [],
            history: prune7dHistory(prevHist, now),
            updatedAt: now,
            resetAt: now
        };
        autoRoll.target = 0;
        autoRoll.done = 0;
        autoRoll.spent = 0;
        autoRoll.status = '';
        autoRoll.counts = {};
        saveRoulette();
        paint();
        await syncWheelState(true);
        if (isCloudConfigured()) syncCloud({ pushLocal: true, immediate: true });
    });

    cloudSaveBtn.addEventListener('click', async () => {
        cloudCfg.deviceName = cloudNameIn.value.trim() || defaultDeviceName();
        cloudCfg.dbUrl = normalizeDbUrl(cloudUrlIn.value);
        cloudCfg.roomKey = normalizeRoomKey(cloudRoomIn.value);
        cloudCfg.authSecret = cloudSecretIn.value.trim();
        saveCloudCfg();
        if (!cloudCfg.dbUrl) {
            cloudMeta.lastError = 'Firebase Database URL is required.';
            saveCloudMeta();
            paint();
            return;
        }
        cloudSaveBtn.disabled = true;
        cloudSaveBtn.textContent = 'Connecting…';
        try {
            await syncCloud({ pushLocal: true, immediate: true });
            syncCloudInputs();
        } finally {
            cloudSaveBtn.disabled = false;
            cloudSaveBtn.textContent = 'Save & Connect';
            paint();
        }
    });

    cloudNowBtn.addEventListener('click', async () => {
        cloudCfg.deviceName = cloudNameIn.value.trim() || defaultDeviceName();
        cloudCfg.dbUrl = normalizeDbUrl(cloudUrlIn.value);
        cloudCfg.roomKey = normalizeRoomKey(cloudRoomIn.value);
        cloudCfg.authSecret = cloudSecretIn.value.trim();
        saveCloudCfg();
        if (!isCloudConfigured()) return;
        cloudNowBtn.disabled = true;
        cloudNowBtn.textContent = '↻ Syncing…';
        try {
            await syncCloud({ pushLocal: true, immediate: true });
        } finally {
            cloudNowBtn.disabled = false;
            cloudNowBtn.textContent = '↻ Sync Now';
            paint();
        }
    });

    cloudClearBtn.addEventListener('click', () => {
        cloudCfg.dbUrl = '';
        cloudCfg.authSecret = '';
        cloudCfg.roomKey = 'main';
        saveCloudCfg();
        saveJSON(CLOUD_META_KEY, {});
        cloudMeta = loadCloudMeta();
        syncCloudInputs();
        paint();
    });

    function paint() {
        const curName = roulette.currencyName || 'Wishes';
        const curUnit = roulette.currencyUnit || 'wish';
        const todayKey = getTodayKey();
        roulette.daily = pruneDaily7d(roulette.daily);
        roulette.history = prune7dHistory(roulette.history);
        const today = (roulette.daily && roulette.daily[todayKey]) || {
            earned: 0, stamPotions: 0, levelUps: 0, earnedFromPotions: 0, earnedFromLevelUps: 0,
            spins: 0, lspWon: 0, aspWon: 0, sspWon: 0, rewards: {}
        };

        const isLive = roulette.isLiveEvent !== false;
        const fabStatus = autoRoll.on ? 'rolling' : (cloudMeta.lastError ? 'error' : (!isLive ? 'idle' : (isCloudConfigured() && cloudMeta.lastSyncAt ? 'synced' : 'idle')));
        fab.dataset.s = fabStatus;
        fab.classList.toggle('ds-running', autoRoll.on);
        const badgeEl = R('badge');
        badgeEl.dataset.s = fabStatus;
        badgeEl.textContent = autoRoll.on ? 'Rolling' : (!isLive ? 'No Live Event' : (cloudMeta.lastError ? 'Sync Err' : (isCloudConfigured() && cloudMeta.lastSyncAt ? 'Synced' : `Event ${roulette.eventId}`)));
        R('evtTitle').textContent = !isLive
            ? 'Event Tracker'
            : (roulette.eventName && !/^Event \d+$/.test(roulette.eventName) ? roulette.eventName : `Event ${roulette.eventId} Roulette`);

        const noLiveBanner = R('noLiveBanner');
        if (noLiveBanner) noLiveBanner.hidden = isLive;

        const bal = roulette.lastBalance;
        if (!isLive) {
            R('purse').textContent = 'No Live Event';
            R('subPurse').textContent = 'No active mini-event right now · Analytics stays active';
            R('bag').textContent = roulette.lastLspStock !== null
                ? `Last stock: ${fmt(roulette.lastLspStock)} LSP · ${fmt(roulette.lastAspStock || 0)} ASP${roulette.lastSspStock != null ? ` · ${fmt(roulette.lastSspStock)} SSP` : ''}`
                : 'Waiting for next event';
        } else {
            R('purse').textContent = bal !== null ? `${fmt(bal)} ${curName} · ${fmt(roulette.lastPulls || 0)} Pulls` : `${curName}: Not synced`;
            const subParts = [];
            if (roulette.lastSnowAvail !== null) subParts.push(`${roulette.materialName || 'Snowballs'}: ${fmt(roulette.lastSnowAvail)}`);
            if (roulette.lastPityMiss !== null) subParts.push(`Pity: ${fmt(roulette.lastPityMiss)} / ${fmt(roulette.pityLimit || 200)}`);
            R('subPurse').textContent = subParts.length ? subParts.join(' · ') : `Press Sync or open Event ${roulette.eventId}`;
            R('bag').textContent = roulette.lastLspStock !== null
                ? `Owned: ${fmt(roulette.lastLspStock)} LSP · ${fmt(roulette.lastAspStock || 0)} ASP${roulette.lastSspStock != null ? ` · ${fmt(roulette.lastSspStock)} SSP` : ''}`
                : `Event ${roulette.eventId} (${curName})`;
        }
        R('lastRoll').textContent = roulette.lastRollText ? `Last: ${roulette.lastRollText}` : '';

        rollQtyIn.disabled = autoRoll.on || !isLive;
        rollMaxBtn.disabled = autoRoll.on || !isLive;
        syncWheelBtn.disabled = autoRoll.on;
        resetBtn.disabled = autoRoll.on;
        rollAutoBtn.disabled = (!isLive && !autoRoll.on) || (autoRoll.on && autoRoll.stopReq);
        rollAutoBtn.className = 'dse-btn ' + (autoRoll.on ? 'warn' : 'accent');
        rollAutoBtn.textContent = autoRoll.on ? (autoRoll.stopReq ? 'Stopping…' : '■ Stop') : (!isLive ? 'No Event' : '▶ Auto Roll');

        const autoPct = autoRoll.target > 0 ? Math.min(100, (autoRoll.done / autoRoll.target) * 100) : 0;
        R('autoBar').style.width = `${autoPct.toFixed(1)}%`;
        R('autoStat').textContent = autoRoll.status || (isLive ? 'Enter how many rolls to run automatically.' : 'No live event available to roll.');

        const todayRewards = today.rewards || {};
        const totals7d = {};
        const addMap = m => Object.entries(m || {}).forEach(([nm, q]) => {
            totals7d[nm] = (totals7d[nm] || 0) + (Number(q) || 0);
        });
        Object.values(roulette.daily || {}).forEach(d => addMap(d && d.rewards));
        (roulette.history || []).forEach(h => addMap(h && h.rewards));
        Object.entries(autoRoll.counts || {}).forEach(([nm, q]) => { if (!totals7d[nm]) totals7d[nm] = q; });

        const names = Array.from(new Set([...Object.keys(autoRoll.counts || {}), ...Object.keys(todayRewards), ...Object.keys(totals7d)]));
        names.sort((a, b) => {
            const runDiff = (autoRoll.counts[b] || 0) - (autoRoll.counts[a] || 0);
            return runDiff !== 0 ? runDiff : (totals7d[b] || 0) - (totals7d[a] || 0);
        });
        R('rewardTbl').innerHTML = names.length
            ? `<table class="dse-tbl"><thead><tr><th>Reward</th><th>Run</th><th>Today</th><th>7d</th></tr></thead><tbody>${
                names.map(nm => {
                    const runQ = autoRoll.counts[nm] || 0;
                    const dayQ = todayRewards[nm] || 0;
                    const totQ = totals7d[nm] || 0;
                    const sty = /stamina/i.test(nm) ? ' style="color:#FFD369;font-weight:700;"' : (/egg/i.test(nm) ? ' style="color:#7ee3ff;font-weight:700;"' : '');
                    return `<tr><td${sty} title="${esc(nm)}">${esc(nm)}</td><td>${fmt(runQ)}</td><td>${fmt(dayQ)}</td><td><b>${fmt(totQ)}</b></td></tr>`;
                }).join('')
            }</tbody></table>`
            : '<div class="dse-note">No rewards rolled in the past 7 days yet.</div>';

        R('todayKey').textContent = todayKey;
        R('dayUnit').textContent = curName;
        R('dayEarned').textContent = `+${fmt(today.earned || 0)}`;
        R('dayPots').textContent = fmt(today.stamPotions || 0);
        R('dayLvls').textContent = fmt(today.levelUps || 0);
        R('daySpins').textContent = fmt(today.spins || 0);
        R('dayLsp').textContent = `+${fmt(today.lspWon || 0)}`;
        R('dayAsp').textContent = `+${fmt(today.aspWon || 0)}`;

        const dayPotAvg = today.stamPotions > 0 ? ((today.earnedFromPotions ?? today.earned ?? 0) / today.stamPotions).toFixed(2) : '—';
        const dayLvAvg = (today.levelUps || 0) > 0 ? ((today.earnedFromLevelUps || 0) / today.levelUps).toFixed(2) : '—';
        R('dayAvgs').textContent = `Today avg: ${dayPotAvg} ${curUnit}/pot · ${dayLvAvg} ${curUnit}/lv`;

        const { lspRate, aspRate, sspRate, curPulls, nextTier } = getActiveWheelRates();

        const capUnit = curUnit.charAt(0).toUpperCase() + curUnit.slice(1);
        R('perPotLbl').textContent = `${capUnit}/Pot`;
        R('perLvLbl').textContent = `${capUnit}/Lv`;

        const avgPot = roulette.potionUses > 0 ? ((roulette.earnedFromPotions || 0) / roulette.potionUses) : null;
        R('avgPot').textContent = avgPot !== null ? avgPot.toFixed(2) : '—';
        R('perPotLsp').textContent = avgPot !== null ? (avgPot * lspRate).toFixed(2) : '—';
        R('perPotAsp').textContent = avgPot !== null ? (avgPot * aspRate).toFixed(2) : '—';

        const avgLv = (roulette.levelUps || 0) > 0 ? ((roulette.earnedFromLevelUps || 0) / roulette.levelUps) : null;
        R('avgLv').textContent = avgLv !== null ? avgLv.toFixed(2) : '—';
        R('perLvLsp').textContent = avgLv !== null ? (avgLv * lspRate).toFixed(2) : '—';
        R('perLvAsp').textContent = avgLv !== null ? (avgLv * aspRate).toFixed(2) : '—';

        let nextTierText = '';
        if (nextTier && nextTier.overrides) {
            const nxtLsp = nextTier.overrides[LSP_ITEM_ID] != null ? parseOddRate(nextTier.overrides[LSP_ITEM_ID], lspRate) : lspRate;
            const nxtAsp = nextTier.overrides[ASP_ITEM_ID] != null ? parseOddRate(nextTier.overrides[ASP_ITEM_ID], aspRate) : aspRate;
            nextTierText = ` · Next @ ${fmt(nextTier.after)} pulls: ${(nxtLsp * 100).toFixed(1)}% LSP / ${(nxtAsp * 100).toFixed(1)}% ASP`;
        }
        const obsText = roulette.totalSpins > 0
            ? ` · Observed (${roulette.totalSpins} spins): ${((roulette.lspWon / Math.max(1, roulette.spentOnWheel)) * 100).toFixed(1)}% LSP / ${((roulette.aspWon / Math.max(1, roulette.spentOnWheel)) * 100).toFixed(1)}% ASP`
            : '';
        R('oddsNote').textContent = `Drop Rate (@ ${fmt(curPulls)} pulls): ${(lspRate * 100).toFixed(1)}% LSP · ${(aspRate * 100).toFixed(1)}% ASP · ${(sspRate * 100).toFixed(1)}% SSP${nextTierText}${obsText}`;

        let potCounter = roulette.potionUses || 0;
        R('potLog').innerHTML = roulette.potionLog.length
            ? roulette.potionLog.map(item => {
                const isActive = item.id === roulette.activeBatchId;
                const estL = (item.earned * lspRate).toFixed(2);
                const estA = (item.earned * aspRate).toFixed(2);
                const isLv = item.sourceType === 'levelup';
                const title = isLv
                    ? `★ ${item.potionName}`
                    : `${potCounter > 0 ? `#${potCounter--} ` : ''}${String(item.potionName || 'Stam Pot').replace(/\s*Stamina Potion/i, '').trim() || 'Stam'}`;
                const sty = isLv ? ' style="color:#FFD369;"' : '';
                return `<div class="dse-row"><span${sty}>${esc(title)} · ${esc(item.time)}${isActive ? ' (active)' : ''}</span><b>+${fmt(item.earned)} ${esc(curUnit)} (${estL} LSP, ${estA} ASP)</b></div>`;
            }).join('')
            : '<div class="dse-note">Use a stamina potion or level up to track gains per refresh.</div>';

        R('allTotals').textContent = `All-time: +${fmt(roulette.totalEarned)} ${curUnit} · ${fmt(roulette.levelUps || 0)} lv ups · ${fmt(roulette.totalSpins)} spins · ${fmt(roulette.lspWon)} LSP · ${fmt(roulette.aspWon)} ASP`;

        const hist = roulette.history || [];
        R('histTbl').innerHTML = hist.length
            ? `<table class="dse-tbl"><thead><tr><th>Reset</th><th>Spins</th><th>+${esc(curName)}</th><th>LSP / ASP</th></tr></thead><tbody>${
                hist.map(h => `<tr><td>${esc((h.dateKey || '').slice(5))} ${esc(h.time || '')}</td><td>${fmt(h.spins || 0)}</td><td>+${fmt(h.earned || 0)}</td><td>${fmt(h.lsp || 0)} / ${fmt(h.asp || 0)}</td></tr>`).join('')
            }</tbody></table>`
            : '<div class="dse-note">No saved resets in past 7 days.</div>';

        // Cloud Sync tab status
        const cBadge = R('cloudBadge');
        const cInfo = R('cloudInfo');
        if (!isCloudConfigured()) {
            cBadge.textContent = 'Off';
            cBadge.style.color = '#9da1bd';
            cInfo.textContent = cloudMeta.lastError
                ? `Error: ${cloudMeta.lastError}`
                : 'Paste your Firebase Realtime DB URL to sync your Roulette Tracker across devices.';
        } else {
            const ago = cloudMeta.lastSyncAt ? `${Math.max(0, Math.round((Date.now() - cloudMeta.lastSyncAt) / 1000))}s ago` : 'Pending';
            const devNames = Object.values(cloudMeta.devices || {}).map(d => d && d.name).filter(Boolean);
            cBadge.textContent = cloudMeta.lastError ? 'Error' : `Synced (${ago})`;
            cBadge.style.color = cloudMeta.lastError ? '#ff8a8a' : '#7fe3a7';
            cInfo.textContent = cloudMeta.lastError
                ? `Error: ${cloudMeta.lastError}`
                : `Connected (${devNames.length ? devNames.join(', ') : cloudCfg.deviceName}) · Path: /event_roulette_sync/${normalizeRoomKey(cloudCfg.roomKey)}`;
        }
        cloudNowBtn.disabled = !isCloudConfigured();
    }

    // =========================================================================
    // Draggable Wheel Logo & Responsive Clamping
    // =========================================================================
    const getViewportSize = () => ({
        width: document.documentElement.clientWidth || window.innerWidth,
        height: document.documentElement.clientHeight || window.innerHeight
    });

    function clampCoords(left, top, btnW, btnH) {
        const vp = getViewportSize();
        return {
            left: Math.min(Math.max(MARGIN, left), Math.max(MARGIN, vp.width - btnW - MARGIN)),
            top: Math.min(Math.max(MARGIN, top), Math.max(MARGIN, vp.height - btnH - MARGIN))
        };
    }

    function applySavedPosition() {
        const vp = getViewportSize();
        const rect = fab.getBoundingClientRect();
        const btnW = rect.width || 46;
        const btnH = rect.height || 46;
        const rawLeft = posState.edgeX === 'left' ? posState.offsetX : vp.width - btnW - posState.offsetX;
        const rawTop = posState.edgeY === 'top' ? posState.offsetY : vp.height - btnH - posState.offsetY;
        const clamped = clampCoords(rawLeft, rawTop, btnW, btnH);
        fab.style.left = `${Math.round(clamped.left)}px`;
        fab.style.top = `${Math.round(clamped.top)}px`;
        if (isOpen) positionPanel();
    }

    function savePositionFromCoords(left, top) {
        const vp = getViewportSize();
        const rect = fab.getBoundingClientRect();
        const btnW = rect.width || 46;
        const btnH = rect.height || 46;
        const edgeX = (left + btnW / 2) < (vp.width / 2) ? 'left' : 'right';
        const edgeY = (top + btnH / 2) < (vp.height / 2) ? 'top' : 'bottom';
        posState = {
            edgeX,
            offsetX: Math.max(MARGIN, Math.round(edgeX === 'left' ? left : vp.width - btnW - left)),
            edgeY,
            offsetY: Math.max(MARGIN, Math.round(edgeY === 'top' ? top : vp.height - btnH - top))
        };
        saveJSON(POS_KEY, posState);
    }

    function positionPanel() {
        const vp = getViewportSize();
        const fabRect = fab.getBoundingClientRect();
        const panelRect = panel.getBoundingClientRect();
        const panelW = panelRect.width || Math.min(365, vp.width - 20);
        const panelH = panelRect.height || 340;
        const gap = 10;

        const preferLeft = (fabRect.left + fabRect.width / 2) < (vp.width / 2) ? fabRect.left : fabRect.right - panelW;
        const left = Math.min(Math.max(10, preferLeft), Math.max(10, vp.width - panelW - 10));
        const maxTop = Math.max(10, vp.height - panelH - 10);
        let top;
        if (fabRect.top - gap - panelH >= 10) top = fabRect.top - gap - panelH;
        else if (fabRect.bottom + gap + panelH <= vp.height - 10) top = fabRect.bottom + gap;
        else top = Math.min(Math.max(10, fabRect.top - panelH - gap), maxTop);

        panel.style.left = `${Math.round(left)}px`;
        panel.style.top = `${Math.round(top)}px`;
    }

    function setOpen(next) {
        isOpen = next;
        panel.classList.toggle('ds-open', isOpen);
        fab.setAttribute('aria-expanded', String(isOpen));
        if (isOpen) {
            positionPanel();
            checkDomLevel(document);
            if (activeTab === 'wheel' || activeTab === 'stats') syncWheelState(false);
            paint();
        }
    }

    let pointerId = null, startX = 0, startY = 0, startLeft = 0, startTop = 0, hasMoved = false, lastDragEnd = 0;
    fab.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        pointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        const rect = fab.getBoundingClientRect();
        startLeft = rect.left;
        startTop = rect.top;
        hasMoved = false;
        fab.setPointerCapture?.(pointerId);
    });
    fab.addEventListener('pointermove', e => {
        if (e.pointerId !== pointerId) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!hasMoved && Math.hypot(dx, dy) >= DRAG_THRESHOLD) {
            hasMoved = true;
            fab.classList.add('ds-dragging');
        }
        if (!hasMoved) return;
        const rect = fab.getBoundingClientRect();
        const clamped = clampCoords(startLeft + dx, startTop + dy, rect.width, rect.height);
        fab.style.left = `${Math.round(clamped.left)}px`;
        fab.style.top = `${Math.round(clamped.top)}px`;
        if (isOpen) positionPanel();
    });
    function finishDrag(e) {
        if (e.pointerId !== pointerId) return;
        fab.releasePointerCapture?.(pointerId);
        pointerId = null;
        if (hasMoved) {
            fab.classList.remove('ds-dragging');
            const rect = fab.getBoundingClientRect();
            savePositionFromCoords(rect.left, rect.top);
            lastDragEnd = Date.now();
        }
    }
    fab.addEventListener('pointerup', finishDrag);
    fab.addEventListener('pointercancel', finishDrag);
    fab.addEventListener('lostpointercapture', finishDrag);
    fab.addEventListener('click', e => {
        if (Date.now() - lastDragEnd < 150) {
            e.preventDefault();
            e.stopPropagation();
            return;
        }
        setOpen(!isOpen);
    });

    panel.querySelector('.dse-close').addEventListener('click', () => setOpen(false));
    panel.querySelector('#ds-evt-reset-pos').addEventListener('click', () => {
        posState = { ...DEFAULT_POS };
        saveJSON(POS_KEY, posState);
        applySavedPosition();
    });

    document.addEventListener('pointerdown', e => {
        if (isOpen && !panel.contains(e.target) && !fab.contains(e.target)) setOpen(false);
    });
    document.addEventListener('keydown', e => {
        if (isOpen && e.key === 'Escape') setOpen(false);
    });
    window.addEventListener('resize', applySavedPosition);
    window.addEventListener('orientationchange', applySavedPosition);
    window.visualViewport?.addEventListener('resize', applySavedPosition);

    // =========================================================================
    // Boot
    // =========================================================================
    if (/event_page\.php/i.test(location.pathname)) {
        const detectedId = detectPageEventId();
        if (detectedId && detectedId !== roulette.eventId) {
            switchToEvent(detectedId);
        }
    }

    deferBootLevelCheck = isCloudConfigured();
    checkDomLevel(document, { isInitialDom: true });
    if (roulette.isLiveEvent === false && !userSelectedTab) {
        switchTab('stats', { programmatic: true });
    }
    paint();
    applySavedPosition();

    discoverActiveEvent(true);
    setInterval(() => {
        if (isOpen && (activeTab === 'wheel' || activeTab === 'stats')) checkDomLevel(document);
    }, 5000);

    if (isCloudConfigured() && tryAcquireLease(CLOUD_POLLER_KEY, TAB_POLLER_TTL_MS, false)) {
        lastCloudPollAt = Date.now();
        syncCloud({ pushLocal: false }).finally(() => {
            deferBootLevelCheck = false;
            checkDomLevel(document);
        });
    } else if (deferBootLevelCheck) {
        setTimeout(() => {
            deferBootLevelCheck = false;
            checkDomLevel(document);
        }, 2500);
    }
})();
