// ==UserScript==
// @name         DemonicScans Auto Monster Farm
// @namespace    https://demonicscans.org/
// @version      2.7.2
// @description  Draggable mobile/desktop menu for automated monster farming across all Gates, Olympus, Dragon Realm & Live Events with dynamic discovery, parallel multi-loot, and Firebase sync
// @author       Sandeep1042
// @match        https://demonicscans.org/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        unsafeWindow
// @connect      firebaseio.com
// @connect      firebasedatabase.app
// @updateURL    https://raw.githubusercontent.com/Sandeep1042/VeyraAddons/main/Auto%20Monster%20Farm/auto-monster-farm.user.js
// @downloadURL  https://raw.githubusercontent.com/Sandeep1042/VeyraAddons/main/Auto%20Monster%20Farm/auto-monster-farm.user.js
// @homepageURL  https://github.com/Sandeep1042/VeyraAddons
// @supportURL   https://github.com/Sandeep1042/VeyraAddons/issues
// ==/UserScript==

(function () {
    'use strict';
    const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    if (window.__dsOlympusMonsterMenu || pageWin.__dsOlympusMonsterMenu) return;
    window.__dsOlympusMonsterMenu = true;
    pageWin.__dsOlympusMonsterMenu = true;

    const GAME_PAGE_RE = /\/(game_dash|active_wave|battle|gates|olympus|tartarus|event_colosseum|dungeon|boss|pvp|pets|inventory|merchant|guild|blacksmith|relics|stats|event_page|battle_pass)\.php/i;
    const isGamePage = Boolean(document.querySelector('.game-topbar')) || GAME_PAGE_RE.test(location.pathname);
    if (!isGamePage) return;

    // =========================================================================
    // Constants & Olympus Regular Monster Roster (gate 5, waves 10..17)
    // =========================================================================
    const POS_KEY = 'ds_menu_pos_v1';
    const CFG_KEY = 'ds_olympus_mob_cfg_v1';
    const CATALOG_KEY = 'ds_olympus_wave_catalog_v1';
    const UID_KEY = 'ds_olympus_uid_v1';
    const CSK_KEY = 'ds_olympus_class_skills_v1';
    const GAF_KEY = 'ds_olympus_gaf_was_on';
    const INTENT_KEY = 'ds_olympus_running_v1';
    const STATS_KEY = 'ds_olympus_stats_v1';
    const LOG_KEY = 'ds_olympus_log_v1';
    const LOOT_EXP_KEY = 'ds_olympus_loot_exp_v1';
    const CLOUD_CFG_KEY = 'ds_olympus_cloud_cfg_v1';
    const CLOUD_META_KEY = 'ds_olympus_cloud_meta_v1';
    const CLOUD_POLLER_KEY = 'ds_olympus_cloud_poller_v1';
    const LOCAL_FARM_LOCK_KEY = 'ds_olympus_local_farm_lock_v1';
    const CLOUD_BC_NAME = 'ds_olympus_sync_v1';
    const TRACKER_BRIDGE_BC = 'ds_event_tracker_bridge_v1';
    const TAB_ID = 't_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
    const MARGIN = 8;
    const rawFetch = pageWin.fetch.bind(pageWin);
    const DRAG_THRESHOLD = 6;
    const DEFAULT_POS = { edgeX: 'right', offsetX: 14, edgeY: 'bottom', offsetY: 72 };

    const DEFAULT_WAVES = [
        {
            key: 'hermes', name: 'Hermes', subtitle: 'Golden Exchange', gate: 5, wave: 10,
            monsters: ['caduceus acolyte', 'gilded trickster', 'market shadow', 'roadside bandit', 'silver sandal runner', 'winged courier'],
            bosses: []
        },
        {
            key: 'artemis', name: 'Artemis', subtitle: 'Moonhunt Wilds', gate: 5, wave: 11,
            monsters: ['forest nymph archer', 'lunar wolf', 'moonlit huntress', 'sacred bear', 'silver stag guardian', 'twilight tracker'],
            bosses: []
        },
        {
            key: 'poseidon', name: 'Poseidon', subtitle: 'Drowned Steps', gate: 5, wave: 12,
            monsters: ['abyssal hoplite', 'coral gorgon', 'leviathan warden', 'maelstrom cavalier', 'tideglass magus', 'trenchborn oracle'],
            bosses: []
        },
        {
            key: 'ares', name: 'Ares', subtitle: 'Red Bastion', gate: 5, wave: 13,
            monsters: ['ashen chariot raider', 'blood-oath myrmidon', 'bronze legionnaire', 'fury-touched champion', 'spearwall hoplite', 'warhound of enyo'],
            bosses: []
        },
        {
            key: 'apollo', name: 'Apollo', subtitle: 'Sun Basilica', gate: 5, wave: 14,
            monsters: ['basilica exorcist', 'dawn choir acolyte', 'golden lyrist', 'laurel flamekeeper', 'radiant python', 'sun-lance centaur'],
            bosses: []
        },
        {
            key: 'athena', name: 'Athena', subtitle: 'Ivory War Library', gate: 5, wave: 15,
            monsters: ['aegis hoplite', 'bronze automaton', 'gorgon-sigil warden', 'ivory spearmaster', 'owl-eyed scribe', 'strategy shade'],
            bosses: []
        },
        {
            key: 'hera', name: 'Hera', subtitle: 'Crown Court', gate: 5, wave: 16,
            monsters: ['argive lion', 'crowned handmaiden', 'oathbound judge', 'peacock sentinel', 'royal scepter mage', 'vowbreaker shade'],
            bosses: []
        },
        {
            key: 'zeus', name: 'Zeus', subtitle: 'Storm Throne', gate: 5, wave: 17,
            monsters: ['aetheric cyclops', 'lightning hoplite', 'oracle of dodona', 'skyfire giant', 'storm eagle', 'thundercloud harpy'],
            bosses: []
        }
    ];

    const SLASHES = [
        [1000, -5, 'World Breaker Slash'],
        [200, -4, 'Legendary Slash'],
        [100, -3, 'Ultimate Slash'],
        [50, -2, 'Heroic Slash'],
        [10, -1, 'Power Slash'],
        [1, 0, 'Slash']
    ];
    const PLAIN_SKILL_IDS = new Set([0, -1, -2, -3, -4, -5]);
    const ADV_POTION = /adventur(?:er|e).*stamina/i;
    const STAM_POTS = {
        small: ['Small Stamina Potion'],
        large: ['Large Stamina Potion'],
        full: ['Full Stamina Potion'],
        adv: [ADV_POTION],
        any: ['Small Stamina Potion', 'Large Stamina Potion', 'Full Stamina Potion']
    };
    const MANA_POTS = { small: ['Mana Potion S'], large: ['Mana Potion L'] };
    const PACE = { careful: 1500, normal: 1000, fast: 600 };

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
        } catch {
            // Ignore quota/private mode errors
        }
    }

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    const clock = () => new Date().toTimeString().slice(0, 8);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmt = n => Number(n || 0).toLocaleString();
    const pretty = s => String(s || '').replace(/\b([a-z])/g, (m, c, i) => (i > 0 && /^(the|of|a)\b/.test(s.slice(i)) ? c : c.toUpperCase()));

    function short(n) {
        n = Number(n) || 0;
        if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
        if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + 'M';
        if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
        return String(Math.round(n));
    }

    function parseAmt(v) {
        const m = String(v || '').trim().toLowerCase().replace(/[, _]/g, '').match(/^(\d+(?:\.\d+)?)([kmbt])?$/);
        if (!m) return 0;
        const mul = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[m[2]] || 1;
        return Math.round(parseFloat(m[1]) * mul);
    }

    function getCookie(name) {
        const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
        return m ? decodeURIComponent(m[1]) : null;
    }

    function setCookie(name, value) {
        document.cookie = `${name}=${value}; path=/; expires=${new Date(Date.now() + 864e5).toUTCString()}; SameSite=Lax`;
    }

    const CLOSED_EVENT_RE = /the gate is closed|no event available right now|event has ended|event is closed/i;
    async function fetchPage(url) {
        const res = await rawFetch(url, { credentials: 'same-origin', cache: 'no-store' });
        const html = await res.text().catch(() => '');
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const title = (doc.querySelector('title')?.textContent || '').trim();
        const heading = (doc.querySelector('h1,h2,.event-title')?.textContent || '').trim();
        const bodyTxt = (doc.body?.textContent || '').slice(0, 1500);
        const isClosed = res.status === 404 || res.status === 410
            || CLOSED_EVENT_RE.test(title)
            || CLOSED_EVENT_RE.test(heading)
            || /there is no event available right now/i.test(bodyTxt);
        return { ok: res.ok, status: res.status, html, doc, isClosed };
    }

    async function getDoc(url) {
        const res = await rawFetch(url, { credentials: 'same-origin', cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status} on ${url.split('?')[0]}`);
        return new DOMParser().parseFromString(await res.text(), 'text/html');
    }

    async function postJson(url, data) {
        const res = await rawFetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams(data).toString()
        });
        const text = await res.text();
        try { return JSON.parse(text); } catch { return { _raw: text }; }
    }

    async function postForm(url, data) {
        const fd = new FormData();
        Object.entries(data).forEach(([k, v]) => fd.append(k, v));
        const res = await rawFetch(url, { method: 'POST', credentials: 'same-origin', body: fd });
        return res.text().catch(() => '');
    }

    // =========================================================================
    // Dynamic Wave & Monster Catalog + Configuration
    // =========================================================================
    const cloneWave = w => {
        const eventId = Number(w.eventId) || 0;
        const gate = eventId > 0 ? 0 : (Number(w.gate) || 5);
        const wave = Number.isFinite(Number(w.wave)) ? Number(w.wave) : (eventId > 0 ? 0 : 1);
        const defKey = eventId > 0 ? `ev${eventId}_w${wave}` : `g${gate}_w${wave}`;
        const defName = eventId > 0 ? (wave > 0 ? `Event ${eventId} W${wave}` : `Event ${eventId}`) : `Gate ${gate} W${wave}`;
        return {
            key: String(w.key || defKey),
            name: String(w.name || defName),
            subtitle: String(w.subtitle || ''),
            gate,
            eventId,
            wave,
            monsters: Array.from(new Set((Array.isArray(w.monsters) ? w.monsters : []).map(m => String(m || '').trim().toLowerCase()).filter(Boolean))).sort(),
            bosses: Array.from(new Set((Array.isArray(w.bosses) ? w.bosses : []).map(m => String(m || '').trim().toLowerCase()).filter(Boolean))).sort()
        };
    };

    let catalogMeta = { lastScanAt: 0 };
    function loadWaveCatalog() {
        const list = DEFAULT_WAVES.map(cloneWave);
        try {
            const raw = localStorage.getItem(CATALOG_KEY);
            const saved = raw ? JSON.parse(raw) : null;
            if (saved && Array.isArray(saved.waves)) {
                catalogMeta.lastScanAt = Number(saved.lastScanAt) || 0;
                saved.waves.forEach(sw => {
                    const swEvent = Number(sw && sw.eventId) || 0;
                    const swGate = Number(sw && sw.gate) || 0;
                    const swWave = Number(sw && sw.wave);
                    if (!sw || (!swGate && !swEvent) || !Number.isFinite(swWave) || swWave < 0 || (!swEvent && swWave <= 0)) return;
                    const existing = list.find(x => (swEvent > 0 ? (x.eventId === swEvent && x.wave === swWave) : (x.gate === swGate && x.wave === swWave)) || x.key === sw.key);
                    if (existing) {
                        if (sw.name) existing.name = String(sw.name);
                        if (sw.subtitle) existing.subtitle = String(sw.subtitle);
                        existing.monsters = Array.from(new Set([...existing.monsters, ...((sw.monsters || []).map(m => String(m || '').trim().toLowerCase()).filter(Boolean))])).sort();
                        existing.bosses = Array.from(new Set([...existing.bosses, ...((sw.bosses || []).map(m => String(m || '').trim().toLowerCase()).filter(Boolean))])).sort();
                    } else {
                        list.push(cloneWave(sw));
                    }
                });
            }
        } catch { /* ignore */ }
        return list;
    }

    let WAVES = loadWaveCatalog();
    let waveMap = Object.fromEntries(WAVES.map(w => [w.key, w]));
    let defaultWaves = Object.fromEntries(WAVES.map(w => [w.key, true]));

    function saveWaveCatalog() {
        try {
            localStorage.setItem(CATALOG_KEY, JSON.stringify({ lastScanAt: catalogMeta.lastScanAt || Date.now(), waves: WAVES }));
        } catch { /* ignore */ }
    }

    function normalizeWaveOrder(raw) {
        const valid = new Set(WAVES.map(w => w.key));
        const out = Array.isArray(raw) ? raw.filter(k => valid.has(k)) : [];
        WAVES.forEach(w => { if (!out.includes(w.key)) out.push(w.key); });
        return out;
    }

    const savedCfg = loadJSON(CFG_KEY, {});
    const cfg = {
        bigSlash: Number(savedCfg.bigSlash) || 1000,
        smart: savedCfg.smart !== false,
        potion: savedCfg.potion || 'large',
        maxPotions: Number.isFinite(Number(savedCfg.maxPotions)) ? Number(savedCfg.maxPotions) : 20,
        speed: savedCfg.speed || 'normal',
        whenDone: savedCfg.whenDone || 'watch',
        loot: savedCfg.loot !== false,
        lootScope: savedCfg.lootScope === 'all' ? 'all' : 'target',
        lootFirst: savedCfg.lootFirst !== false,
        lootExpLeftPct: Number.isFinite(Number(savedCfg.lootExpLeftPct)) ? Math.min(100, Math.max(0, Number(savedCfg.lootExpLeftPct))) : 30,
        keepLoot: Boolean(savedCfg.keepLoot),
        includeBosses: Boolean(savedCfg.includeBosses),
        classSkill: savedCfg.classSkill || '',
        classOnly: Boolean(savedCfg.classOnly),
        classMana: Boolean(savedCfg.classMana),
        manaPotion: savedCfg.manaPotion || 'small',
        maxMana: Number.isFinite(Number(savedCfg.maxMana)) ? Number(savedCfg.maxMana) : 20,
        waveOrder: normalizeWaveOrder(savedCfg.waveOrder),
        waves: { ...defaultWaves, ...(savedCfg.waves || {}) },
        limits: { ...(savedCfg.limits || {}) },
        updatedAt: Number(savedCfg.updatedAt) || 0
    };

    function rebuildWaveIndex() {
        waveMap = Object.fromEntries(WAVES.map(w => [w.key, w]));
        defaultWaves = Object.fromEntries(WAVES.map(w => [w.key, true]));
        WAVES.forEach(w => {
            if (cfg.waves[w.key] === undefined) cfg.waves[w.key] = true;
        });
        cfg.waveOrder = normalizeWaveOrder(cfg.waveOrder);
    }
    const saveCfg = (fromRemote = false) => {
        if (!fromRemote) cfg.updatedAt = Date.now();
        saveJSON(CFG_KEY, cfg);
        if (!fromRemote && typeof onLocalStateMutated === 'function') onLocalStateMutated('cfg');
    };

    let posState = loadJSON(POS_KEY, DEFAULT_POS);
    let isOpen = false;
    let activeTab = 'fight';

    const trackerBridgeBc = typeof BroadcastChannel === 'function' ? new BroadcastChannel(TRACKER_BRIDGE_BC) : null;
    function emitTrackerEvent(type, detail = {}) {
        const payload = { type, ...detail, ts: Date.now() };
        try { window.dispatchEvent(new CustomEvent('ds_olympus_tracker_ev', { detail: payload })); } catch { /* ignore */ }
        if (trackerBridgeBc) {
            try { trackerBridgeBc.postMessage(payload); } catch { /* ignore */ }
        }
    }

    class Halt extends Error {}
    class Needs extends Error {}

    const SEVEN_DAYS_MS = 7 * 86400000;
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

    const DEFAULT_RUN = {
        cleared: 0,
        kills: 0,
        levelUps: 0,
        lastKnownLevel: null,
        hits: 0,
        potions: 0,
        mana: 0,
        heals: 0,
        dmg: 0,
        looted: 0,
        potionsByType: {},
        killsByMonster: {},
        history: [],
        csOff: false,
        updatedAt: 0,
        resetAt: 0
    };

    function loadRunStats() {
        const s = loadJSON(STATS_KEY, DEFAULT_RUN);
        s.potionsByType = { ...(s.potionsByType || {}) };
        s.killsByMonster = { ...(s.killsByMonster || {}) };
        s.history = prune7dHistory(s.history);
        s.csOff = false;
        s.updatedAt = Number(s.updatedAt) || 0;
        s.resetAt = Number(s.resetAt) || 0;
        return s;
    }

    function loadSavedLog() {
        try {
            const raw = localStorage.getItem(LOG_KEY);
            const arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr.slice(-80) : [];
        } catch {
            return [];
        }
    }

    const state = {
        on: false,
        stopReq: false,
        status: 'idle', // idle | running | waiting | stopped | error | done
        act: 'Pick monsters and damage limits in Targets, then press Start.',
        sub: '',
        target: null,
        fight: null,
        run: loadRunStats(),
        log: loadSavedLog()
    };

    const saveRunStats = (fromRemote = false) => {
        if (!fromRemote) state.run.updatedAt = Date.now();
        saveJSON(STATS_KEY, state.run);
        if (!fromRemote && typeof onLocalStateMutated === 'function') onLocalStateMutated('stats');
    };
    const saveLogs = () => {
        try { localStorage.setItem(LOG_KEY, JSON.stringify(state.log.slice(-80))); } catch { /* ignore */ }
    };
    const isWanted = () => {
        try { return localStorage.getItem(INTENT_KEY) === '1'; } catch { return false; }
    };
    const setWanted = on => {
        try {
            if (on) localStorage.setItem(INTENT_KEY, '1');
            else localStorage.removeItem(INTENT_KEY);
        } catch { /* ignore */ }
        if (typeof broadcastTabSync === 'function') broadcastTabSync('intent');
    };

    const resetRunStats = () => {
        const keepLv = state.run.lastKnownLevel;
        const now = Date.now();
        const prevHist = prune7dHistory(state.run.history, now);
        const hasData = (state.run.kills || 0) > 0 || (state.run.cleared || 0) > 0
            || (state.run.looted || 0) > 0 || (state.run.levelUps || 0) > 0
            || (state.run.hits || 0) > 0 || (state.run.potions || 0) > 0
            || (state.run.dmg || 0) > 0;
        if (hasData) {
            prevHist.unshift({
                id: now,
                ts: now,
                dateKey: getTodayKey(),
                time: clock(),
                kills: state.run.kills || 0,
                cleared: state.run.cleared || 0,
                looted: state.run.looted || 0,
                levelUps: state.run.levelUps || 0,
                hits: state.run.hits || 0,
                potions: state.run.potions || 0,
                dmg: state.run.dmg || 0
            });
        }
        state.run = {
            ...DEFAULT_RUN,
            lastKnownLevel: keepLv,
            potionsByType: {},
            killsByMonster: {},
            history: prune7dHistory(prevHist, now),
            updatedAt: now,
            resetAt: now
        };
        saveRunStats(false);
    };

    function recordPotion(name, count = 1) {
        if (!name || count <= 0) return;
        state.run.potionsByType[name] = (state.run.potionsByType[name] || 0) + count;
        saveRunStats();
    }

    function getMonsterTrack(name) {
        const key = String(name || '').trim().toLowerCase();
        if (!key) return null;
        if (!state.run.killsByMonster[key]) {
            state.run.killsByMonster[key] = { done: 0, kills: 0, hits: 0, dmg: 0 };
        }
        return state.run.killsByMonster[key];
    }

    // =========================================================================
    // Level-Up Tracking & Live Page Resource Observer
    // =========================================================================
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

    let deferBootLevelCheck = false;
    function handleObservedLevel(newLevel, { isInitialDom = false } = {}) {
        if (!Number.isFinite(newLevel) || newLevel <= 0) return null;
        if (isInitialDom && deferBootLevelCheck) return null;
        if (state.run.lastKnownLevel === null || state.run.lastKnownLevel === undefined) {
            state.run.lastKnownLevel = newLevel;
            saveRunStats();
            return null;
        }
        // Page DOM or cached HTML can lag behind background fetch level-ups; never regress lastKnownLevel downward.
        if (newLevel <= state.run.lastKnownLevel) {
            return null;
        }

        const diff = newLevel - state.run.lastKnownLevel;
        state.run.lastKnownLevel = newLevel;
        state.run.levelUps = (state.run.levelUps || 0) + diff;
        saveRunStats();
        emitTrackerEvent('level_up', { level: newLevel, diff });
        say(`Level Up! Reached LV ${newLevel} (+${diff}).`, 'g');
        if (typeof paint === 'function') paint();
        return null;
    }

    // Cache potion names by inv_id so manual potion clicks in the page UI can also refresh resources
    const knownPotionsById = {};
    function cacheDomPotions(doc = document) {
        doc.querySelectorAll('.potion-card').forEach(c => {
            const name = ((c.querySelector('.potion-name span') || c.querySelector('.potion-name') || {}).textContent || '').trim();
            const id = c.getAttribute('data-inv-id') || c.getAttribute('data-item-id') || '';
            if (name && id) knownPotionsById[id] = name;
        });
    }
    cacheDomPotions(document);

    // Observe manual page attacks, heals, loots, and stamina potions cleanly without breaking other hooks
    if (!pageWin.__dsCombatFetchHooked) {
        pageWin.__dsCombatFetchHooked = true;
        const prevPageFetch = pageWin.fetch.bind(pageWin);
        pageWin.fetch = async function (...args) {
            const url = String(typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '');
            const init = args[1] || {};
            const method = String(init.method || 'GET').toUpperCase();
            const res = await prevPageFetch(...args);
            try {
                if (/\/damage\.php/i.test(url)) {
                    res.clone().json().then(j => applyDamageJsonResources(j)).catch(() => {});
                } else if (/\/user_heal_potion\.php/i.test(url)) {
                    refreshResources(true);
                } else if (/\/loot\.php/i.test(url)) {
                    refreshResources(true);
                } else if (/\/use_item\.php/i.test(url) && method === 'POST') {
                    res.clone().text().then(t => {
                        if (/success/i.test(t) || (t.trim() !== '' && !/error|fail|invalid|not enough|not found/i.test(t))) {
                            refreshResources(true);
                        }
                    }).catch(() => {});
                }
            } catch { /* ignore observer errors */ }
            return res;
        };
    }

    // =========================================================================
    // Cross-Device Cloud Sync (Firebase Realtime DB) & Multi-Tab Coordinator
    // =========================================================================
    const CLOUD_ACTIVE_POLL_MS = 4000;
    const CLOUD_IDLE_POLL_MS = 5000;
    const CLOUD_HEARTBEAT_GAP_MS = 30000;
    const CLOUD_MIN_WRITE_GAP_MS = 5000;
    const CLOUD_LEASE_STALE_MS = 120000;
    const TAB_POLLER_TTL_MS = 12000;
    const TAB_FARM_TTL_MS = 12000;

    const defaultDeviceName = () => (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ? 'Mobile' : 'Laptop');

    function normalizeDbUrl(raw) {
        let s = String(raw || '').trim();
        if (!s) return '';
        if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
        s = s.replace(/\/+$/, '').replace(/\.json$/i, '');
        return s;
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
            lastHandledSeq: Number(raw.lastHandledSeq) || 0,
            selectedRemoteId: String(raw.selectedRemoteId || ''),
            devices: raw.devices && typeof raw.devices === 'object' ? raw.devices : {},
            control: raw.control && typeof raw.control === 'object'
                ? raw.control
                : { ownerDeviceId: '', ownerName: '', running: false, heartbeatAt: 0, seq: 0, command: null },
            remoteStatus: raw.remoteStatus && typeof raw.remoteStatus === 'object' ? raw.remoteStatus : null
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
        return `${base}/olympus_sync/${encodeURIComponent(room)}${sub}.json${authQ}`;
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
        } catch {
            return null;
        }
    }

    function tryAcquireLease(key, ttlMs, force = false) {
        const cur = readLease(key);
        const now = Date.now();
        if (!force && cur && cur.tabId !== TAB_ID && (now - Number(cur.ts || 0)) < ttlMs) {
            return false;
        }
        try {
            localStorage.setItem(key, JSON.stringify({ tabId: TAB_ID, ts: now }));
            const verify = readLease(key);
            return Boolean(verify && verify.tabId === TAB_ID);
        } catch {
            return false;
        }
    }

    function releaseLease(key) {
        const cur = readLease(key);
        if (cur && cur.tabId === TAB_ID) {
            try { localStorage.removeItem(key); } catch { /* ignore */ }
        }
    }

    function isAnotherTabFarmingLocally() {
        if (state.on) return false;
        const cur = readLease(LOCAL_FARM_LOCK_KEY);
        return Boolean(cur && cur.tabId !== TAB_ID && (Date.now() - Number(cur.ts || 0)) < TAB_FARM_TTL_MS);
    }

    function getRemoteOwnerInfo() {
        const ctrl = cloudMeta.control || {};
        if (!ctrl.running || !ctrl.ownerDeviceId || ctrl.ownerDeviceId === cloudCfg.deviceId) return null;
        const age = Date.now() - Number(ctrl.heartbeatAt || 0);
        if (age > CLOUD_LEASE_STALE_MS) return null;
        return { deviceId: ctrl.ownerDeviceId, name: ctrl.ownerName || 'Other device', heartbeatAt: ctrl.heartbeatAt, age };
    }

    function getKnownOtherDevices() {
        const out = [];
        const devs = cloudMeta.devices || {};
        Object.entries(devs).forEach(([id, info]) => {
            if (!id || id === cloudCfg.deviceId) return;
            out.push({
                id,
                name: (info && info.name) || id.slice(0, 8),
                lastSeen: Number(info && info.lastSeen) || 0
            });
        });
        out.sort((a, b) => b.lastSeen - a.lastSeen);
        return out;
    }

    function getTargetRemoteDevice() {
        const others = getKnownOtherDevices();
        if (!others.length) return null;
        if (cloudMeta.selectedRemoteId) {
            const match = others.find(d => d.id === cloudMeta.selectedRemoteId);
            if (match) return match;
        }
        return others[0];
    }

    function reloadFromStorageKind(kind) {
        if (kind === 'cfg' || kind === 'all') {
            const nextCfg = loadJSON(CFG_KEY, {});
            Object.assign(cfg, {
                bigSlash: Number(nextCfg.bigSlash) || 1000,
                smart: nextCfg.smart !== false,
                potion: nextCfg.potion || 'large',
                maxPotions: Number.isFinite(Number(nextCfg.maxPotions)) ? Number(nextCfg.maxPotions) : 20,
                speed: nextCfg.speed || 'normal',
                whenDone: nextCfg.whenDone || 'watch',
                loot: nextCfg.loot !== false,
                lootScope: nextCfg.lootScope === 'all' ? 'all' : 'target',
                lootFirst: nextCfg.lootFirst !== false,
                lootExpLeftPct: Number.isFinite(Number(nextCfg.lootExpLeftPct)) ? Math.min(100, Math.max(0, Number(nextCfg.lootExpLeftPct))) : 30,
                keepLoot: Boolean(nextCfg.keepLoot),
                includeBosses: Boolean(nextCfg.includeBosses),
                classSkill: nextCfg.classSkill || '',
                classOnly: Boolean(nextCfg.classOnly),
                classMana: Boolean(nextCfg.classMana),
                manaPotion: nextCfg.manaPotion || 'small',
                maxMana: Number.isFinite(Number(nextCfg.maxMana)) ? Number(nextCfg.maxMana) : 20,
                waveOrder: normalizeWaveOrder(nextCfg.waveOrder),
                waves: { ...defaultWaves, ...(nextCfg.waves || {}) },
                limits: { ...(nextCfg.limits || {}) },
                updatedAt: Number(nextCfg.updatedAt) || 0
            });
            if (typeof syncConfigInputsUI === 'function') syncConfigInputsUI();
        }
        if (kind === 'stats' || kind === 'all') {
            const keepCs = state.on ? state.run.csOff : false;
            state.run = loadRunStats();
            state.run.csOff = keepCs;
        }
        if (kind === 'logs' || kind === 'all') {
            state.log = loadSavedLog();
            if (typeof renderLog === 'function') renderLog();
        }
        if (kind === 'meta' || kind === 'all') {
            cloudMeta = loadCloudMeta();
            checkRemoteTakeoverStop();
        }
        if (kind === 'intent' || kind === 'all') {
            if (!isWanted() && state.on) {
                state.stopReq = true;
            } else if (isWanted() && !state.on && !isAnotherTabFarmingLocally() && typeof launchFarm === 'function') {
                setTimeout(() => {
                    if (isWanted() && !state.on && !isAnotherTabFarmingLocally()) launchFarm(true, { skipTakeoverWait: true });
                }, 250);
            }
        }
        if (typeof paint === 'function') paint();
    }

    if (cloudBc) {
        cloudBc.onmessage = ev => {
            const data = ev && ev.data;
            if (!data || data.tabId === TAB_ID) return;
            reloadFromStorageKind(data.kind || 'all');
        };
    }

    window.addEventListener('storage', ev => {
        if (!ev || !ev.key) return;
        const map = {
            [CFG_KEY]: 'cfg',
            [STATS_KEY]: 'stats',
            [LOG_KEY]: 'logs',
            [INTENT_KEY]: 'intent',
            [CLOUD_META_KEY]: 'meta'
        };
        if (map[ev.key]) reloadFromStorageKind(map[ev.key]);
        if (ev.key === CLOUD_CFG_KEY) {
            cloudCfg = loadCloudCfg();
            if (typeof paint === 'function') paint();
        }
    });

    function parseRawHeaders(raw) {
        const out = {};
        String(raw || '').split(/\r?\n/).forEach(line => {
            const idx = line.indexOf(':');
            if (idx > 0) {
                out[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
            }
        });
        return out;
    }

    function cloudHttp({ method = 'GET', url, body = null, headers: extraHeaders = null }) {
        return new Promise((resolve, reject) => {
            const gmReq = typeof GM_xmlhttpRequest === 'function'
                ? GM_xmlhttpRequest
                : (typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function' ? GM.xmlHttpRequest : null);
            if (!gmReq) {
                reject(new Error('Tampermonkey GM_xmlhttpRequest permission missing. Update the userscript header.'));
                return;
            }
            const headers = {
                Accept: 'application/json',
                ...(extraHeaders || {})
            };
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
                    resolve({
                        status: res.status,
                        text: res.responseText || '',
                        json,
                        headers: parseRawHeaders(res.responseHeaders)
                    });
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

    function maxNumMap(a = {}, b = {}) {
        const out = { ...a };
        Object.entries(b || {}).forEach(([k, v]) => {
            const n = Number(v) || 0;
            out[k] = Math.max(Number(out[k]) || 0, n);
        });
        return out;
    }

    function mergeMonstersMap(localMap = {}, remoteMap = {}) {
        const out = {};
        const keys = new Set([...Object.keys(localMap || {}), ...Object.keys(remoteMap || {})]);
        keys.forEach(k => {
            const l = localMap[k] || {};
            const r = remoteMap[k] || {};
            out[k] = {
                done: Math.max(Number(l.done) || 0, Number(r.done) || 0),
                kills: Math.max(Number(l.kills) || 0, Number(r.kills) || 0),
                hits: Math.max(Number(l.hits) || 0, Number(r.hits) || 0),
                dmg: Math.max(Number(l.dmg) || 0, Number(r.dmg) || 0)
            };
        });
        return out;
    }

    function mergeRemotePayload(remote) {
        if (!remote || typeof remote !== 'object') return { localAhead: true };
        let uiNeedsSync = false;
        let localAhead = false;

        // 1. Config (latest writer wins by updatedAt)
        const rCfg = remote.cfg;
        if (rCfg && typeof rCfg === 'object') {
            const rAt = Number(rCfg.updatedAt) || 0;
            const lAt = Number(cfg.updatedAt) || 0;
            if (rAt > lAt) {
                Object.assign(cfg, {
                    bigSlash: Number(rCfg.bigSlash) || 1000,
                    smart: rCfg.smart !== false,
                    potion: rCfg.potion || 'large',
                    maxPotions: Number.isFinite(Number(rCfg.maxPotions)) ? Number(rCfg.maxPotions) : 20,
                    speed: rCfg.speed || 'normal',
                    whenDone: rCfg.whenDone || 'watch',
                    loot: rCfg.loot !== false,
                    lootScope: rCfg.lootScope === 'all' ? 'all' : 'target',
                    lootFirst: rCfg.lootFirst !== false,
                    lootExpLeftPct: Number.isFinite(Number(rCfg.lootExpLeftPct)) ? Math.min(100, Math.max(0, Number(rCfg.lootExpLeftPct))) : 30,
                    keepLoot: Boolean(rCfg.keepLoot),
                    includeBosses: Boolean(rCfg.includeBosses),
                    classSkill: rCfg.classSkill || '',
                    classOnly: Boolean(rCfg.classOnly),
                    classMana: Boolean(rCfg.classMana),
                    manaPotion: rCfg.manaPotion || 'small',
                    maxMana: Number.isFinite(Number(rCfg.maxMana)) ? Number(rCfg.maxMana) : 20,
                    waveOrder: normalizeWaveOrder(rCfg.waveOrder),
                    waves: { ...defaultWaves, ...(rCfg.waves || {}) },
                    limits: { ...(rCfg.limits || {}) },
                    updatedAt: rAt
                });
                saveCfg(true);
                uiNeedsSync = true;
            } else if (lAt > rAt) {
                localAhead = true;
            }
        }

        // 2. Run Stats (monotonic merge unless newer resetAt)
        const rStats = remote.stats;
        if (rStats && typeof rStats === 'object') {
            const rReset = Number(rStats.resetAt) || 0;
            const lReset = Number(state.run.resetAt) || 0;
            const mergedRunHist = unionHistory7d(state.run.history, rStats.history);
            if (rReset > lReset) {
                const keepCs = state.on ? state.run.csOff : false;
                state.run = {
                    ...DEFAULT_RUN,
                    ...rStats,
                    potionsByType: { ...(rStats.potionsByType || {}) },
                    killsByMonster: { ...(rStats.killsByMonster || {}) },
                    history: mergedRunHist,
                    csOff: keepCs,
                    resetAt: rReset,
                    updatedAt: Math.max(Date.now(), Number(rStats.updatedAt) || rReset)
                };
                saveRunStats(true);
            } else if (rReset === lReset) {
                let statsChanged = false;
                if (JSON.stringify(mergedRunHist) !== JSON.stringify(state.run.history || [])) {
                    state.run.history = mergedRunHist;
                    statsChanged = true;
                }
                ['cleared', 'kills', 'levelUps', 'hits', 'potions', 'mana', 'heals', 'dmg', 'looted'].forEach(k => {
                    const nv = Math.max(Number(state.run[k]) || 0, Number(rStats[k]) || 0);
                    if (nv !== (Number(state.run[k]) || 0)) { state.run[k] = nv; statsChanged = true; }
                });
                if (Number(rStats.lastKnownLevel) > (Number(state.run.lastKnownLevel) || 0)) {
                    state.run.lastKnownLevel = Number(rStats.lastKnownLevel);
                    statsChanged = true;
                }
                const mergedPots = maxNumMap(state.run.potionsByType, rStats.potionsByType);
                if (JSON.stringify(mergedPots) !== JSON.stringify(state.run.potionsByType || {})) {
                    state.run.potionsByType = mergedPots;
                    statsChanged = true;
                }
                const mergedMobs = mergeMonstersMap(state.run.killsByMonster, rStats.killsByMonster);
                if (JSON.stringify(mergedMobs) !== JSON.stringify(state.run.killsByMonster || {})) {
                    state.run.killsByMonster = mergedMobs;
                    statsChanged = true;
                }
                if ((Number(state.run.updatedAt) || 0) > (Number(rStats.updatedAt) || 0)) localAhead = true;
                state.run.updatedAt = Math.max(Number(state.run.updatedAt) || 0, Number(rStats.updatedAt) || 0);
                if (statsChanged) saveRunStats(true);
            } else {
                localAhead = true;
            }
        }

        // 3. Live snapshot ONLY while another remote device is actively running and newer than local server reads
        const snap = remote.liveSnapshot;
        const rCtrl = remote.control || {};
        const remoteOwnerRunning = Boolean(rCtrl.running && rCtrl.ownerDeviceId && rCtrl.ownerDeviceId !== cloudCfg.deviceId && (Date.now() - Number(rCtrl.heartbeatAt || 0)) < CLOUD_LEASE_STALE_MS);
        const snapTs = snap && typeof snap === 'object' ? (Number(snap.ts) || 0) : 0;
        if (!state.on && remoteOwnerRunning && snapTs > (Number(liveRes.lastSnapshotTs) || 0) && snapTs >= (Number(liveRes.lastServerTs) || 0)) {
            liveRes.lastSnapshotTs = snapTs;
            if (snap.stamCur !== undefined) liveRes.stamCur = snap.stamCur;
            if (snap.stamMax !== undefined) liveRes.stamMax = snap.stamMax;
            if (snap.hpCur !== undefined) liveRes.hpCur = snap.hpCur;
            if (snap.hpMax !== undefined) liveRes.hpMax = snap.hpMax;
            if (snap.manaCur !== undefined) liveRes.manaCur = snap.manaCur;
            if (snap.manaMax !== undefined) liveRes.manaMax = snap.manaMax;
            if (snap.expCur !== undefined) liveRes.expCur = snap.expCur;
            if (snap.expMax !== undefined) liveRes.expMax = snap.expMax;
            if (snap.expPct !== undefined) liveRes.expPct = snap.expPct;
            if (snap.level !== undefined) liveRes.level = snap.level;
        }

        if (uiNeedsSync && typeof syncConfigInputsUI === 'function') syncConfigInputsUI();
        return { localAhead };
    }

    function buildCloudPayload(mergedDevices, control, remoteStatusOverride = null) {
        const now = Date.now();
        const devices = { ...(mergedDevices || {}) };
        devices[cloudCfg.deviceId] = { name: cloudCfg.deviceName, lastSeen: now };
        const cutoff = now - 14 * 86400000;
        Object.keys(devices).forEach(k => {
            if (k !== cloudCfg.deviceId && (Number(devices[k]?.lastSeen) || 0) < cutoff) delete devices[k];
        });

        const liveSnapshot = state.on || (liveRes.stamCur !== null && (now - (liveRes.lastSnapshotTs || 0) < 60000))
            ? {
                stamCur: liveRes.stamCur,
                stamMax: liveRes.stamMax,
                hpCur: liveRes.hpCur,
                hpMax: liveRes.hpMax,
                manaCur: liveRes.manaCur,
                manaMax: liveRes.manaMax,
                expCur: liveRes.expCur,
                expMax: liveRes.expMax,
                expPct: liveRes.expPct,
                level: liveRes.level,
                ts: now
            }
            : null;

        let nextRemoteStatus = remoteStatusOverride || cloudMeta.remoteStatus;
        if (state.on || (control && control.ownerDeviceId === cloudCfg.deviceId && control.running)) {
            nextRemoteStatus = {
                deviceId: cloudCfg.deviceId,
                deviceName: cloudCfg.deviceName,
                status: state.status,
                act: state.act,
                sub: state.sub,
                target: state.target,
                ts: now
            };
        }

        return {
            version: 1,
            updatedAt: now,
            updatedBy: cloudCfg.deviceId,
            cfg: { ...cfg, updatedAt: cfg.updatedAt || now },
            stats: { ...state.run, csOff: false, updatedAt: state.run.updatedAt || now, resetAt: state.run.resetAt || 0 },
            devices,
            control,
            remoteStatus: nextRemoteStatus,
            liveSnapshot
        };
    }

    function checkRemoteTakeoverStop() {
        const ctrl = cloudMeta.control || {};
        if (!state.on && !isWanted()) return false;
        const ownerOther = ctrl.running && ctrl.ownerDeviceId && ctrl.ownerDeviceId !== cloudCfg.deviceId && (Date.now() - Number(ctrl.heartbeatAt || 0)) < CLOUD_LEASE_STALE_MS;
        const stopCmd = ctrl.command && ctrl.command.action === 'stop' && (!ctrl.command.targetDeviceId || ctrl.command.targetDeviceId === cloudCfg.deviceId) && Number(ctrl.command.seq || 0) > (cloudMeta.lastHandledSeq || 0);
        if (ownerOther || stopCmd) {
            if (stopCmd) {
                cloudMeta.lastHandledSeq = Number(ctrl.command.seq);
                saveJSON(CLOUD_META_KEY, cloudMeta);
            }
            setWanted(false);
            state.stopReq = true;
            if (typeof say === 'function') {
                say(ownerOther ? `Stopped: ${ctrl.ownerName || 'Another device'} took over.` : 'Stopped remotely.', 'e');
            }
            if (typeof paint === 'function') paint();
            return true;
        }
        return false;
    }

    let cloudDirty = false;
    let cloudPushTimer = null;
    let cloudQueue = Promise.resolve();

    function enqueueCloud(fn) {
        const next = cloudQueue.then(fn, fn);
        cloudQueue = next.catch(() => {});
        return next;
    }

    function syncCloud({ pushLocal = false, mutator = null, immediate = false, dataOnly = false, skipStopCheck = false } = {}) {
        if (!isCloudConfigured()) return Promise.resolve({ ok: false, skipped: true });
        return enqueueCloud(async () => {
            try {
                const dbEndpoint = firebaseUrl();
                const getHeaders = { 'X-Firebase-ETag': 'true' };
                if (cloudMeta.etag && !immediate && !dataOnly) getHeaders['If-None-Match'] = cloudMeta.etag;

                const res = await cloudHttp({
                    method: 'GET',
                    url: dbEndpoint,
                    headers: getHeaders
                });

                let remote = null;
                if (res.status === 304 && cloudMeta.lastRemoteDoc) {
                    remote = cloudMeta.lastRemoteDoc;
                } else {
                    if (res.status < 200 || res.status >= 300) {
                        throw formatCloudErr(res, 'Sync read failed');
                    }
                    if (res.headers && res.headers.etag) cloudMeta.etag = res.headers.etag;
                    remote = res.json && typeof res.json === 'object' ? res.json : null;
                    if (remote) cloudMeta.lastRemoteDoc = remote;
                }

                const { localAhead } = mergeRemotePayload(remote);
                const mergedDevices = { ...(cloudMeta.devices || {}), ...((remote && remote.devices) || {}) };
                mergedDevices[cloudCfg.deviceId] = { name: cloudCfg.deviceName, lastSeen: Date.now() };

                let ctrl = {
                    ownerDeviceId: '',
                    ownerName: '',
                    running: false,
                    heartbeatAt: 0,
                    seq: 0,
                    command: null,
                    ...((remote && remote.control) || {})
                };

                const deviceMissing = !(remote && remote.devices && remote.devices[cloudCfg.deviceId]);
                let wantWrite = Boolean(pushLocal || localAhead || !remote || deviceMissing);
                let mustWriteNow = Boolean(mutator || !remote || dataOnly);
                let triggerAction = null;

                if (!dataOnly && typeof mutator === 'function') {
                    const resMut = mutator(ctrl, remote);
                    if (resMut && typeof resMut === 'object') ctrl = resMut;
                    wantWrite = true;
                    mustWriteNow = true;
                }

                // Process incoming takeover or remote commands unless this is a pure Data-Only sync
                const cmd = ctrl.command;
                const cmdIsForMe = !dataOnly && cmd && (!cmd.targetDeviceId || cmd.targetDeviceId === cloudCfg.deviceId);
                const cmdSeq = cmd ? Number(cmd.seq || 0) : 0;

                if (!dataOnly && !mutator && !switchingHereInProgress && !skipStopCheck && ctrl.running && ctrl.ownerDeviceId && ctrl.ownerDeviceId !== cloudCfg.deviceId && (Date.now() - Number(ctrl.heartbeatAt || 0)) < CLOUD_LEASE_STALE_MS) {
                    if (state.on || isWanted()) {
                        setWanted(false);
                        state.stopReq = true;
                        if (typeof say === 'function') say(`Stopped: switched to ${ctrl.ownerName || 'other device'}.`, 'e');
                    }
                } else if (cmdIsForMe && cmdSeq > (cloudMeta.lastHandledSeq || 0)) {
                    cloudMeta.lastHandledSeq = cmdSeq;
                    if (cmd.action === 'stop') {
                        ctrl.command = null;
                        if (ctrl.ownerDeviceId === cloudCfg.deviceId) ctrl.running = false;
                        wantWrite = true;
                        mustWriteNow = true;
                        triggerAction = 'stop';
                    } else if (cmd.action === 'start') {
                        ctrl.ownerDeviceId = cloudCfg.deviceId;
                        ctrl.ownerName = cloudCfg.deviceName;
                        ctrl.running = true;
                        ctrl.heartbeatAt = Date.now();
                        ctrl.seq = cmdSeq;
                        ctrl.command = null;
                        wantWrite = true;
                        mustWriteNow = true;
                        triggerAction = 'start';
                    }
                }

                const sinceWrite = Date.now() - (cloudMeta.lastWriteAt || 0);
                if (!dataOnly && state.on && ctrl.ownerDeviceId === cloudCfg.deviceId && ctrl.running && sinceWrite >= CLOUD_HEARTBEAT_GAP_MS) {
                    ctrl.heartbeatAt = Date.now();
                    wantWrite = true;
                }

                const canBackgroundWrite = sinceWrite >= CLOUD_MIN_WRITE_GAP_MS;
                const doWrite = wantWrite && (immediate || mustWriteNow || canBackgroundWrite);

                if (doWrite) {
                    const payload = buildCloudPayload(mergedDevices, ctrl);
                    let writeBody = payload;
                    let writeMethod = 'PUT';
                    if (dataOnly) {
                        // Data-Only Sync: PATCH only data/settings/history/devices, never touching control/running state
                        writeMethod = 'PATCH';
                        writeBody = {
                            version: payload.version,
                            updatedAt: payload.updatedAt,
                            updatedBy: payload.updatedBy,
                            cfg: payload.cfg,
                            stats: payload.stats,
                            devices: payload.devices
                        };
                    }
                    const writeRes = await cloudHttp({
                        method: writeMethod,
                        url: dbEndpoint,
                        body: writeBody,
                        headers: { 'X-Firebase-ETag': 'true' }
                    });
                    if (writeRes.status < 200 || writeRes.status >= 300) {
                        throw formatCloudErr(writeRes, 'Sync write failed');
                    }
                    if (writeRes.headers && writeRes.headers.etag) cloudMeta.etag = writeRes.headers.etag;
                    else cloudMeta.etag = '';
                    cloudMeta.lastRemoteDoc = dataOnly
                        ? { ...(remote || {}), ...writeBody, control: ctrl }
                        : payload;
                    cloudMeta.lastWriteAt = Date.now();
                    cloudDirty = false;
                    if (!dataOnly) cloudMeta.remoteStatus = payload.remoteStatus;
                } else {
                    if (wantWrite) cloudDirty = true;
                    if (remote && remote.remoteStatus) cloudMeta.remoteStatus = remote.remoteStatus;
                }

                cloudMeta.lastSyncAt = Date.now();
                cloudMeta.lastError = '';
                cloudMeta.devices = mergedDevices;
                cloudMeta.control = ctrl;
                saveCloudMeta();

                if (triggerAction === 'stop') {
                    setWanted(false);
                    state.stopReq = true;
                    if (typeof say === 'function') say(`Stopped remotely by ${cmd.requestedBy || 'other device'}.`, 'e');
                } else if (triggerAction === 'start' && !state.on && typeof launchFarm === 'function') {
                    if (typeof say === 'function') say(`Remote Start received from ${cmd.requestedBy || 'other device'}.`, 'g');
                    setWanted(true);
                    setTimeout(() => {
                        if (isWanted() && !state.on && !isAnotherTabFarmingLocally()) {
                            launchFarm(false, { skipRemoteCheck: true, alreadyClaimed: true });
                        }
                    }, 50);
                }

                if (typeof paint === 'function') paint();
                return { ok: true, control: ctrl, remote: cloudMeta.lastRemoteDoc };
            } catch (e) {
                cloudMeta.lastError = e.message || String(e);
                saveCloudMeta();
                if (typeof paint === 'function') paint();
                return { ok: false, error: cloudMeta.lastError };
            }
        });
    }

    function syncDataOnly() {
        return syncCloud({ pushLocal: true, immediate: true, dataOnly: true });
    }

    function scheduleCloudPush(delayMs = 5000) {
        if (!isCloudConfigured()) return;
        cloudDirty = true;
        if (cloudPushTimer) return;
        const effectiveDelay = Math.max(delayMs, (cloudMeta.lastWriteAt || 0) + CLOUD_MIN_WRITE_GAP_MS - Date.now());
        cloudPushTimer = setTimeout(() => {
            cloudPushTimer = null;
            if (cloudDirty) syncCloud({ pushLocal: true });
        }, Math.max(800, effectiveDelay));
    }

    function onLocalStateMutated(kind) {
        broadcastTabSync(kind);
        scheduleCloudPush(kind === 'cfg' ? 1500 : 5000);
    }

    function claimCloudControl() {
        return syncCloud({
            pushLocal: true,
            immediate: true,
            mutator: () => ({
                ownerDeviceId: cloudCfg.deviceId,
                ownerName: cloudCfg.deviceName,
                running: true,
                heartbeatAt: Date.now(),
                seq: Date.now(),
                command: null
            })
        });
    }

    function releaseCloudControl() {
        if (!isCloudConfigured()) return Promise.resolve({ ok: false, skipped: true });
        return syncCloud({
            pushLocal: true,
            immediate: true,
            mutator: ctrl => {
                if (ctrl.ownerDeviceId === cloudCfg.deviceId) {
                    return { ...ctrl, running: false, heartbeatAt: Date.now() };
                }
                return ctrl;
            }
        });
    }

    function sendRemoteDeviceCommand(action, targetDevice, opts = {}) {
        if (!isCloudConfigured() || !targetDevice) return Promise.resolve({ ok: false });
        const seq = Date.now();
        return syncCloud({
            pushLocal: true,
            immediate: true,
            mutator: ctrl => {
                const next = { ...ctrl };
                if (action === 'stop' && !opts.keepRunningUntilAck && next.ownerDeviceId === targetDevice.id) {
                    next.running = false;
                }
                next.command = {
                    action,
                    targetDeviceId: targetDevice.id,
                    targetName: targetDevice.name,
                    requestedBy: cloudCfg.deviceName,
                    seq
                };
                return next;
            }
        });
    }

    let lastCloudPollAt = 0;
    setInterval(() => {
        if (state.on) {
            tryAcquireLease(LOCAL_FARM_LOCK_KEY, TAB_FARM_TTL_MS, true);
        }
        if (!isCloudConfigured()) return;
        const isPoller = tryAcquireLease(CLOUD_POLLER_KEY, TAB_POLLER_TTL_MS, state.on);
        if (!isPoller) return;
        const now = Date.now();
        const interval = state.on ? CLOUD_ACTIVE_POLL_MS : CLOUD_IDLE_POLL_MS;
        if (now - lastCloudPollAt >= interval) {
            lastCloudPollAt = now;
            syncCloud({ pushLocal: cloudDirty });
        }
    }, 2500);

    const releaseAllTabLeases = () => {
        releaseLease(CLOUD_POLLER_KEY);
        releaseLease(LOCAL_FARM_LOCK_KEY);
    };
    window.addEventListener('pagehide', releaseAllTabLeases);

    // =========================================================================
    // UID & Game Auto-Farm Guard & Class Skills
    // =========================================================================
    const validUid = v => {
        const s = String(v == null ? '' : v).trim();
        return /^\d{1,12}$/.test(s) && Number(s) > 0 ? s : '';
    };

    function uidFromDom(doc) {
        for (const sel of ['[data-user-id]', '[data-userid]', '[data-uid]', '[data-player-id]']) {
            const el = doc.querySelector(sel);
            if (el) {
                const v = validUid(el.getAttribute(sel.slice(1, -1)));
                if (v) return v;
            }
        }
        for (const sel of ['input[name="user_id"]', '#user_id', '#userId', '#uid']) {
            const el = doc.querySelector(sel);
            if (el) {
                const v = validUid(el.value);
                if (v) return v;
            }
        }
        for (const sel of ['.game-topbar a[href*="pid="]', 'nav a[href*="pid="]', 'a[href*="player.php"][href*="pid="]']) {
            const el = doc.querySelector(sel);
            if (el) {
                const m = String(el.getAttribute('href') || '').match(/[?&]pid=(\d{1,12})\b/i);
                const v = m ? validUid(m[1]) : '';
                if (v) return v;
            }
        }
        return '';
    }

    function uidFromText(text) {
        const pats = [
            /\buser_?id["']?\s*[:=,]\s*["']?(\d{1,12})/gi,
            /\b(?:player|current|my)_?id["']?\s*[:=]\s*["']?(\d{1,12})/gi,
            /\buid["']?\s*[:=]\s*["']?(\d{1,12})/gi
        ];
        const counts = {};
        const slice = String(text || '').slice(0, 600000);
        pats.forEach(re => {
            re.lastIndex = 0;
            let m;
            while ((m = re.exec(slice))) {
                const v = validUid(m[1]);
                if (v) counts[v] = (counts[v] || 0) + 1;
            }
        });
        return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || '';
    }

    function getUidSync() {
        const cookieUid = validUid(getCookie('demon'));
        if (cookieUid) return cookieUid;
        for (const k of ['USER_ID', 'userId', 'user_id', 'USERID', 'uid', 'UID', 'currentUserId', 'playerId']) {
            const v = validUid(window[k]);
            if (v) return v;
        }
        const domUid = uidFromDom(document);
        if (domUid) return domUid;
        const scriptUid = uidFromText(Array.from(document.scripts).filter(s => !s.src).map(s => s.textContent).join('\n'));
        if (scriptUid) return scriptUid;
        try { return validUid(localStorage.getItem(UID_KEY)); } catch { return ''; }
    }

    async function findUid() {
        let uid = getUidSync();
        if (uid) return uid;
        for (const url of ['/game_dash.php', '/inventory.php', '/stats.php', '/pets.php']) {
            try {
                const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
                if (!res.ok) continue;
                const htmlText = await res.text();
                const doc = new DOMParser().parseFromString(htmlText, 'text/html');
                uid = uidFromDom(doc) || uidFromText(htmlText);
                if (uid) return uid;
            } catch { /* ignore */ }
        }
        return '';
    }

    const gameAF = {
        async on() {
            try {
                const res = await fetch('/auto_farm_status.php?_=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' });
                const d = await res.json();
                return Boolean(d && d.settings && Number(d.settings.IS_ENABLED) === 1);
            } catch {
                return null;
            }
        },
        async set(enabled) {
            for (const action of ['toggle', 'IS_ENABLED']) {
                try {
                    await fetch('/auto_farm_actions.php', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
                        body: new URLSearchParams({ action, enabled: enabled ? '1' : '0' }).toString()
                    });
                } catch { /* ignore */ }
                if ((await this.on()) === Boolean(enabled)) return true;
            }
            return false;
        },
        async pause(sayFn) {
            const on = await this.on();
            if (on === false || on === null) return true;
            try { localStorage.setItem(GAF_KEY, '1'); } catch { /* ignore */ }
            const ok = await this.set(false);
            sayFn(ok
                ? "Paused the game's Auto Farm so manual swings go through; it will restore on Stop."
                : "The game's Auto Farm is ON and could not be paused. Turn it off in-game first.", ok ? '' : 'e');
            return ok;
        },
        async restore(sayFn) {
            let wasOn = false;
            try { wasOn = localStorage.getItem(GAF_KEY) === '1'; } catch { /* ignore */ }
            if (!wasOn) return;
            const ok = await this.set(true);
            if (ok) {
                try { localStorage.removeItem(GAF_KEY); } catch { /* ignore */ }
                sayFn("Restored the game's Auto Farm.", 'g');
            } else {
                sayFn("Could not restore the game's Auto Farm automatically.", 'e');
            }
        }
    };

    function scanClassSkills(doc) {
        const out = {};
        const bar = doc.querySelector('.class-skill-bar');
        const btns = bar
            ? bar.querySelectorAll('button.skill-slot.attack-btn')
            : doc.querySelectorAll('button.skill-slot.attack-btn[data-skill-id]');
        btns.forEach(b => {
            const id = Number(b.dataset.skillId);
            const name = (b.dataset.skillName || b.textContent || '').trim();
            const cost = Number(b.dataset.stamCost);
            if (!name || !Number.isFinite(id) || PLAIN_SKILL_IDS.has(id)) return;
            out[name.toUpperCase().replace(/\s+/g, '_')] = { id, cost: Number.isFinite(cost) ? cost : 0, name };
        });
        return out;
    }

    const loadClassSkills = () => loadJSON(CSK_KEY, {});
    function rememberClassSkills(doc) {
        const found = scanClassSkills(doc || document);
        if (Object.keys(found).length) saveJSON(CSK_KEY, found);
        return found;
    }
    const isBuffSkill = sk => Boolean(sk && /JUDG(E)?MENT[_\s]*SEAL/i.test(String(sk.key || sk.name || '')));
    function chosenClassSkill(key) {
        if (!key) return null;
        const all = loadClassSkills();
        const keys = Object.keys(all);
        if (!keys.length) return null;
        const k = key === '*' ? keys[0] : key;
        return all[k] ? { key: k, ...all[k] } : null;
    }
    const classOnlyOn = () => Boolean(cfg.classOnly && cfg.classSkill) && !isBuffSkill(chosenClassSkill(cfg.classSkill));

    async function fetchClassSkills(extraUrls = []) {
        if (Object.keys(rememberClassSkills(document)).length) return loadClassSkills();
        const urls = Array.from(new Set([...extraUrls, location.pathname + location.search, '/active_wave.php?gate=5&wave=17', '/active_wave.php?gate=5&wave=10'].filter(Boolean)));
        for (const url of urls) {
            try {
                const doc = await getDoc(url);
                if (Object.keys(rememberClassSkills(doc)).length) return loadClassSkills();
                if (url.startsWith('/active_wave')) {
                    const cards = Array.from(doc.querySelectorAll('.monster-card[data-joined="1"][data-dead="0"][data-monster-id], .monster-card[data-joined="1"][data-monster-id]')).slice(0, 3);
                    for (const card of cards) {
                        const bDoc = await getDoc('/battle.php?id=' + encodeURIComponent(card.dataset.monsterId));
                        if (Object.keys(rememberClassSkills(bDoc)).length) return loadClassSkills();
                    }
                }
            } catch { /* ignore */ }
        }
        return loadClassSkills();
    }

    // =========================================================================
    // UI Styles & Draggable Floating Shell (Desktop & Mobile)
    // =========================================================================
    document.getElementById('ds-tm-root')?.remove();
    document.getElementById('ds-tm-style')?.remove();

    const style = document.createElement('style');
    style.id = 'ds-tm-style';
    style.textContent = `
        #ds-tm-root {
            position: fixed;
            inset: 0;
            pointer-events: none;
            z-index: 10060;
            font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        #ds-tm-root * { box-sizing: border-box; }
        #ds-tm-fab {
            position: fixed;
            left: 0;
            top: 0;
            width: 46px;
            height: 46px;
            border-radius: 50%;
            border: 1.5px solid #FFD369;
            background: linear-gradient(145deg, #232538, #141520);
            color: #FFD369;
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.55), 0 0 10px rgba(255, 211, 105, 0.22);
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
            z-index: 10061;
            transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
        }
        #ds-tm-fab.ds-dragging {
            cursor: grabbing;
            transform: scale(1.08);
            transition: none;
        }
        #ds-tm-fab.ds-running {
            border-color: #33b57f;
            box-shadow: 0 0 0 3px rgba(51, 181, 127, 0.28), 0 4px 14px rgba(0, 0, 0, 0.55);
        }
        #ds-tm-fab svg { width: 22px; height: 22px; pointer-events: none; }
        #ds-tm-dot {
            position: absolute;
            top: 2px;
            right: 2px;
            width: 10px;
            height: 10px;
            border-radius: 50%;
            background: #6b7088;
            border: 1.5px solid #141520;
            pointer-events: none;
        }
        #ds-tm-fab[data-s="running"] #ds-tm-dot { background: #33b57f; animation: dsPulse 1.2s infinite; }
        #ds-tm-fab[data-s="waiting"] #ds-tm-dot { background: #FFD369; animation: dsPulse 1.8s infinite; }
        #ds-tm-fab[data-s="error"] #ds-tm-dot { background: #e24a4a; }
        @keyframes dsPulse { 50% { opacity: 0.35; } }

        #ds-tm-panel {
            position: fixed;
            width: min(360px, calc(100vw - 20px));
            max-height: min(560px, calc(100vh - 84px));
            background: #1A1B25;
            color: #f1f1f1;
            border: 1px solid #2b2d44;
            border-radius: 14px;
            box-shadow: 0 14px 36px rgba(0, 0, 0, 0.78);
            pointer-events: auto;
            display: none;
            flex-direction: column;
            overflow: hidden;
            z-index: 10065;
        }
        #ds-tm-panel.ds-open { display: flex; }
        .ds-hd {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 10px 12px;
            background: #12131c;
            border-bottom: 1px solid #232437;
            gap: 8px;
        }
        .ds-title {
            font-size: 14px;
            font-weight: 700;
            color: #FFD369;
            margin: 0;
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .ds-state {
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            padding: 2px 7px;
            border-radius: 999px;
            background: #2b2d44;
            color: #cbd0f5;
        }
        .ds-state[data-s="running"] { background: #1a3d2f; color: #7fe3a7; }
        .ds-state[data-s="waiting"] { background: #3b3016; color: #FFD369; }
        .ds-state[data-s="remote_active"] { background: #3b3016; color: #FFD369; }
        .ds-state[data-s="error"] { background: #421d23; color: #ff9a9a; }
        .ds-close {
            background: transparent;
            border: none;
            color: #9da1bd;
            font-size: 20px;
            line-height: 1;
            cursor: pointer;
            padding: 2px 6px;
            border-radius: 6px;
        }
        .ds-close:hover { background: #2b2d44; color: #fff; }
        .ds-tabs {
            display: flex;
            gap: 5px;
            padding: 8px 10px;
            background: #141520;
            border-bottom: 1px solid #232437;
        }
        .ds-tab {
            flex: 1;
            border: 1px solid #2b2d44;
            background: #1c1e2d;
            color: #b5b9d6;
            border-radius: 8px;
            padding: 7px 4px;
            font-size: 11.5px;
            font-weight: 700;
            cursor: pointer;
            white-space: nowrap;
        }
        .ds-tab.on {
            background: linear-gradient(135deg, #5562ff, #3b48ee);
            border-color: transparent;
            color: #fff;
        }
        .ds-trk-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 6px;
        }
        .ds-trk-grid div {
            background: #141520;
            border: 1px solid #232437;
            border-radius: 8px;
            padding: 7px 5px;
            text-align: center;
        }
        .ds-trk-grid b { display: block; font-size: 14px; color: #FFD369; }
        .ds-trk-grid span { font-size: 10px; color: #8f93b0; text-transform: uppercase; }
        .ds-trk-card {
            background: #141520;
            border: 1px solid #232437;
            border-radius: 9px;
            padding: 8px 10px;
        }
        .ds-trk-card h4 {
            margin: 0 0 6px;
            font-size: 12px;
            color: #FFD369;
            font-weight: 700;
        }
        .ds-trk-list {
            display: flex;
            flex-direction: column;
            gap: 4px;
            max-height: 150px;
            overflow-y: auto;
            font-size: 12px;
        }
        .ds-trk-row {
            display: flex;
            justify-content: space-between;
            gap: 8px;
            padding: 3px 0;
            border-top: 1px solid #1e2030;
        }
        .ds-trk-row:first-child { border-top: 0; }
        .ds-trk-row b { color: #7fe3a7; white-space: nowrap; }
        .ds-tbl {
            width: 100%;
            border-collapse: collapse;
            font-size: 11.5px;
        }
        .ds-tbl th {
            text-align: right;
            font-size: 10px;
            font-weight: 700;
            color: #8f93b0;
            text-transform: uppercase;
            padding: 3px 5px 5px;
            border-bottom: 1px solid #232539;
        }
        .ds-tbl th:first-child { text-align: left; }
        .ds-tbl td {
            padding: 5px;
            border-top: 1px solid #1e2030;
            text-align: right;
            color: #d6d9ec;
            font-variant-numeric: tabular-nums;
        }
        .ds-tbl td:first-child {
            text-align: left;
            color: #e6e7f2;
            max-width: 150px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .ds-btn.accent {
            background: linear-gradient(135deg, #5562ff, #3b48ee);
            border-color: transparent;
            color: #fff;
        }
        .ds-btn:disabled { opacity: 0.45; cursor: not-allowed; }
        .ds-body {
            padding: 12px;
            overflow-y: auto;
            overscroll-behavior: contain;
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .ds-pane[hidden] { display: none; }
        .ds-goal {
            display: flex;
            justify-content: space-between;
            align-items: baseline;
            gap: 8px;
            font-size: 13px;
        }
        .ds-goal b { color: #fff; font-size: 14px; overflow-wrap: anywhere; }
        .ds-goal span { color: #9da1bd; font-size: 11.5px; white-space: nowrap; }
        .ds-res-bar {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 6px;
        }
        .ds-res-bar div {
            background: #141520;
            border: 1px solid #232437;
            border-radius: 8px;
            padding: 5px 6px;
            text-align: center;
            min-width: 0;
        }
        .ds-res-bar span {
            display: block;
            font-size: 10px;
            color: #8f93b0;
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }
        .ds-res-bar b {
            display: block;
            font-size: 11.5px;
            color: #e6e7f2;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            margin-top: 1px;
        }
        .ds-bars {
            border-radius: 8px;
            background: #10121b;
            border: 1px solid #232437;
            overflow: hidden;
        }
        .ds-prog {
            height: 11px;
            background: #10121b;
            overflow: hidden;
        }
        .ds-prog i {
            display: block;
            height: 100%;
            width: 0;
            background: linear-gradient(90deg, #5562ff, #FFD369);
            transition: width 0.3s ease;
        }
        .ds-exp-line {
            height: 3px;
            background: #0a0c13;
            border-top: 1px solid #1c1f30;
            overflow: hidden;
        }
        .ds-exp-line i {
            display: block;
            height: 100%;
            width: 0;
            background: linear-gradient(90deg, #27ae60, #3ddc84);
            transition: width 0.3s ease;
        }
        .ds-act {
            background: #141520;
            border: 1px solid #232437;
            border-radius: 9px;
            padding: 8px 10px;
            font-size: 12.5px;
            line-height: 1.4;
        }
        .ds-act small { display: block; color: #9da1bd; font-size: 11px; margin-top: 2px; }
        .ds-go {
            width: 100%;
            min-height: 44px;
            border: 0;
            border-radius: 10px;
            font-size: 14px;
            font-weight: 800;
            cursor: pointer;
            background: #33b57f;
            color: #061810;
        }
        .ds-go.stop { background: #c2475c; color: #fff; }
        .ds-go:disabled { opacity: 0.55; cursor: not-allowed; }
        .ds-stats {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 6px;
        }
        .ds-stats div {
            background: #141520;
            border: 1px solid #232437;
            border-radius: 8px;
            padding: 6px 4px;
            text-align: center;
        }
        .ds-stats b { display: block; font-size: 14px; color: #FFD369; }
        .ds-stats span { font-size: 10px; color: #8f93b0; text-transform: uppercase; }
        .ds-log {
            max-height: 165px;
            overflow-y: auto;
            background: #0f1017;
            border: 1px solid #232437;
            border-radius: 9px;
            padding: 8px;
            font: 11px/1.45 ui-monospace, Consolas, monospace;
            color: #d6d9ec;
            white-space: pre-wrap;
        }
        .ds-log .g { color: #7fe3a7; }
        .ds-log .e { color: #ff9a80; }
        .ds-wv {
            background: #141520;
            border: 1px solid #232437;
            border-radius: 10px;
            overflow: hidden;
        }
        .ds-wv summary {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 9px 10px;
            cursor: pointer;
            list-style: none;
            font-size: 13px;
            font-weight: 700;
        }
        .ds-wv summary::-webkit-details-marker { display: none; }
        .ds-wv summary input[type="checkbox"] { width: 17px; height: 17px; accent-color: #5562ff; margin: 0; }
        .ds-wv summary small { margin-left: auto; font-size: 11px; color: #8f93b0; font-weight: 600; }
        .ds-wv-rank {
            font-size: 10.5px;
            font-weight: 800;
            color: #FFD369;
            background: #232538;
            border: 1px solid #353852;
            border-radius: 6px;
            padding: 1px 5px;
            min-width: 24px;
            text-align: center;
        }
        .ds-wv-drag {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 26px;
            height: 22px;
            margin-left: 4px;
            background: #232538;
            color: #9ea3c2;
            border: 1px solid #353852;
            border-radius: 5px;
            font-size: 13px;
            line-height: 1;
            letter-spacing: -1px;
            cursor: grab;
            user-select: none;
            -webkit-user-select: none;
            touch-action: none;
        }
        .ds-wv-drag:hover { color: #FFD369; border-color: #FFD369; background: #2c2f48; }
        .ds-wv.ds-wv-dragging { border-color: #FFD369; background: #1d2034; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35); }
        .ds-wv.ds-wv-dragging .ds-wv-drag { cursor: grabbing; color: #11131e; background: #FFD369; border-color: #FFD369; }
        .ds-wv-body { padding: 0 10px 10px; border-top: 1px solid #232437; }
        .ds-fill {
            display: flex;
            gap: 6px;
            padding: 8px 0 6px;
        }
        .ds-mob {
            display: grid;
            grid-template-columns: 1fr 76px 46px;
            gap: 6px;
            align-items: center;
            padding: 6px 0;
            border-top: 1px solid #1e2030;
            font-size: 12.5px;
        }
        .ds-mob em { font-style: normal; font-size: 11px; color: #FFD369; text-align: right; }
        .ds-in, .ds-sel {
            width: 100%;
            background: #10121b;
            border: 1px solid #2b2d44;
            color: #f1f1f1;
            border-radius: 8px;
            padding: 7px 9px;
            font-size: 13px;
            min-width: 0;
        }
        .ds-lbl {
            display: flex;
            flex-direction: column;
            gap: 4px;
            font-size: 12px;
            color: #9da1bd;
        }
        .ds-sw {
            display: flex;
            align-items: flex-start;
            gap: 8px;
            font-size: 12.5px;
            color: #e6e7f2;
            background: #141520;
            border: 1px solid #232437;
            border-radius: 8px;
            padding: 8px 10px;
            cursor: pointer;
        }
        .ds-sw input { width: 17px; height: 17px; margin-top: 1px; accent-color: #5562ff; flex-shrink: 0; }
        .ds-note {
            font-size: 11.5px;
            color: #9da1bd;
            line-height: 1.4;
        }
        .ds-btn {
            background: #2b2d44;
            color: #f1f1f1;
            border: 1px solid #393b58;
            border-radius: 8px;
            padding: 7px 10px;
            font-size: 12px;
            font-weight: 700;
            cursor: pointer;
            white-space: nowrap;
        }
        .ds-btn:hover { background: #363956; }
        .ds-btn.ds-warn { background: #4a1e28; border-color: #7a3140; color: #ffd4dc; }
        .ds-btn.ds-warn:hover { background: #5e2733; }
        .ds-rem {
            background: #141520;
            border: 1px solid #25273a;
            border-radius: 10px;
            padding: 8px 10px;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .ds-rem-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
        }
        .ds-rem-badge {
            font-size: 11px;
            color: #b7bad4;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .ds-rem-acts {
            display: flex;
            gap: 6px;
            align-items: center;
        }
        .ds-ft {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 8px 12px;
            background: #12131c;
            border-top: 1px solid #232437;
            font-size: 11px;
            color: #8f93b0;
        }
        @media (max-width: 480px) {
            #ds-tm-fab { width: 44px; height: 44px; }
        }
    `;
    document.head.appendChild(style);

    function renderWaveHtml(w, idx, totalCount) {
        const visibleMonsters = [...w.monsters, ...(cfg.includeBosses ? (w.bosses || []) : [])];
        const bossSet = new Set(w.bosses || []);
        const wBadge = w.eventId > 0
            ? (w.wave > 0 ? `E${w.eventId}·W${w.wave}` : `EVENT ${w.eventId}`)
            : (w.gate && w.gate !== 5 ? `G${w.gate}·W${w.wave}` : `W${w.wave}`);
        const evTag = w.eventId > 0
            ? '<em style="font-style:normal;font-size:9px;background:#1a3a2d;color:#4be39a;border-radius:4px;padding:1px 4px;margin-left:5px;">LIVE EVENT</em>'
            : '';
        return `
        <details class="ds-wv" data-wbox="${esc(w.key)}">
            <summary>
                <input type="checkbox" data-w="${esc(w.key)}" ${cfg.waves[w.key] !== false ? 'checked' : ''}>
                <span class="ds-wv-rank" data-rank="${esc(w.key)}">#${idx + 1}</span>
                <span>${esc(w.name)}${evTag}${w.subtitle ? ` <span style="color:#8f93b0;font-weight:500;">· ${esc(w.subtitle)}</span>` : ''}</span>
                <small>${esc(wBadge)}</small>
                <span class="ds-wv-drag" data-drag-wave="${esc(w.key)}" role="button" tabindex="0" title="Drag to reorder priority" aria-label="Drag ${esc(w.name)} priority">&#8942;&#8942;</span>
            </summary>
            <div class="ds-wv-body">
                <div class="ds-fill">
                    <input type="text" class="ds-in" data-fill-in="${esc(w.key)}" placeholder="Set all (e.g. 50m, 500m)">
                    <button type="button" class="ds-btn" data-fill-btn="${esc(w.key)}">Apply</button>
                </div>
                ${visibleMonsters.length ? visibleMonsters.map(m => `
                    <div class="ds-mob">
                        <span>${esc(pretty(m))}${bossSet.has(m) ? '<em style="font-style:normal;font-size:9px;background:#3b3016;color:#FFD369;border-radius:4px;padding:1px 4px;margin-left:5px;">BOSS</em>' : ''}</span>
                        <input type="text" class="ds-in" inputmode="text" autocapitalize="off" autocomplete="off" placeholder="skip" data-m="${esc(m)}">
                        <em data-e="${esc(m)}"></em>
                    </div>
                `).join('') : '<div class="ds-note">No monsters seen on this wave yet. Press Scan to refresh.</div>'}
            </div>
        </details>`;
    }

    const root = document.createElement('div');
    root.id = 'ds-tm-root';

    const fab = document.createElement('button');
    fab.id = 'ds-tm-fab';
    fab.type = 'button';
    fab.title = 'Auto Monster Farm (Drag to move)';
    fab.setAttribute('aria-label', 'Auto Monster Farm');
    fab.dataset.s = 'idle';
    fab.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M14.5 17.5L3 6V3h3l11.5 11.5"></path>
            <path d="M13 19l6-6"></path>
            <path d="M16 16l4 4"></path>
            <path d="M19 21l2-2"></path>
            <path d="M9.5 17.5L21 6V3h-3L6.5 14.5"></path>
            <path d="M11 19l-6-6"></path>
            <path d="M8 16l-4 4"></path>
            <path d="M5 21l-2-2"></path>
        </svg>
        <span id="ds-tm-dot"></span>
    `;

    const panel = document.createElement('div');
    panel.id = 'ds-tm-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Auto Monster Farm');
    panel.innerHTML = `
        <div class="ds-hd">
            <h3 class="ds-title">Auto Monster Farm <span class="ds-state" data-r="state">Idle</span></h3>
            <button type="button" class="ds-close" aria-label="Close menu">&times;</button>
        </div>
        <div class="ds-tabs">
            <button type="button" class="ds-tab on" data-tab="fight">⚔️ Fight</button>
            <button type="button" class="ds-tab" data-tab="targets">🎯 Targets</button>
            <button type="button" class="ds-tab" data-tab="tracker">📊 Tracker</button>
            <button type="button" class="ds-tab" data-tab="options">⚙️ Options</button>
        </div>
        <div class="ds-body">
            <div class="ds-pane" data-pane="fight">
                <div style="display:flex;flex-direction:column;gap:10px;">
                    <div class="ds-goal"><b data-r="mon">No target yet</b><span data-r="cnt">—</span></div>
                    <div class="ds-res-bar">
                        <div><span>⚡ Stamina</span><b data-r="rStam">—</b></div>
                        <div><span>❤️ Heal</span><b data-r="rHp">—</b></div>
                        <div><span>🔷 Mana</span><b data-r="rMana">—</b></div>
                    </div>
                    <div class="ds-bars">
                        <div class="ds-prog"><i data-r="bar"></i></div>
                        <div class="ds-exp-line" data-r="expWrap"><i data-r="expBar"></i></div>
                    </div>
                    <div class="ds-act"><span data-r="act"></span><small data-r="sub"></small></div>
                    <button type="button" class="ds-go" data-r="go">▶ Start Auto Farm</button>
                    <div class="ds-rem" data-r="remBox" hidden>
                        <div class="ds-rem-row">
                            <span class="ds-rem-badge" data-r="remInfo">Sync: Checking…</span>
                            <select class="ds-sel" data-r="remDevSel" style="width:auto;max-width:120px;padding:3px 6px;font-size:11px;" hidden></select>
                        </div>
                        <div class="ds-rem-acts" style="flex-wrap:wrap;">
                            <button type="button" class="ds-btn accent" style="flex:1;" data-r="remTakeover" hidden>⚡ Stop Other, Sync &amp; Start Here</button>
                            <button type="button" class="ds-btn" style="flex:1;" data-r="remBtn" hidden>▶ Start on Other</button>
                        </div>
                    </div>
                    <div class="ds-stats">
                        <div><b data-r="sC">0</b><span>Done</span></div>
                        <div><b data-r="sH">0</b><span>Hits</span></div>
                        <div><b data-r="sP">0</b><span>Potions</span></div>
                        <div><b data-r="sD">0</b><span>Damage</span></div>
                    </div>
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                        <span class="ds-note" data-r="fightHistNote">Past 7d: no archived runs</span>
                        <button type="button" class="ds-btn" id="ds-fight-reset" style="padding:4px 9px;font-size:11px;">↺ Reset</button>
                    </div>
                    <div class="ds-log" data-r="log">Ready.</div>
                </div>
            </div>
            <div class="ds-pane" data-pane="targets" hidden>
                <div style="display:flex;flex-direction:column;gap:8px;">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                        <span class="ds-note" data-r="scanNote">Waves ready</span>
                        <button type="button" class="ds-btn" id="ds-scan-waves" style="padding:5px 9px;font-size:11px;">↻ Scan Waves &amp; Mobs</button>
                    </div>
                    <label class="ds-sw" style="padding:6px 9px;">
                        <input type="checkbox" data-o="includeBosses">
                        <span>Include wave bosses / heralds in Targets</span>
                    </label>
                    <div class="ds-note">Set target damage per monster (e.g. <b>50m</b>, <b>200m</b>, <b>2b</b>). Drag <b>&#8942;&#8942;</b> to set wave priority (#1 runs first).</div>
                    <div id="ds-wave-list" style="display:flex;flex-direction:column;gap:8px;"></div>
                </div>
            </div>
            <div class="ds-pane" data-pane="tracker" hidden>
                <div style="display:flex;flex-direction:column;gap:9px;">
                    <div class="ds-trk-grid" style="grid-template-columns:repeat(4,1fr);">
                        <div><b data-r="tK">0</b><span>Kills</span></div>
                        <div><b data-r="tC">0</b><span>Limit Done</span></div>
                        <div><b data-r="tL">0</b><span>Looted</span></div>
                        <div><b data-r="tLvl">0</b><span>Level Ups</span></div>
                        <div><b data-r="tH">0</b><span>Hits</span></div>
                        <div><b data-r="tP">0</b><span>Stam Pots</span></div>
                        <div style="grid-column:span 2;"><b data-r="tD">0</b><span>Damage</span></div>
                    </div>
                    <div class="ds-trk-card">
                        <h4>Stamina Potions Used</h4>
                        <div class="ds-trk-list" data-r="trkPots"></div>
                    </div>
                    <div class="ds-trk-card">
                        <h4>Monster Activity</h4>
                        <div class="ds-trk-list" data-r="trkMobs"></div>
                    </div>
                    <div class="ds-trk-card">
                        <h4>Past 7 Days Resets</h4>
                        <div class="ds-trk-list" data-r="trkHist"></div>
                    </div>
                    <div style="display:flex;justify-content:flex-end;">
                        <button type="button" class="ds-btn" id="ds-trk-reset">Reset Tracker</button>
                    </div>
                </div>
            </div>
            <div class="ds-pane" data-pane="options" hidden>
                <div style="display:flex;flex-direction:column;gap:9px;">
                    <label class="ds-lbl">Attack to use (max slash)
                        <select class="ds-sel" data-o="bigSlash">
                            <option value="1000">World Breaker Slash (1000 stam)</option>
                            <option value="200">Legendary Slash (200 stam)</option>
                            <option value="100">Ultimate Slash (100 stam)</option>
                            <option value="50">Heroic Slash (50 stam)</option>
                            <option value="10">Power Slash (10 stam)</option>
                            <option value="1">Slash (1 stam)</option>
                        </select>
                    </label>
                    <label class="ds-sw">
                        <input type="checkbox" data-o="smart">
                        <span><b>Smart system:</b> test 1-stam Slash to measure dmg/stam, then size hits to avoid overshooting your limit (OFF = always use selected attack)</span>
                    </label>
                    <label class="ds-lbl">Class skill (cast before 1000-stam slash, or standalone below)
                        <select class="ds-sel" data-o="classSkill"></select>
                    </label>
                    <label class="ds-sw">
                        <input type="checkbox" data-o="classOnly">
                        <span>Class skill only (attack with class skill instead of slashes)</span>
                    </label>
                    <button type="button" class="ds-btn" data-r="clsRead">↻ Read my class skills</button>
                    <label class="ds-sw">
                        <input type="checkbox" data-o="classMana">
                        <span>Drink mana potions when class skill runs out of mana</span>
                    </label>
                    <div style="display:grid;grid-template-columns:1fr 90px;gap:8px;">
                        <label class="ds-lbl">Mana potion
                            <select class="ds-sel" data-o="manaPotion">
                                <option value="small">Mana Potion S</option>
                                <option value="large">Mana Potion L</option>
                            </select>
                        </label>
                        <label class="ds-lbl">Budget
                            <input type="number" class="ds-in" min="0" data-o="maxMana">
                        </label>
                    </div>
                    <div style="display:grid;grid-template-columns:1fr 90px;gap:8px;">
                        <label class="ds-lbl">Stamina potion
                            <select class="ds-sel" data-o="potion">
                                <option value="large">Large Stamina Potion</option>
                                <option value="small">Small Stamina Potion</option>
                                <option value="full">Full Stamina Potion</option>
                                <option value="adv">Adventurer's Stamina</option>
                                <option value="any">Any (smallest first)</option>
                            </select>
                        </label>
                        <label class="ds-lbl">Budget
                            <input type="number" class="ds-in" min="0" data-o="maxPotions">
                        </label>
                    </div>
                    <label class="ds-lbl">Pace between hits
                        <select class="ds-sel" data-o="speed">
                            <option value="careful">Careful (1.5s)</option>
                            <option value="normal">Normal (1.0s)</option>
                            <option value="fast">Fast (0.6s)</option>
                        </select>
                    </label>
                    <label class="ds-lbl">When all targets reach their limit
                        <select class="ds-sel" data-o="whenDone">
                            <option value="watch">Keep watching (recheck every 60s)</option>
                            <option value="stop">Stop</option>
                        </select>
                    </label>
                    <label class="ds-sw"><input type="checkbox" data-o="loot"><span>Loot downed monsters after each pass</span></label>
                    <label class="ds-lbl">Loot waves scope
                        <select class="ds-sel" data-o="lootScope">
                            <option value="target">Target selected waves only</option>
                            <option value="all">All discovered waves</option>
                        </select>
                    </label>
                    <div style="background:#141520;border:1px solid #232437;border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:7px;">
                        <label class="ds-sw" style="background:transparent;border:0;padding:0;">
                            <input type="checkbox" data-o="lootFirst">
                            <span>Out of stamina: loot downed monsters instead of potion when EXP left &le; threshold</span>
                        </label>
                        <label class="ds-lbl">EXP left threshold (% of current level's total EXP): <b style="color:#FFD369;" data-r="expPctText">30%</b>
                            <input type="range" min="0" max="100" step="1" data-o="lootExpLeftPct" style="width:100%;accent-color:#5562ff;">
                        </label>
                        <div class="ds-note">Reads your live EXP / total EXP required for rank-up (scales automatically as your level changes). Set to 100% to always loot first.</div>
                    </div>
                    <label class="ds-sw"><input type="checkbox" data-o="keepLoot"><span>Keep downed monsters unlooted at pass end</span></label>
                    <div style="display:flex;gap:6px;align-items:flex-end;">
                        <label class="ds-lbl" style="flex:1;">Player ID (auto-detected if blank)
                            <input type="text" class="ds-in" id="ds-uid-input" inputmode="numeric" placeholder="Auto">
                        </label>
                        <button type="button" class="ds-btn" id="ds-uid-save">Save ID</button>
                    </div>
                    <div style="background:#141520;border:1px solid #232437;border-radius:8px;padding:9px 10px;display:flex;flex-direction:column;gap:7px;">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                            <b style="font-size:12.5px;color:#FFD369;">☁️ Cross-Device Sync (Firebase RTDB)</b>
                            <span class="ds-note" data-r="cloudBadge" style="font-size:11px;">Off</span>
                        </div>
                        <label class="ds-lbl">This device name
                            <input type="text" class="ds-in" id="ds-cloud-name" maxlength="24" placeholder="Laptop or Mobile">
                        </label>
                        <label class="ds-lbl">Firebase Database URL
                            <input type="url" class="ds-in" id="ds-cloud-url" autocomplete="off" placeholder="https://your-app-default-rtdb.firebaseio.com">
                        </label>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                            <label class="ds-lbl">Room Key (optional)
                                <input type="text" class="ds-in" id="ds-cloud-room" autocomplete="off" placeholder="main">
                            </label>
                            <label class="ds-lbl">Auth Secret (optional)
                                <input type="password" class="ds-in" id="ds-cloud-secret" autocomplete="off" placeholder="None">
                            </label>
                        </div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                            <button type="button" class="ds-btn accent" style="flex:1;" id="ds-cloud-save">Save &amp; Connect</button>
                            <button type="button" class="ds-btn" id="ds-cloud-sync-only" title="Sync data &amp; stats without changing active device">↻ Sync Data Only</button>
                            <button type="button" class="ds-btn" id="ds-cloud-clear">Disconnect</button>
                        </div>
                        <div class="ds-note" data-r="cloudInfo">Paste the same Firebase Realtime DB URL on Laptop and Mobile (no GitHub rate limits).</div>
                    </div>
                </div>
            </div>
        </div>
        <div class="ds-ft">
            <button type="button" class="ds-btn" id="ds-tm-reset-pos">Reset Icon</button>
            <span>Drag icon anywhere · desktop &amp; mobile</span>
        </div>
    `;

    root.appendChild(fab);
    root.appendChild(panel);
    document.body.appendChild(root);

    const R = key => panel.querySelector(`[data-r="${key}"]`);

    // =========================================================================
    // UI Binding & Painting
    // =========================================================================
    function fillClassSelect() {
        const sel = panel.querySelector('select[data-o="classSkill"]');
        if (!sel) return;
        const all = loadClassSkills();
        const opts = [['', 'Off (no class skill)'], ['*', 'First class skill found']];
        Object.keys(all).forEach(k => opts.push([k, `${all[k].name || pretty(k)} (cost ${all[k].cost})`]));
        if (cfg.classSkill && cfg.classSkill !== '*' && !all[cfg.classSkill]) {
            opts.push([cfg.classSkill, `${pretty(cfg.classSkill)} (not seen yet)`]);
        }
        sel.innerHTML = opts.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('');
        sel.value = cfg.classSkill || '';
    }

    function updateLimitHint(monsterName) {
        const val = parseAmt(cfg.limits[monsterName]);
        const hintEl = Array.from(panel.querySelectorAll('[data-e]')).find(x => x.dataset.e === monsterName);
        if (!hintEl) return;
        const raw = String(cfg.limits[monsterName] || '').trim();
        hintEl.textContent = val ? short(val) : (raw ? '?' : '');
    }

    rememberClassSkills(document);
    fillClassSelect();

    const waveListEl = panel.querySelector('#ds-wave-list');
    const scanBtn = panel.querySelector('#ds-scan-waves');

    function updateScanNote(customMsg = '') {
        const noteEl = R('scanNote');
        if (!noteEl) return;
        if (customMsg) { noteEl.textContent = customMsg; return; }
        const mobTotal = WAVES.reduce((acc, w) => acc + w.monsters.length + (cfg.includeBosses ? (w.bosses || []).length : 0), 0);
        noteEl.textContent = `${WAVES.length} wave${WAVES.length === 1 ? '' : 's'} · ${mobTotal} target${mobTotal === 1 ? '' : 's'}`;
    }

    function applyWaveOrderUI() {
        if (!waveListEl) return;
        cfg.waveOrder = normalizeWaveOrder(cfg.waveOrder);
        cfg.waveOrder.forEach((key, idx) => {
            const box = waveListEl.querySelector(`[data-wbox="${key}"]`);
            if (!box) return;
            waveListEl.appendChild(box);
            const rankEl = box.querySelector(`[data-rank="${key}"]`);
            if (rankEl) rankEl.textContent = `#${idx + 1}`;
        });
    }

    function renderWaveList() {
        if (!waveListEl) return;
        rebuildWaveIndex();
        const openKeys = new Set(Array.from(waveListEl.querySelectorAll('details.ds-wv[open]')).map(d => d.dataset.wbox));
        const ordered = cfg.waveOrder.map(k => waveMap[k]).filter(Boolean);
        waveListEl.innerHTML = ordered.map((w, idx) => renderWaveHtml(w, idx, ordered.length)).join('');
        waveListEl.querySelectorAll('details.ds-wv').forEach(d => {
            if (openKeys.has(d.dataset.wbox)) d.open = true;
        });
        waveListEl.querySelectorAll('[data-m]').forEach(el => {
            const name = el.dataset.m;
            el.value = cfg.limits[name] || '';
            updateLimitHint(name);
        });
        updateScanNote();
    }

    function moveWaveOrder(key, delta) {
        const idx = cfg.waveOrder.indexOf(key);
        const nextIdx = idx + delta;
        if (idx < 0 || nextIdx < 0 || nextIdx >= cfg.waveOrder.length) return;
        const copy = cfg.waveOrder.slice();
        [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
        cfg.waveOrder = copy;
        saveCfg();
        applyWaveOrderUI();
    }

    function updateWaveRanksOnly() {
        if (!waveListEl) return;
        Array.from(waveListEl.querySelectorAll('[data-wbox]')).forEach((box, idx) => {
            const rankEl = box.querySelector(`[data-rank="${box.dataset.wbox}"]`);
            if (rankEl) rankEl.textContent = `#${idx + 1}`;
        });
    }

    let waveDrag = null;
    function finishWaveDrag() {
        if (!waveDrag) return;
        const { box, beforeOrder } = waveDrag;
        waveDrag = null;
        box.classList.remove('ds-wv-dragging');
        document.body.style.userSelect = '';
        const afterOrder = Array.from(waveListEl.querySelectorAll('[data-wbox]')).map(b => b.dataset.wbox);
        const changed = afterOrder.length === beforeOrder.length && afterOrder.some((k, i) => k !== beforeOrder[i]);
        cfg.waveOrder = normalizeWaveOrder(afterOrder);
        applyWaveOrderUI();
        if (changed) saveCfg();
    }

    if (waveListEl) {
        waveListEl.addEventListener('pointerdown', e => {
            const handle = e.target.closest('[data-drag-wave]');
            if (!handle || (e.pointerType === 'mouse' && e.button !== 0)) return;
            const box = handle.closest('[data-wbox]');
            if (!box) return;
            e.preventDefault();
            e.stopPropagation();
            const beforeOrder = Array.from(waveListEl.querySelectorAll('[data-wbox]')).map(b => b.dataset.wbox);
            waveDrag = { pointerId: e.pointerId, box, beforeOrder };
            box.classList.add('ds-wv-dragging');
            document.body.style.userSelect = 'none';
            try { handle.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
        });

        window.addEventListener('pointermove', e => {
            if (!waveDrag || e.pointerId !== waveDrag.pointerId) return;
            const dragBox = waveDrag.box;
            const scrollContainer = panel.querySelector('.ds-body');
            if (scrollContainer) {
                const sRect = scrollContainer.getBoundingClientRect();
                if (e.clientY < sRect.top + 28) scrollContainer.scrollTop -= 12;
                else if (e.clientY > sRect.bottom - 28) scrollContainer.scrollTop += 12;
            }
            const siblings = Array.from(waveListEl.querySelectorAll('[data-wbox]')).filter(b => b !== dragBox);
            let insertBeforeEl = null;
            for (const sib of siblings) {
                const r = sib.getBoundingClientRect();
                if (e.clientY < r.top + r.height / 2) {
                    insertBeforeEl = sib;
                    break;
                }
            }
            if (insertBeforeEl) {
                if (dragBox.nextElementSibling !== insertBeforeEl) {
                    waveListEl.insertBefore(dragBox, insertBeforeEl);
                    updateWaveRanksOnly();
                }
            } else if (waveListEl.lastElementChild !== dragBox) {
                waveListEl.appendChild(dragBox);
                updateWaveRanksOnly();
            }
        });

        window.addEventListener('pointerup', e => {
            if (waveDrag && e.pointerId === waveDrag.pointerId) finishWaveDrag();
        });
        window.addEventListener('pointercancel', e => {
            if (waveDrag && e.pointerId === waveDrag.pointerId) finishWaveDrag();
        });

        waveListEl.addEventListener('keydown', e => {
            const handle = e.target.closest('[data-drag-wave]');
            if (!handle) return;
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                moveWaveOrder(handle.dataset.dragWave, e.key === 'ArrowUp' ? -1 : 1);
                const refocused = waveListEl.querySelector(`[data-drag-wave="${handle.dataset.dragWave}"]`);
                if (refocused) refocused.focus();
            }
        });

        waveListEl.addEventListener('click', e => {
            if (e.target.closest('[data-drag-wave]')) {
                e.preventDefault();
                e.stopPropagation();
                return;
            }
            const wCb = e.target.closest('[data-w]');
            if (wCb) {
                e.stopPropagation();
                return;
            }
            const fillBtn = e.target.closest('[data-fill-btn]');
            if (fillBtn) {
                const wKey = fillBtn.dataset.fillBtn;
                const wave = waveMap[wKey];
                const inp = waveListEl.querySelector(`[data-fill-in="${wKey}"]`);
                if (!wave || !inp) return;
                const raw = inp.value.trim();
                const targetsToFill = [...wave.monsters, ...(cfg.includeBosses ? (wave.bosses || []) : [])];
                targetsToFill.forEach(m => {
                    cfg.limits[m] = raw;
                    waveListEl.querySelectorAll('[data-m]').forEach(x => { if (x.dataset.m === m) x.value = raw; });
                    updateLimitHint(m);
                });
                saveCfg();
            }
        });
        waveListEl.addEventListener('change', e => {
            const wCb = e.target.closest('[data-w]');
            if (wCb) {
                cfg.waves[wCb.dataset.w] = wCb.checked;
                saveCfg();
            }
        });
        waveListEl.addEventListener('input', e => {
            const mIn = e.target.closest('[data-m]');
            if (mIn) {
                const name = mIn.dataset.m;
                cfg.limits[name] = mIn.value.trim();
                waveListEl.querySelectorAll('[data-m]').forEach(x => { if (x !== mIn && x.dataset.m === name) x.value = cfg.limits[name]; });
                updateLimitHint(name);
                saveCfg();
            }
        });
    }

    renderWaveList();

    if (scanBtn) {
        scanBtn.addEventListener('click', async () => {
            scanBtn.disabled = true;
            scanBtn.textContent = '↻ Scanning…';
            updateScanNote('Checking game gates & waves…');
            try {
                const res = await discoverGameWaves({ silent: false });
                if (res && res.ok) {
                    say(`Wave scan complete: ${WAVES.length} waves, ${res.totalMonsters} monsters.`, 'g');
                }
            } finally {
                scanBtn.disabled = false;
                scanBtn.textContent = '↻ Scan Waves & Mobs';
                updateScanNote();
            }
        });
    }

    const expPctSlider = panel.querySelector('[data-o="lootExpLeftPct"]');
    const syncExpThresholdUI = () => {
        R('expPctText').textContent = `${cfg.lootExpLeftPct}%`;
        if (expPctSlider) expPctSlider.disabled = !cfg.lootFirst;
    };

    function syncConfigInputsUI() {
        renderWaveList();
        panel.querySelectorAll('[data-o]').forEach(el => {
            const k = el.dataset.o;
            if (el.type === 'checkbox') el.checked = Boolean(cfg[k]);
            else el.value = String(cfg[k]);
        });
        syncExpThresholdUI();
    }

    panel.querySelectorAll('[data-o]').forEach(el => {
        const k = el.dataset.o;
        if (el.type === 'checkbox') el.checked = Boolean(cfg[k]);
        else el.value = String(cfg[k]);
        const onVal = () => {
            if (el.type === 'checkbox') cfg[k] = el.checked;
            else if (el.tagName === 'SELECT') cfg[k] = k === 'bigSlash' ? Number(el.value) : el.value;
            else if (k === 'lootExpLeftPct') cfg[k] = Math.min(100, Math.max(0, Math.round(Number(el.value) || 0)));
            else cfg[k] = Math.max(0, parseFloat(el.value) || 0);
            syncExpThresholdUI();
            if (k === 'includeBosses') renderWaveList();
            saveCfg();
        };
        el.addEventListener('change', onVal);
        if (el.type === 'range') el.addEventListener('input', onVal);
    });
    syncExpThresholdUI();

    const uidInput = panel.querySelector('#ds-uid-input');
    try { uidInput.value = localStorage.getItem(UID_KEY) || ''; } catch { /* ignore */ }
    panel.querySelector('#ds-uid-save').addEventListener('click', () => {
        const v = validUid(uidInput.value);
        try {
            if (v) localStorage.setItem(UID_KEY, v);
            else localStorage.removeItem(UID_KEY);
        } catch { /* ignore */ }
        uidInput.value = v;
        say(v ? `Saved manual Player ID #${v}.` : 'Cleared manual Player ID (using auto-detect).', v ? 'g' : '');
    });

    const cloudNameIn = panel.querySelector('#ds-cloud-name');
    const cloudUrlIn = panel.querySelector('#ds-cloud-url');
    const cloudRoomIn = panel.querySelector('#ds-cloud-room');
    const cloudSecretIn = panel.querySelector('#ds-cloud-secret');
    const cloudSaveBtn = panel.querySelector('#ds-cloud-save');
    const cloudSyncOnlyBtn = panel.querySelector('#ds-cloud-sync-only');
    const cloudClearBtn = panel.querySelector('#ds-cloud-clear');

    function syncCloudInputs() {
        cloudNameIn.value = cloudCfg.deviceName || defaultDeviceName();
        cloudUrlIn.value = cloudCfg.dbUrl || '';
        cloudRoomIn.value = cloudCfg.roomKey || 'main';
        cloudSecretIn.value = cloudCfg.authSecret || '';
    }
    syncCloudInputs();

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
            const res = await syncCloud({ pushLocal: true, immediate: true });
            syncCloudInputs();
            if (res.ok) say(`Connected Firebase RTDB (${cloudCfg.deviceName}) & synced.`, 'g');
            else say(`Firebase sync failed: ${res.error || 'unknown error'}`, 'e');
        } finally {
            cloudSaveBtn.disabled = false;
            cloudSaveBtn.textContent = 'Save & Connect';
            paint();
        }
    });

    cloudSyncOnlyBtn.addEventListener('click', async () => {
        cloudCfg.deviceName = cloudNameIn.value.trim() || defaultDeviceName();
        cloudCfg.dbUrl = normalizeDbUrl(cloudUrlIn.value);
        cloudCfg.roomKey = normalizeRoomKey(cloudRoomIn.value);
        cloudCfg.authSecret = cloudSecretIn.value.trim();
        saveCloudCfg();
        if (!isCloudConfigured()) {
            say('Enter Firebase Database URL first.', 'e');
            return;
        }
        cloudSyncOnlyBtn.disabled = true;
        cloudSyncOnlyBtn.textContent = '↻ Syncing…';
        try {
            const res = await syncDataOnly();
            if (res.ok) say('Data synced (settings & trackers only; running state untouched).', 'g');
            else say(`Data sync failed: ${res.error || 'unknown error'}`, 'e');
        } finally {
            cloudSyncOnlyBtn.disabled = false;
            cloudSyncOnlyBtn.textContent = '↻ Sync Data Only';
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
        say('Disconnected Firebase sync on this device.');
        paint();
    });

    R('clsRead').addEventListener('click', async () => {
        const btn = R('clsRead');
        btn.disabled = true;
        btn.textContent = '↻ Reading…';
        const all = await fetchClassSkills();
        fillClassSelect();
        const count = Object.keys(all).length;
        btn.textContent = count ? `↻ Found ${count} class skill${count === 1 ? '' : 's'}` : '↻ None found (join a battle once)';
        btn.disabled = false;
        say(count ? `Class skills loaded: ${Object.keys(all).map(pretty).join(', ')}.` : 'No class skills found yet. Join any battle once and retry.', count ? 'g' : 'e');
    });

    const liveRes = {
        stamCur: null,
        stamMax: null,
        hpCur: null,
        hpMax: null,
        manaCur: null,
        manaMax: null,
        expCur: null,
        expMax: null,
        expPct: null,
        level: null,
        hasDomHpMana: false,
        lastFetchAt: 0,
        lastServerTs: 0,
        lastSnapshotTs: 0
    };
    const docSeenRes = {
        stamCur: null, stamMax: null, hpCur: null, hpMax: null,
        manaCur: null, manaMax: null, expCur: null, expMax: null,
        expPct: null, level: null
    };

    function parsePair(text) {
        const m = String(text || '').replace(/,/g, '').match(/(\d+)\s*\/\s*(\d+)/);
        return m ? [parseInt(m[1], 10), parseInt(m[2], 10)] : null;
    }

    function fmtRes(cur, max) {
        if (cur === null || cur === undefined) return '—';
        const f = n => (n >= 100000 ? short(n) : fmt(n));
        return max !== null && max !== undefined && max > 0 ? `${f(cur)} / ${f(max)}` : f(cur);
    }

    function readResourcesFromDoc(doc = document) {
        let changed = false;
        const isPageDom = doc === document;
        const accept = (key, val) => {
            if (val === null || val === undefined || (typeof val === 'number' && !Number.isFinite(val))) return;
            if (!isPageDom) {
                if (liveRes[key] !== val) changed = true;
                liveRes[key] = val;
                return;
            }
            const prevDoc = docSeenRes[key];
            const domActuallyMutated = prevDoc !== null && val !== prevDoc;
            docSeenRes[key] = val;
            if (liveRes[key] === null || (!state.on && domActuallyMutated)) {
                if (liveRes[key] !== val) changed = true;
                liveRes[key] = val;
            }
        };

        const sp = doc.querySelector('#stamina_span');
        if (sp) {
            const pair = sp.parentElement ? parsePair(sp.parentElement.textContent) : null;
            const numMatch = sp.textContent.replace(/,/g, '').match(/\d+/);
            const cur = numMatch ? parseInt(numMatch[0], 10) : (pair ? pair[0] : NaN);
            if (Number.isFinite(cur)) accept('stamCur', cur);
            if (pair) accept('stamMax', pair[1]);
        }

        let foundHpMana = false;
        doc.querySelectorAll('.player-resources .res-row').forEach(row => {
            const lbl = ((row.querySelector('.res-label') || {}).textContent || '').toLowerCase();
            const meta = (row.querySelector('.res-meta') || {}).textContent || '';
            const pair = parsePair(meta);
            if (!pair) return;
            if (/\bhp\b|health|life/.test(lbl)) {
                accept('hpCur', pair[0]);
                accept('hpMax', pair[1]);
                foundHpMana = true;
            } else if (/mana/.test(lbl)) {
                accept('manaCur', pair[0]);
                accept('manaMax', pair[1]);
                foundHpMana = true;
            }
        });

        const pHp = doc.querySelector('#pHpText');
        if (pHp) {
            const pair = parsePair(pHp.textContent);
            if (pair) { accept('hpCur', pair[0]); accept('hpMax', pair[1]); foundHpMana = true; }
        }
        const pMana = doc.querySelector('#pManaText');
        if (pMana) {
            const pair = parsePair(pMana.textContent);
            if (pair) { accept('manaCur', pair[0]); accept('manaMax', pair[1]); foundHpMana = true; }
        }
        const lvEl = doc.querySelector('.gtb-level');
        let levelPromise = null;
        if (lvEl) {
            const prevDocLv = docSeenRes.level;
            const lvMatch = lvEl.textContent.replace(/,/g, '').match(/\d+/);
            const lv = lvMatch ? parseInt(lvMatch[0], 10) : NaN;
            if (Number.isFinite(lv) && lv > 0) {
                accept('level', lv);
                if (!isPageDom || prevDocLv === null || lv !== prevDocLv) {
                    levelPromise = handleObservedLevel(lv, { isInitialDom: isPageDom && prevDocLv === null });
                }
            }
        }

        const xpEl = doc.querySelector('.gtb-exp-top span:last-child');
        if (xpEl) {
            const pair = parsePair(xpEl.textContent);
            if (pair && pair[1] > 0) {
                const pct = Math.min(100, Math.max(0, (pair[0] / pair[1]) * 100));
                accept('expCur', pair[0]);
                accept('expMax', pair[1]);
                accept('expPct', pct);
            }
        } else {
            const fillEl = doc.querySelector('.gtb-exp-fill');
            if (fillEl && fillEl.style && fillEl.style.width) {
                const pct = parseFloat(fillEl.style.width);
                if (Number.isFinite(pct)) accept('expPct', Math.min(100, Math.max(0, pct)));
            }
        }

        if (isPageDom) liveRes.hasDomHpMana = foundHpMana;
        else liveRes.lastServerTs = Date.now();
        return { changed, levelPromise };
    }

    let resFetchInFlight = null;
    async function refreshResources(force = false) {
        if (!force && Date.now() - liveRes.lastFetchAt < 5000) return;
        if (resFetchInFlight) return resFetchInFlight;
        liveRes.lastFetchAt = Date.now();
        resFetchInFlight = (async () => {
            try {
                const doc = await getDoc('/active_wave.php?gate=5&wave=17');
                const resInfo = readResourcesFromDoc(doc);
                if (resInfo && resInfo.levelPromise) await resInfo.levelPromise;
                if (typeof paint === 'function') paint();
            } catch { /* ignore */ } finally {
                resFetchInFlight = null;
            }
        })();
        return resFetchInFlight;
    }

    function applyDamageJsonResources(j) {
        if (!j || typeof j !== 'object') return;
        let changed = false;
        const n0 = v => {
            const n = parseInt(String(v).replace(/,/g, ''), 10);
            return Number.isFinite(n) ? n : null;
        };
        const st = n0(j.stamina);
        if (st !== null) { if (liveRes.stamCur !== st) changed = true; liveRes.stamCur = st; }
        const hp = j.retaliation ? n0(j.retaliation.user_hp_after) : n0(j.user_hp_after ?? j.user_hp);
        if (hp !== null) { if (liveRes.hpCur !== hp) changed = true; liveRes.hpCur = hp; }
        const mp = n0(j.mana ?? j.user_mana ?? (j.retaliation && j.retaliation.user_mana_after));
        if (mp !== null) { if (liveRes.manaCur !== mp) changed = true; liveRes.manaCur = mp; }
        const xpCur = n0(j.exp ?? j.user_exp);
        const xpMax = n0(j.exp_max ?? j.max_exp ?? j.next_level_exp);
        if (xpCur !== null) {
            if (liveRes.expCur !== xpCur) changed = true;
            liveRes.expCur = xpCur;
            if (xpMax !== null && xpMax > 0) liveRes.expMax = xpMax;
            if (liveRes.expMax > 0) liveRes.expPct = Math.min(100, Math.max(0, (liveRes.expCur / liveRes.expMax) * 100));
        } else if (j.exp_percent !== undefined || j.exp_pct !== undefined) {
            const pct = parseFloat(j.exp_percent ?? j.exp_pct);
            if (Number.isFinite(pct)) {
                const clamped = Math.min(100, Math.max(0, pct));
                if (liveRes.expPct !== clamped) changed = true;
                liveRes.expPct = clamped;
            }
        }
        liveRes.lastServerTs = Date.now();
        if (changed && typeof paint === 'function') paint();
    }

    function switchTab(tabName) {
        activeTab = tabName;
        panel.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tabName));
        panel.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== tabName; });
        if (tabName === 'fight') {
            readResourcesFromDoc(document);
            if (!liveRes.hasDomHpMana || liveRes.hpCur === null) refreshResources(false);
            paint();
        }
        if (tabName === 'targets') {
            renderWaveList();
            if (!catalogMeta.lastScanAt || Date.now() - catalogMeta.lastScanAt > 60000) {
                discoverGameWaves({ silent: true });
            }
        }
        if (isOpen) positionPanel();
    }
    panel.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

    function renderLog() {
        const box = R('log');
        if (!state.log.length) {
            box.textContent = 'Ready.';
            return;
        }
        box.textContent = '';
        state.log.forEach(entry => {
            const line = document.createElement('div');
            if (entry.cls) line.className = entry.cls;
            line.textContent = `${entry.t}  ${entry.msg}`;
            box.appendChild(line);
        });
        box.scrollTop = box.scrollHeight;
    }

    function say(msg, cls = '') {
        state.log.push({ t: clock(), msg, cls });
        if (state.log.length > 80) state.log.shift();
        saveLogs();
        broadcastTabSync('logs');
        renderLog();
    }

    function handleCombatReset() {
        resetRunStats();
        say('Saved snapshot to 7-day history and reset tracker.');
        paint();
        if (isCloudConfigured()) syncCloud({ pushLocal: true, immediate: true });
    }
    panel.querySelector('#ds-trk-reset').addEventListener('click', handleCombatReset);
    panel.querySelector('#ds-fight-reset').addEventListener('click', handleCombatReset);

    function paintTracker() {
        state.run.history = prune7dHistory(state.run.history);
        R('tK').textContent = fmt(state.run.kills);
        R('tC').textContent = fmt(state.run.cleared);
        R('tL').textContent = fmt(state.run.looted);
        R('tLvl').textContent = fmt(state.run.levelUps || 0);
        R('tH').textContent = fmt(state.run.hits);
        R('tP').textContent = fmt(state.run.potions || 0);
        R('tD').textContent = short(state.run.dmg);

        const potsEl = R('trkPots');
        const potEntries = Object.entries(state.run.potionsByType || {})
            .filter(([name]) => /stamina/i.test(name))
            .sort((a, b) => b[1] - a[1]);
        potsEl.innerHTML = potEntries.length
            ? potEntries.map(([name, qty]) => `<div class="ds-trk-row"><span>${esc(name)}</span><b>×${fmt(qty)}</b></div>`).join('')
            : '<div class="ds-note">No stamina potions used yet.</div>';

        const mobsEl = R('trkMobs');
        const mobEntries = Object.entries(state.run.killsByMonster || {}).sort((a, b) => (b[1].dmg || 0) - (a[1].dmg || 0));
        mobsEl.innerHTML = mobEntries.length
            ? mobEntries.map(([name, info]) => {
                const parts = [];
                if (info.kills) parts.push(`${fmt(info.kills)} kill${info.kills === 1 ? '' : 's'}`);
                if (info.done) parts.push(`${fmt(info.done)} done`);
                parts.push(`${fmt(info.hits || 0)} hits`);
                parts.push(short(info.dmg || 0));
                return `<div class="ds-trk-row"><span>${esc(pretty(name))}</span><b>${esc(parts.join(' · '))}</b></div>`;
            }).join('')
            : '<div class="ds-note">No monsters attacked yet.</div>';

        const histEl = R('trkHist');
        if (histEl) {
            const hist = state.run.history || [];
            histEl.innerHTML = hist.length
                ? `<table class="ds-tbl"><thead><tr><th>Reset</th><th>Kills/Done</th><th>Hits/Pots</th><th>Dmg</th></tr></thead><tbody>${
                    hist.map(h => `<tr><td>${esc((h.dateKey || '').slice(5))} ${esc(h.time || '')}</td><td>${fmt(h.kills || 0)}/${fmt(h.cleared || 0)}</td><td>${fmt(h.hits || 0)}/${fmt(h.potions || 0)}</td><td><b>${short(h.dmg || 0)}</b></td></tr>`).join('')
                }</tbody></table>`
                : '<div class="ds-note">No saved resets in past 7 days.</div>';
        }
    }

    let switchPendingTarget = null;
    let remoteCmdBusy = false;
    let switchingHereInProgress = false;
    let switchHereCancelReq = false;

    async function switchToHereFromRemote() {
        const remoteOwner = getRemoteOwnerInfo();
        if (!remoteOwner || state.on || switchingHereInProgress || remoteCmdBusy) return;
        switchingHereInProgress = true;
        switchHereCancelReq = false;
        setAct(`Switching from ${remoteOwner.name}…`, `Stopping ${remoteOwner.name}, syncing data & starting here…`, 'waiting');
        say(`Stopping ${remoteOwner.name}, syncing data & starting here…`);
        paint();
        try {
            // 1. Send Stop command (keep running flag until remote ACKs & flushes stats, or 6s timeout)
            await sendRemoteDeviceCommand('stop', { id: remoteOwner.deviceId, name: remoteOwner.name }, { keepRunningUntilAck: true });

            // 2. Wait up to 6s for the other device to ACK stop & flush its latest stats/config
            const deadline = Date.now() + 6000;
            while (Date.now() < deadline && !switchHereCancelReq) {
                await sleep(500);
                const check = await syncCloud({ pushLocal: false, immediate: true });
                if (switchHereCancelReq) break;
                const c = check && check.control;
                if (c && (!c.running || c.ownerDeviceId !== remoteOwner.deviceId) && (!c.command || c.command.action !== 'stop')) break;
            }
            if (switchHereCancelReq) {
                setAct('Stopped', 'Cancelled switch.', 'stopped');
                return;
            }

            // 3. Pull & merge latest synced data cleanly, then claim & start here
            await syncDataOnly();
            const claimRes = await claimCloudControl();
            if (!claimRes || !claimRes.ok) {
                throw new Error((claimRes && claimRes.error) || 'Failed to claim cloud control');
            }
            switchingHereInProgress = false;
            setWanted(true);
            launchFarm(false, { skipRemoteCheck: true, alreadyClaimed: true });
        } catch (e) {
            setWanted(false);
            setAct('Switch failed', e.message || String(e), 'error');
            say(`Switch failed: ${e.message || String(e)}`, 'e');
        } finally {
            switchingHereInProgress = false;
            switchHereCancelReq = false;
            paint();
        }
    }

    R('remDevSel').addEventListener('change', e => {
        cloudMeta.selectedRemoteId = e.target.value;
        saveCloudMeta();
        paint();
    });

    R('remTakeover').addEventListener('click', () => {
        if (switchingHereInProgress) {
            switchHereCancelReq = true;
            paint();
            return;
        }
        switchToHereFromRemote();
    });

    R('remBtn').addEventListener('click', async () => {
        const target = getTargetRemoteDevice();
        if (!target || remoteCmdBusy || switchingHereInProgress) return;
        const remoteOwner = getRemoteOwnerInfo();
        if (state.on) {
            switchPendingTarget = target;
            setWanted(false);
            state.stopReq = true;
            say(`Stopping here & switching to ${target.name}…`);
            paint();
            return;
        }
        remoteCmdBusy = true;
        paint();
        try {
            const action = (remoteOwner && remoteOwner.deviceId === target.id) ? 'stop' : 'start';
            const res = await sendRemoteDeviceCommand(action, target);
            if (res.ok) {
                say(`Sent ${action === 'start' ? 'Start' : 'Stop'} command to ${target.name}.`, 'g');
            } else {
                say(`Remote command failed: ${res.error || 'error'}`, 'e');
            }
        } finally {
            remoteCmdBusy = false;
            paint();
        }
    });

    function paintCloudUi() {
        const cloudBadge = R('cloudBadge');
        const cloudInfo = R('cloudInfo');
        const remBox = R('remBox');
        const remInfo = R('remInfo');
        const remDevSel = R('remDevSel');
        const remTakeover = R('remTakeover');
        const remBtn = R('remBtn');
        const remoteOwner = getRemoteOwnerInfo();
        const others = getKnownOtherDevices();
        const target = getTargetRemoteDevice();

        if (cloudBadge && cloudInfo) {
            if (!isCloudConfigured()) {
                cloudBadge.textContent = 'Off';
                cloudBadge.style.color = '#9da1bd';
                cloudInfo.textContent = cloudMeta.lastError
                    ? `Error: ${cloudMeta.lastError}`
                    : 'Paste the same Firebase Realtime DB URL on Laptop and Mobile.';
            } else {
                const ago = cloudMeta.lastSyncAt ? `${Math.max(0, Math.round((Date.now() - cloudMeta.lastSyncAt) / 1000))}s ago` : 'Pending';
                const names = [cloudCfg.deviceName, ...others.map(d => d.name)].join(', ');
                cloudBadge.textContent = cloudMeta.lastError ? 'Error' : `Synced (${ago})`;
                cloudBadge.style.color = cloudMeta.lastError ? '#ff8a8a' : '#7ef2a6';
                cloudInfo.textContent = cloudMeta.lastError
                    ? `Error: ${cloudMeta.lastError}`
                    : `Devices: ${names} · Running: ${state.on ? cloudCfg.deviceName : (remoteOwner ? remoteOwner.name : 'None')}`;
            }
        }
        if (cloudSyncOnlyBtn) cloudSyncOnlyBtn.disabled = !isCloudConfigured() || switchingHereInProgress;

        if (!remBox) return;
        const showRem = isCloudConfigured() || Boolean(cloudMeta.lastError);
        remBox.hidden = !showRem;
        if (!showRem) return;

        if (cloudMeta.lastError) {
            remInfo.textContent = `Sync err: ${cloudMeta.lastError}`;
            remInfo.style.color = '#ff9898';
        } else if (state.on) {
            remInfo.textContent = `Firebase · Running here (${cloudCfg.deviceName})`;
            remInfo.style.color = '#7ef2a6';
        } else if (remoteOwner) {
            remInfo.textContent = `Already running on ${remoteOwner.name} (${Math.max(0, Math.round(remoteOwner.age / 1000))}s ago)`;
            remInfo.style.color = '#FFD369';
        } else {
            remInfo.textContent = others.length ? `Firebase (${cloudCfg.deviceName}) · Ready` : `Firebase (${cloudCfg.deviceName}) · Open on 2nd device`;
            remInfo.style.color = '#b7bad4';
        }

        if (others.length > 1) {
            remDevSel.hidden = false;
            const val = target ? target.id : '';
            const optsHtml = others.map(d => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('');
            if (remDevSel.dataset.lastHtml !== optsHtml) {
                remDevSel.innerHTML = optsHtml;
                remDevSel.dataset.lastHtml = optsHtml;
            }
            if (remDevSel.value !== val) remDevSel.value = val;
        } else {
            remDevSel.hidden = true;
        }

        if (remTakeover) {
            const showTakeover = isCloudConfigured() && !state.on && Boolean(remoteOwner);
            remTakeover.hidden = !showTakeover;
            if (showTakeover) {
                remTakeover.disabled = remoteCmdBusy;
                remTakeover.textContent = switchingHereInProgress
                    ? `Switching from ${remoteOwner.name}… (tap to cancel)`
                    : `⚡ Stop ${remoteOwner.name}, Sync & Start Here`;
            }
        }

        if (!target || !isCloudConfigured()) {
            remBtn.hidden = true;
            return;
        }
        remBtn.hidden = false;
        remBtn.disabled = Boolean(switchPendingTarget || remoteCmdBusy || switchingHereInProgress);
        if (switchPendingTarget) {
            remBtn.className = 'ds-btn';
            remBtn.textContent = `Switching to ${switchPendingTarget.name}…`;
        } else if (remoteCmdBusy) {
            remBtn.className = 'ds-btn';
            remBtn.textContent = 'Sending…';
        } else if (state.on) {
            remBtn.className = 'ds-btn';
            remBtn.textContent = `⏹ Stop Here & Start on ${target.name}`;
        } else if (remoteOwner && remoteOwner.deviceId === target.id) {
            remBtn.className = 'ds-btn ds-warn';
            remBtn.textContent = `⏹ Stop ${target.name}`;
        } else {
            remBtn.className = 'ds-btn';
            remBtn.textContent = `▶ Start on ${target.name}`;
        }
    }

    function paint() {
        const remoteOwner = getRemoteOwnerInfo();
        const remoteRs = (!state.on && !isWanted() && !switchingHereInProgress && remoteOwner && cloudMeta.remoteStatus && cloudMeta.remoteStatus.deviceId === remoteOwner.deviceId && (state.status === 'idle' || state.status === 'stopped' || state.status === 'done' || state.status === 'remote_active'))
            ? cloudMeta.remoteStatus
            : null;
        const effectiveStatus = state.status === 'remote_active'
            ? (remoteOwner ? 'remote_active' : 'stopped')
            : (remoteRs ? 'running' : state.status);
        const stateLabels = {
            idle: 'Idle',
            running: remoteRs ? `On ${remoteOwner.name}` : 'Running',
            waiting: 'Watching',
            remote_active: remoteOwner ? `On ${remoteOwner.name}` : 'Remote Active',
            stopped: 'Stopped',
            error: 'Needs you',
            done: 'Finished'
        };
        const stEl = R('state');
        stEl.textContent = stateLabels[effectiveStatus] || effectiveStatus;
        stEl.dataset.s = effectiveStatus;
        fab.dataset.s = effectiveStatus;
        fab.classList.toggle('ds-running', state.on || Boolean(remoteRs));

        const t = remoteRs ? remoteRs.target : state.target;
        R('mon').textContent = t ? pretty(t.name) : 'No target yet';
        R('cnt').textContent = t ? `${t.wave} · limit ${short(t.limit)}` : '—';
        R('rStam').textContent = fmtRes(liveRes.stamCur, liveRes.stamMax);
        R('rHp').textContent = fmtRes(liveRes.hpCur, liveRes.hpMax);
        R('rMana').textContent = fmtRes(liveRes.manaCur, liveRes.manaMax);
        R('bar').style.width = t && t.limit ? `${Math.min(100, (t.dmg / t.limit) * 100)}%` : '0%';
        const expPct = liveRes.expPct !== null ? liveRes.expPct : 0;
        R('expBar').style.width = `${expPct.toFixed(2)}%`;
        R('expWrap').title = liveRes.expCur !== null && liveRes.expMax
            ? `EXP${liveRes.level ? ' LV ' + liveRes.level : ''}: ${short(liveRes.expCur)} / ${short(liveRes.expMax)} (${expPct.toFixed(1)}%)`
            : (liveRes.expPct !== null ? `EXP: ${expPct.toFixed(1)}%` : 'EXP: —');
        if (state.status === 'remote_active' && remoteOwner) {
            R('act').textContent = `Already running on ${remoteOwner.name}`;
            R('sub').textContent = remoteRs ? `[${remoteOwner.name}] ${remoteRs.act || 'Running…'}` : `Use "Stop ${remoteOwner.name}, Sync & Start Here" below to switch.`;
        } else {
            R('act').textContent = remoteRs ? `[${remoteOwner.name}] ${remoteRs.act || 'Running…'}` : state.act;
            R('sub').textContent = remoteRs ? (remoteRs.sub || '') : (state.sub || '');
        }

        const go = R('go');
        const otherTabBusy = isAnotherTabFarmingLocally();
        const activeOrQueued = state.on || (isWanted() && !switchingHereInProgress) || otherTabBusy;
        go.className = 'ds-go' + (activeOrQueued ? ' stop' : '');
        go.disabled = (state.on && state.stopReq) || (otherTabBusy && !isWanted()) || switchingHereInProgress;
        go.textContent = state.on
            ? (state.stopReq ? 'Stopping…' : '■ Stop')
            : (isWanted() && !switchingHereInProgress
                ? (otherTabBusy ? '■ Stop (other tab)' : '■ Stop (queued)')
                : (remoteOwner ? `Already running on ${remoteOwner.name}` : '▶ Start Auto Farm'));

        R('sC').textContent = fmt(state.run.cleared);
        R('sH').textContent = fmt(state.run.hits);
        R('sP').textContent = fmt(state.run.potions || 0);
        R('sD').textContent = short(state.run.dmg);
        const fHistEl = R('fightHistNote');
        if (fHistEl) {
            const hist = prune7dHistory(state.run.history);
            if (hist.length) {
                const totK = hist.reduce((a, x) => a + (Number(x.kills) || 0), 0);
                const totD = hist.reduce((a, x) => a + (Number(x.dmg) || 0), 0);
                fHistEl.textContent = `Past 7d: ${hist.length} reset${hist.length === 1 ? '' : 's'} · ${fmt(totK)} kills · ${short(totD)}`;
            } else {
                fHistEl.textContent = 'Past 7d: no saved resets';
            }
        }

        paintCloudUi();
        paintTracker();
    }

    const setAct = (act, sub = '', nextStatus) => {
        state.act = act;
        state.sub = sub;
        if (nextStatus) state.status = nextStatus;
        paint();
    };

    const halt = () => {
        if (checkRemoteTakeoverStop()) throw new Halt('stop');
        if (state.stopReq) throw new Halt('stop');
    };
    const nap = async ms => {
        const end = Date.now() + ms;
        while (Date.now() < end) {
            halt();
            await sleep(Math.min(400, Math.max(1, end - Date.now())));
        }
    };

    // =========================================================================
    // Draggable Icon & Responsive Viewport Clamping
    // =========================================================================
    const getViewportSize = () => ({
        width: document.documentElement.clientWidth || window.innerWidth,
        height: document.documentElement.clientHeight || window.innerHeight
    });

    function clampCoords(left, top, btnW, btnH) {
        const vp = getViewportSize();
        const maxLeft = Math.max(MARGIN, vp.width - btnW - MARGIN);
        const maxTop = Math.max(MARGIN, vp.height - btnH - MARGIN);
        return {
            left: Math.min(Math.max(MARGIN, left), maxLeft),
            top: Math.min(Math.max(MARGIN, top), maxTop)
        };
    }

    function sanitizePosState(raw) {
        const edgeX = raw && raw.edgeX === 'left' ? 'left' : 'right';
        const edgeY = raw && raw.edgeY === 'top' ? 'top' : 'bottom';
        const ox = Number(raw && raw.offsetX);
        const oy = Number(raw && raw.offsetY);
        return {
            edgeX,
            offsetX: Number.isFinite(ox) && ox >= 0 ? ox : DEFAULT_POS.offsetX,
            edgeY,
            offsetY: Number.isFinite(oy) && oy >= 0 ? oy : DEFAULT_POS.offsetY
        };
    }

    function applySavedPosition() {
        posState = sanitizePosState(posState);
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
        const panelW = panelRect.width || Math.min(360, vp.width - 20);
        const panelH = panelRect.height || 320;
        const gap = 10;

        const preferLeft = (fabRect.left + fabRect.width / 2) < (vp.width / 2)
            ? fabRect.left
            : fabRect.right - panelW;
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
            if (activeTab === 'fight') {
                readResourcesFromDoc(document);
                if (!liveRes.hasDomHpMana || liveRes.hpCur === null) refreshResources(false);
                paint();
            }
            if (activeTab === 'targets') {
                renderWaveList();
                if (!catalogMeta.lastScanAt || Date.now() - catalogMeta.lastScanAt > 60000) {
                    discoverGameWaves({ silent: true });
                }
            }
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

    panel.querySelector('.ds-close').addEventListener('click', () => setOpen(false));
    panel.querySelector('#ds-tm-reset-pos').addEventListener('click', () => {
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
    // Olympus Regular Monster Fight Engine
    // =========================================================================
    const waveUrl = w => w.eventId > 0
        ? (w.wave > 0 ? `/active_wave.php?event=${w.eventId}&wave=${w.wave}` : `/event_page.php?event=${w.eventId}`)
        : `/active_wave.php?gate=${w.gate}&wave=${w.wave}`;
    const limitOf = name => parseAmt(cfg.limits[name]);
    const hideDead = async hide => { setCookie('hide_dead_monsters', hide ? '1' : '0'); await nap(150); };
    const lootBtnOf = c => Array.from(c.querySelectorAll('button,a')).find(b => /\bloot\b/i.test(b.textContent || ''));

    function isDownCard(c) {
        if (c.getAttribute('data-dead') === '1' || c.classList.contains('dead')) return true;
        if (c.getAttribute('data-dead') === '0') return false;
        if (lootBtnOf(c)) return true;
        const hp = ((c.querySelector('.stat-value') || {}).textContent || '').replace(/\s+/g, ' ').trim();
        return /^0\s*\//.test(hp);
    }

    function parseEventIdFromHref(href) {
        const raw = String(href || '').replace(/&amp;/gi, '&');
        const m = raw.match(/event_page\.php\?(?:[^"'`\s<>]*&)?event=(\d+)/i) || raw.match(/[?&]event=(\d+)/i);
        if (!m) return 0;
        const n = Number(m[1]);
        return Number.isFinite(n) && n > 0 ? n : 0;
    }

    function parseWaveHref(href, fallback = null) {
        const raw = String(href || '').replace(/&amp;/gi, '&');
        const mGate = raw.match(/[?&]gate=(\d+)/i);
        const mEvent = raw.match(/[?&]event=(\d+)/i);
        const mWave = raw.match(/[?&]wave=(\d+)/i);
        if (!mWave) return null;
        const fbGate = fallback && typeof fallback === 'object' ? fallback.gate : fallback;
        const fbEvent = fallback && typeof fallback === 'object' ? fallback.eventId : 0;
        const gate = mGate ? Number(mGate[1]) : (mEvent ? 0 : (Number(fbGate) || 0));
        const eventId = mEvent ? Number(mEvent[1]) : (mGate ? 0 : (Number(fbEvent) || 0));
        const wave = Number(mWave[1]);
        return Number.isFinite(wave) && wave > 0 && ((Number.isFinite(gate) && gate > 0) || (Number.isFinite(eventId) && eventId > 0))
            ? { gate, eventId, wave }
            : null;
    }

    function extractWaveRefsFromHtml(html, fallback = null) {
        const found = [];
        const decoded = String(html || '')
            .replace(/\\u0026/gi, '&')
            .replace(/\\u003d/gi, '=')
            .replace(/\\u003f/gi, '?')
            .replace(/\\\//g, '/')
            .replace(/&amp;/gi, '&');
        const rawMatches = decoded.match(/active_wave\.php\?[-a-z0-9_=&%+;]+/gi) || [];
        rawMatches.forEach(ref => {
            const p = parseWaveHref(ref, fallback);
            if (p) found.push(p);
        });
        return found;
    }

    function extractMarkerlessWaveRefs(doc, eventId) {
        const found = [];
        const cfgEl = doc && doc.getElementById ? doc.getElementById('markerless-config') : null;
        if (!cfgEl || !cfgEl.textContent) return found;
        try {
            const mCfg = JSON.parse(cfgEl.textContent);
            const locs = Array.isArray(mCfg && mCfg.locations) ? mCfg.locations : [];
            locs.forEach(loc => {
                if (!loc || loc.locked) return;
                [loc.href, loc.hunt_embed, loc.url].forEach(u => {
                    if (!u) return;
                    const p = parseWaveHref(u, { eventId });
                    if (p) found.push({ ...p, name: String(loc.name || loc.title || '').trim() });
                });
            });
        } catch { /* ignore malformed config JSON */ }
        return found;
    }

    function removeClosedEvent(eventId) {
        const evId = Number(eventId);
        if (!evId) return { removedWaves: 0, removedMonsters: 0 };
        const closing = WAVES.filter(w => Number(w.eventId) === evId);
        if (!closing.length) return { removedWaves: 0, removedMonsters: 0 };
        const removedMobs = new Set();
        closing.forEach(w => {
            w.monsters.forEach(m => removedMobs.add(m));
            (w.bosses || []).forEach(m => removedMobs.add(m));
        });
        WAVES = WAVES.filter(w => Number(w.eventId) !== evId);
        const survivingMobs = new Set();
        WAVES.forEach(w => {
            w.monsters.forEach(m => survivingMobs.add(m));
            (w.bosses || []).forEach(m => survivingMobs.add(m));
        });
        let removedMonsters = 0;
        removedMobs.forEach(m => {
            if (!survivingMobs.has(m)) {
                removedMonsters++;
                if (cfg.limits[m] !== undefined) delete cfg.limits[m];
            }
        });
        let cfgDirty = removedMonsters > 0;
        closing.forEach(w => {
            if (cfg.waves[w.key] !== undefined) {
                delete cfg.waves[w.key];
                cfgDirty = true;
            }
            const nextOrder = cfg.waveOrder.filter(k => k !== w.key);
            if (nextOrder.length !== cfg.waveOrder.length) {
                cfg.waveOrder = nextOrder;
                cfgDirty = true;
            }
        });
        rebuildWaveIndex();
        saveWaveCatalog();
        if (cfgDirty) saveCfg();
        renderWaveList();
        return { removedWaves: closing.length, removedMonsters };
    }

    function parseMonstersFromWaveDoc(doc) {
        const autoText = Array.from(doc.querySelectorAll('.auto-summon-card, .auto-summon-box, .summon-timers'))
            .map(el => el.textContent || '').join('\n').toLowerCase();
        const cards = Array.from(doc.querySelectorAll('.monster-card'));
        const entries = cards.map(c => {
            const nm = String(c.dataset.name || ((c.querySelector('.card-title,.monster-name,h3') || {}).textContent || '')).trim().toLowerCase();
            const race = ((c.querySelector('.monster-race-tag,.monster-race-line') || {}).textContent || '').trim().toLowerCase();
            const statPair = parsePair((c.querySelector('.stat-value') || {}).textContent || '');
            const maxHp = statPair ? statPair[1] : 0;
            const dataBoss = c.getAttribute('data-boss') === '1';
            return { nm, race, maxHp, dataBoss };
        }).filter(e => e.nm);
        const regHpVals = entries.filter(e => !e.dataBoss && !e.race.includes('divine entity') && e.maxHp > 0)
            .map(e => e.maxHp).sort((a, b) => a - b);
        const baseMaxHp = regHpVals.length ? regHpVals[0] : 0;
        const regulars = new Set();
        const bosses = new Set();
        entries.forEach(e => {
            const hpJump = baseMaxHp > 0 && e.maxHp >= baseMaxHp * 3.5;
            const inSummon = Boolean(autoText && autoText.includes(e.nm));
            const isBoss = e.dataBoss || e.race.includes('divine entity') || hpJump || inSummon;
            if (isBoss) bosses.add(e.nm);
            else regulars.add(e.nm);
        });
        return {
            cardCount: entries.length,
            regulars: Array.from(regulars).sort(),
            bosses: Array.from(bosses).sort()
        };
    }

    function mergeDiscoveredWaveFromDoc(meta, doc) {
        const parsed = parseMonstersFromWaveDoc(doc);
        const hasWaveDom = parsed.cardCount > 0 || Boolean(doc.querySelector('.wave-title,.waves-nav'));
        const metaEvent = Number(meta.eventId) || 0;
        const metaGate = metaEvent > 0 ? 0 : (Number(meta.gate) || 0);
        const metaWave = Number(meta.wave) || 0;
        let target = WAVES.find(x => metaEvent > 0
            ? (Number(x.eventId) === metaEvent && Number(x.wave) === metaWave)
            : (Number(x.gate) === metaGate && Number(x.wave) === metaWave));
        if (!target && !hasWaveDom) return { target: null, changed: false, cardCount: 0 };

        let changed = false;
        if (!target) {
            target = cloneWave({
                key: meta.key || (metaEvent > 0 ? `ev${metaEvent}_w${metaWave}` : `g${metaGate}_w${metaWave}`),
                name: meta.name || (metaEvent > 0 ? `Event ${metaEvent} W${metaWave}` : `Gate ${metaGate} W${metaWave}`),
                subtitle: meta.subtitle || (metaEvent > 0 ? `Event ${metaEvent}` : `Gate ${metaGate}`),
                gate: metaGate,
                eventId: metaEvent,
                wave: metaWave,
                monsters: parsed.regulars,
                bosses: parsed.bosses
            });
            WAVES.push(target);
            changed = true;
        } else {
            if (meta.name && (/^(?:Gate|Event) \d+/i.test(target.name) || (metaEvent > 0 && !meta.name.startsWith('Event ') && target.name === `${meta.subtitle} W${metaWave}`))) {
                target.name = meta.name;
                changed = true;
            }
            if (meta.subtitle && (!target.subtitle || /^(?:Gate|Event) \d+/i.test(target.subtitle))) {
                target.subtitle = meta.subtitle;
                changed = true;
            }
            const prevReg = target.monsters.length;
            const prevBoss = (target.bosses || []).length;
            target.monsters = Array.from(new Set([...target.monsters, ...parsed.regulars])).sort();
            target.bosses = Array.from(new Set([...(target.bosses || []), ...parsed.bosses])).sort();
            if (target.monsters.length !== prevReg || target.bosses.length !== prevBoss) changed = true;
        }
        if (changed) {
            rebuildWaveIndex();
            saveWaveCatalog();
            renderWaveList();
        }
        return { target, changed, cardCount: parsed.cardCount };
    }

    const cleanWaveHeading = txt => String(txt || '')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^[^\p{L}\p{N}]+/u, '')
        .split('·')[0]
        .replace(/Recommended Level.*$/i, '')
        .trim();

    let waveScanInFlight = null;
    async function discoverGameWaves({ silent = false } = {}) {
        if (waveScanInFlight) return waveScanInFlight;
        waveScanInFlight = (async () => {
            try {
                const queued = [];
                const enqueued = new Set();
                const metaByPair = new Map();
                const addCandidate = (gate, wave, meta = {}, eventId = 0) => {
                    const g = eventId > 0 ? 0 : (Number(gate) || 0);
                    const ev = Number(eventId) || 0;
                    const w = Number(wave);
                    if (!Number.isFinite(w) || w < 0 || (!ev && (!g || w <= 0))) return;
                    const pair = ev > 0 ? `ev:${ev}:${w}` : `g:${g}:${w}`;
                    const prev = metaByPair.get(pair) || {};
                    metaByPair.set(pair, {
                        gate: g,
                        eventId: ev,
                        wave: w,
                        name: meta.name || prev.name || '',
                        subtitle: meta.subtitle || prev.subtitle || ''
                    });
                    if (!enqueued.has(pair)) {
                        enqueued.add(pair);
                        queued.push(pair);
                    }
                };

                WAVES.forEach(w => addCandidate(w.gate, w.wave, { name: w.name, subtitle: w.subtitle }, w.eventId));

                const eventNames = new Map();
                const eventIds = new Set();
                const closedEventIds = new Set();
                const addEventId = (id, name = '') => {
                    const n = Number(id);
                    if (!Number.isFinite(n) || n <= 0) return;
                    eventIds.add(n);
                    if (name && !eventNames.has(n)) eventNames.set(n, name.replace(/\s*\|\s*Veyra.*$/i, '').trim());
                };
                WAVES.forEach(w => { if (w.eventId > 0) addEventId(w.eventId, w.subtitle); });

                const curPair = parseWaveHref(location.search);
                if (curPair) {
                    const curWT = cleanWaveHeading(document.querySelector('.wave-title')?.textContent || '');
                    const curMeta = {
                        gate: curPair.gate,
                        eventId: curPair.eventId,
                        wave: curPair.wave,
                        name: curWT || (document.title ? document.title.split(' - ').pop().trim() : '')
                    };
                    mergeDiscoveredWaveFromDoc(curMeta, document);
                    addCandidate(curPair.gate, curPair.wave, { name: curMeta.name }, curPair.eventId);
                }
                const curEvId = parseEventIdFromHref(location.search);
                if (curEvId) addEventId(curEvId);
                document.querySelectorAll('a[href*="active_wave.php"]').forEach(a => {
                    const p = parseWaveHref(a.getAttribute('href'), curPair ? { gate: curPair.gate, eventId: curPair.eventId } : null);
                    if (p) addCandidate(p.gate, p.wave, {}, p.eventId);
                });
                document.querySelectorAll('a[href*="event_page.php"]').forEach(a => {
                    const evId = parseEventIdFromHref(a.getAttribute('href'));
                    if (evId) addEventId(evId);
                });

                const gateNames = new Map([[5, 'Olympus']]);
                const hubDocs = [];
                try {
                    const gPage = await fetchPage('/gates.php');
                    if (gPage.ok) {
                        const gDoc = gPage.doc;
                        gDoc.querySelectorAll('.gate-card, a[href*="active_wave.php"], a[href*="olympus.php"], a[href*="event_page.php"]').forEach(el => {
                            const card = el.closest ? (el.closest('.gate-card') || el) : el;
                            const link = el.tagName === 'A' ? el : card.querySelector('a[href]');
                            if (!link) return;
                            const href = link.getAttribute('href') || '';
                            const titleEl = card.querySelector('h2,h3,.gate-title,.card-title,.title');
                            const gTitle = titleEl ? titleEl.textContent.trim() : '';
                            const p = parseWaveHref(href);
                            const evId = parseEventIdFromHref(href);
                            if (p && p.eventId <= 0) {
                                if (gTitle) gateNames.set(p.gate, gTitle);
                                addCandidate(p.gate, p.wave, { name: gTitle ? `${gTitle} W${p.wave}` : '', subtitle: gTitle });
                            } else if (evId > 0) {
                                addEventId(evId, gTitle);
                                if (p && p.wave > 0) addCandidate(0, p.wave, { name: gTitle ? `${gTitle} W${p.wave}` : '', subtitle: gTitle }, evId);
                            } else if (/olympus\.php/i.test(href)) {
                                hubDocs.push('/olympus.php');
                            }
                        });
                    }
                } catch { /* ignore */ }

                try {
                    const dPage = await fetchPage('/game_dash.php');
                    if (dPage.ok) {
                        const dDoc = dPage.doc;
                        dDoc.querySelectorAll('a[href*="event_page.php"], a[href*="active_wave.php"]').forEach(a => {
                            const href = a.getAttribute('href') || '';
                            const evId = parseEventIdFromHref(href);
                            const p = parseWaveHref(href);
                            const labelEl = a.querySelector('.title,h3,h4,strong') || a;
                            const rawLabel = (labelEl.textContent || '').replace(/\s+/g, ' ').trim();
                            const cleanLabel = rawLabel && !/^(?:enter|live|event|live events)$/i.test(rawLabel) ? rawLabel : '';
                            if (evId > 0) addEventId(evId, cleanLabel);
                            if (p) addCandidate(p.gate, p.wave, {}, p.eventId);
                        });
                        extractWaveRefsFromHtml(dPage.html).forEach(p => addCandidate(p.gate, p.wave, {}, p.eventId));
                    }
                } catch { /* ignore */ }

                if (!hubDocs.length) hubDocs.push('/olympus.php');
                for (const hUrl of Array.from(new Set(hubDocs))) {
                    try {
                        const oDoc = await getDoc(hUrl);
                        oDoc.querySelectorAll('a[href*="active_wave.php"], a.domain-marker, a.map-back-btn').forEach(a => {
                            const href = a.getAttribute('href') || '';
                            const p = parseWaveHref(href, { gate: 5 });
                            if (!p) return;
                            const strong = (a.querySelector('strong,h3,.domain-name,.name')?.textContent || '').trim();
                            const sub = (a.querySelector('small,span,.domain-sub,.subtitle')?.textContent || '').trim();
                            const txt = strong || (a.textContent || '').replace(/\s+/g, ' ').trim();
                            const cleanName = txt && !/leave the gate/i.test(txt) ? txt : `Olympus W${p.wave}`;
                            addCandidate(p.gate, p.wave, { name: cleanName, subtitle: sub || (p.gate === 5 ? 'Olympus' : '') }, p.eventId);
                        });
                    } catch { /* ignore */ }
                }

                // Inspect live events & flag closed events for removal
                for (const evId of Array.from(eventIds)) {
                    try {
                        const evPage = await fetchPage(`/event_page.php?event=${evId}`);
                        if (evPage.isClosed) {
                            closedEventIds.add(evId);
                            continue;
                        }
                        if (!evPage.ok) continue;
                        const evTitleRaw = (evPage.doc.querySelector('.event-title,h1,title')?.textContent || '').replace(/\s*\|\s*Veyra.*$/i, '').trim();
                        const evName = eventNames.get(evId) || evTitleRaw || `Event ${evId}`;
                        eventNames.set(evId, evName);
                        const refs = [];
                        extractMarkerlessWaveRefs(evPage.doc, evId).forEach(p => refs.push(p));
                        evPage.doc.querySelectorAll('a[href*="active_wave.php"], [data-href*="active_wave.php"], [onclick*="active_wave.php"]').forEach(el => {
                            const href = el.getAttribute('href') || el.getAttribute('data-href') || el.getAttribute('onclick') || '';
                            const p = parseWaveHref(href, { eventId: evId });
                            if (p) refs.push(p);
                        });
                        const evHtmlWithoutMarkerless = String(evPage.html || '').replace(/<script[^>]*id=["']markerless-config["'][^>]*>[\s\S]*?<\/script>/gi, '');
                        extractWaveRefsFromHtml(evHtmlWithoutMarkerless, { eventId: evId }).forEach(p => refs.push(p));

                        if (!refs.length) {
                            const mapUrls = new Set();
                            evPage.doc.querySelectorAll('a[href*="event_page.php"][href*="map="], [data-href*="map="]').forEach(el => {
                                const h = (el.getAttribute('href') || el.getAttribute('data-href') || '').replace(/&amp;/gi, '&');
                                if (/event=\d+/.test(h) && /map=\d+/.test(h) && !/panel=/i.test(h)) mapUrls.add(h.startsWith('/') ? h : `/${h}`);
                            });
                            const decodedEvHtml = String(evPage.html || '').replace(/\\u0026/gi, '&').replace(/\\\//g, '/').replace(/&amp;/gi, '&');
                            const rawMaps = decodedEvHtml.match(/event_page\.php\?event=\d+&map=\d+/gi) || [];
                            rawMaps.forEach(m => mapUrls.add('/' + m.replace(/^\/+/, '')));
                            for (const mUrl of Array.from(mapUrls).slice(0, 4)) {
                                try {
                                    const mPage = await fetchPage(mUrl);
                                    if (!mPage.ok || mPage.isClosed) continue;
                                    extractMarkerlessWaveRefs(mPage.doc, evId).forEach(p => refs.push(p));
                                    mPage.doc.querySelectorAll('a[href*="active_wave.php"], [data-href*="active_wave.php"], [onclick*="active_wave.php"]').forEach(el => {
                                        const href = el.getAttribute('href') || el.getAttribute('data-href') || el.getAttribute('onclick') || '';
                                        const p = parseWaveHref(href, { eventId: evId });
                                        if (p) refs.push(p);
                                    });
                                    extractWaveRefsFromHtml(mPage.html, { eventId: evId }).forEach(p => refs.push(p));
                                } catch { /* ignore */ }
                            }
                        }

                        refs.forEach(p => {
                            addCandidate(p.gate, p.wave, { name: p.name || `${evName} W${p.wave}`, subtitle: evName }, p.eventId || evId);
                        });
                        if (parseMonstersFromWaveDoc(evPage.doc).cardCount > 0) {
                            mergeDiscoveredWaveFromDoc({ key: `ev${evId}_w0`, name: evName, subtitle: 'Live Event', gate: 0, eventId: evId, wave: 0 }, evPage.doc);
                        }
                    } catch { /* ignore transient network failures */ }
                }

                let processed = 0;
                const MAX_SCAN_WAVES = 80;
                while (queued.length && processed < MAX_SCAN_WAVES) {
                    const batchPairs = queued.splice(0, 4);
                    await Promise.all(batchPairs.map(async pair => {
                        processed++;
                        const info = metaByPair.get(pair);
                        if (!info || (info.eventId > 0 && closedEventIds.has(info.eventId))) return;
                        try {
                            const wPage = await fetchPage(waveUrl(info));
                            if (wPage.isClosed && info.eventId > 0) {
                                closedEventIds.add(info.eventId);
                                return;
                            }
                            if (!wPage.ok) return;
                            const doc = wPage.doc;
                            doc.querySelectorAll('.waves-nav a[href*="active_wave.php"], .waves-nav a[href*="wave="], a.wave-chip[href*="wave="]').forEach(a => {
                                const p = parseWaveHref(a.getAttribute('href'), { gate: info.gate, eventId: info.eventId });
                                if (!p) return;
                                const chipTxt = (a.textContent || '').replace(/\s+/g, ' ').trim();
                                const gName = p.eventId > 0 ? (eventNames.get(p.eventId) || `Event ${p.eventId}`) : (gateNames.get(p.gate) || `Gate ${p.gate}`);
                                addCandidate(p.gate, p.wave, {
                                    name: chipTxt && !/invade/i.test(chipTxt) ? `${gName} ${chipTxt}` : `${gName} W${p.wave}`,
                                    subtitle: gName
                                }, p.eventId);
                            });
                            const rawWT = cleanWaveHeading(doc.querySelector('.wave-title')?.textContent || '');
                            const gName = info.eventId > 0 ? (eventNames.get(info.eventId) || `Event ${info.eventId}`) : (gateNames.get(info.gate) || `Gate ${info.gate}`);
                            if (rawWT && (info.eventId > 0 || !info.name)) {
                                info.name = rawWT;
                            } else if (!info.name) {
                                const altT = cleanWaveHeading(doc.querySelector('h1,.wave-chip.active')?.textContent || '');
                                info.name = altT || `${gName} W${info.wave}`;
                            }
                            if (!info.subtitle) info.subtitle = gName;
                            mergeDiscoveredWaveFromDoc(info, doc);
                        } catch { /* ignore */ }
                    }));
                }

                let totalRemovedWaves = 0;
                let totalRemovedMonsters = 0;
                closedEventIds.forEach(evId => {
                    const rm = removeClosedEvent(evId);
                    totalRemovedWaves += rm.removedWaves;
                    totalRemovedMonsters += rm.removedMonsters;
                });

                catalogMeta.lastScanAt = Date.now();
                saveWaveCatalog();
                const totalMonsters = WAVES.reduce((acc, w) => acc + w.monsters.length + (cfg.includeBosses ? (w.bosses || []).length : 0), 0);
                if (totalRemovedWaves > 0) {
                    say(`Removed ${totalRemovedWaves} closed event wave${totalRemovedWaves === 1 ? '' : 's'} (${totalRemovedMonsters} monster${totalRemovedMonsters === 1 ? '' : 's'} cleared).`);
                }
                if (!silent) updateScanNote();
                return { ok: true, waves: WAVES.length, totalMonsters, removedWaves: totalRemovedWaves, removedMonsters: totalRemovedMonsters };
            } catch (e) {
                if (!silent) say(`Wave scan error: ${e.message || String(e)}`, 'e');
                return { ok: false };
            } finally {
                waveScanInFlight = null;
            }
        })();
        return waveScanInFlight;
    }

    async function readWave(w) {
        let doc;
        if (w.eventId > 0) {
            const page = await fetchPage(waveUrl(w));
            if (page.isClosed) {
                const rm = removeClosedEvent(w.eventId);
                if (rm.removedWaves > 0) say(`Event #${w.eventId} closed — removed ${rm.removedMonsters} event target(s).`);
                return [];
            }
            if (!page.ok) throw new Error(`HTTP ${page.status} on ${waveUrl(w).split('?')[0]}`);
            doc = page.doc;
        } else {
            doc = await getDoc(waveUrl(w));
        }
        const resInfo = readResourcesFromDoc(doc);
        if (resInfo && resInfo.levelPromise) await resInfo.levelPromise;
        mergeDiscoveredWaveFromDoc(w, doc);
        const liveWave = waveMap[w.key] || w;
        const bossSet = new Set(liveWave.bosses || []);
        const allowed = new Set([...liveWave.monsters, ...(cfg.includeBosses ? (liveWave.bosses || []) : [])]);
        const out = [];
        doc.querySelectorAll('.monster-card').forEach(c => {
            const race = ((c.querySelector('.monster-race-tag,.monster-race-line') || {}).textContent || '').trim().toLowerCase();
            let nm = String(c.dataset.name || '').trim().toLowerCase();
            if (!allowed.has(nm)) {
                const title = ((c.querySelector('.card-title,.monster-name,h3') || {}).textContent || '').trim().toLowerCase();
                const matched = Array.from(allowed).find(m => title.includes(m));
                if (matched) nm = matched;
                else if (!nm) nm = title;
            }
            if (!nm) return;

            const isBoss = c.getAttribute('data-boss') === '1' || race.includes('divine entity') || bossSet.has(nm);
            if (!cfg.includeBosses && isBoss) return;
            if (!allowed.has(nm) && limitOf(nm) <= 0) return;

            const id = c.dataset.monsterId || c.getAttribute('data-monster-id');
            if (!id) return;

            const joined = c.dataset.joined === '1'
                || Boolean(c.querySelector('.continue-btn'))
                || Array.from(c.querySelectorAll('a,button')).some(el => /continue/i.test(el.textContent || ''));
            const down = isDownCard(c);
            const hasAction = Boolean(c.querySelector('.join-btn,.continue-btn,a[href*="battle.php"]'));

            out.push({
                id,
                name: nm,
                wave: liveWave.wave,
                dmg: parseInt(String(c.dataset.userdmg || '0').replace(/,/g, ''), 10) || 0,
                joined,
                alive: !down && hasAction,
                down,
                lootable: Boolean(lootBtnOf(c)),
                expire: Number(c.dataset.expire) || 0
            });
        });
        return out;
    }

    async function readPotions() {
        const seen = [];
        const addCards = doc => doc.querySelectorAll('.potion-card').forEach(c => {
            const name = ((c.querySelector('.potion-name span') || c.querySelector('.potion-name') || {}).textContent || '').trim();
            const id = c.getAttribute('data-inv-id') || c.getAttribute('data-item-id') || '';
            const qty = parseInt(((c.querySelector('.potion-qty-left') || {}).textContent || '0').replace(/[^0-9]/g, ''), 10) || 0;
            if (name && id) {
                knownPotionsById[id] = name;
                seen.push({ name, id, qty });
            }
        });
        for (const url of ['/inventory.php', '/game_dash.php', location.pathname + location.search]) {
            if (seen.length) break;
            try { addCards(await getDoc(url)); } catch { /* ignore */ }
        }
        return seen;
    }

    async function drinkPotion(names, kindRe) {
        const all = await readPotions();
        const pool = all.filter(x => kindRe.test(x.name));
        let reason = all.length ? `Available: ${pool.map(x => `${x.name} ×${x.qty}`).join(', ') || 'none'}.` : 'Could not read potion list.';
        for (const want of names) {
            const label = want instanceof RegExp ? "Adventurer's Stamina Potion" : want;
            const hit = pool.find(x => (want instanceof RegExp ? want.test(x.name) : x.name.toLowerCase() === want.toLowerCase()));
            if (!hit) { reason = `No "${label}" found. ${reason}`; continue; }
            if (hit.qty < 1) { reason = `0 ${label} remaining.`; continue; }
            const sendUse = body => rawFetch('/use_item.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body
            }).then(r => r.text()).catch(() => '');
            const refused = t => /not found|not usable|invalid|missing|error|fail|cannot|can't|not enough|no such/i.test(t);
            const worked = t => /success/i.test(t) || (t.trim() !== '' && !refused(t));
            let text = await sendUse(`inv_id=${encodeURIComponent(hit.id)}`);
            if (!worked(text) && refused(text)) text = await sendUse(`inv_id=${encodeURIComponent(hit.id)}&qty=1`);
            if (worked(text)) return { ok: true, name: hit.name, left: hit.qty - 1 };
            reason = `Server refused ${hit.name}: ${text.replace(/<[^>]*>/g, ' ').trim().slice(0, 80) || 'empty'}`;
        }
        say(reason, 'e');
        return { ok: false, reason };
    }

    async function takeStaminaPotion() {
        if (state.run.potions >= cfg.maxPotions) {
            say(`Potion budget (${cfg.maxPotions}) used up.`, 'e');
            return false;
        }
        const r = await drinkPotion(STAM_POTS[cfg.potion] || STAM_POTS.large, /stamina/i);
        if (!r.ok) return false;
        state.run.potions++;
        recordPotion(r.name, 1);
        emitTrackerEvent('potion_used', { name: r.name, count: 1 });
        say(`Drank ${r.name} (${r.left} left).`);
        refreshResources(true);
        paint();
        await nap(1300);
        return true;
    }

    async function takeManaPotions() {
        const count = cfg.manaPotion === 'large' ? 1 : 2;
        let used = 0;
        for (let i = 0; i < count; i++) {
            const r = await drinkPotion(MANA_POTS[cfg.manaPotion] || MANA_POTS.small, /mana/i);
            if (!r.ok) break;
            used++;
            recordPotion(r.name, 1);
            await nap(500);
        }
        if (used > 0) refreshResources(true);
        return { ok: used > 0, used };
    }

    async function readStats() {
        try {
            const doc = await getDoc('/game_dash.php');
            const resInfo = readResourcesFromDoc(doc);
            if (resInfo && resInfo.levelPromise) await resInfo.levelPromise;
            const sp = doc.querySelector('#stamina_span');
            const lv = doc.querySelector('.gtb-level');
            const xpEl = doc.querySelector('.gtb-exp-top span:last-child');
            if (!sp || !lv) return null;
            let curXp = null, maxXp = null, expLeft = null, expLeftPct = null;
            if (xpEl) {
                const parts = xpEl.textContent.replace(/,/g, '').split('/');
                if (parts.length === 2) {
                    const c = parseInt(parts[0].trim(), 10);
                    const m = parseInt(parts[1].trim(), 10);
                    if (Number.isFinite(c) && Number.isFinite(m) && m > 0) {
                        curXp = c;
                        maxXp = m;
                        expLeft = Math.max(0, m - c);
                        expLeftPct = (expLeft / m) * 100;
                    }
                }
            }
            const stamMatch = sp.textContent.replace(/,/g, '').match(/\d+/);
            return {
                stamina: stamMatch ? parseInt(stamMatch[0], 10) : 0,
                level: parseInt(lv.textContent.replace(/\D/g, ''), 10) || 0,
                curXp,
                maxXp,
                expLeft,
                expLeftPct
            };
        } catch {
            return null;
        }
    }

    const lootedIds = new Set();
    const lootRetryAt = new Map();
    const canLootCard = c => c.down && (c.dmg > 0 || c.lootable) && !lootedIds.has(c.id) && !(lootRetryAt.get(c.id) > Date.now());

    function loadLootExp() {
        const raw = loadJSON(LOOT_EXP_KEY, {});
        return {
            byMonster: raw.byMonster && typeof raw.byMonster === 'object' ? raw.byMonster : {},
            byWave: raw.byWave && typeof raw.byWave === 'object' ? raw.byWave : {},
            global: Number(raw.global) || 0
        };
    }

    let lootExpCache = loadLootExp();
    const saveLootExp = () => saveJSON(LOOT_EXP_KEY, lootExpCache);

    function recordLootExp(card, expGain) {
        const val = Math.round(Number(expGain) || 0);
        if (!(val > 0)) return;
        if (card && card.name) lootExpCache.byMonster[card.name] = val;
        if (card && card.wave) lootExpCache.byWave[String(card.wave)] = val;
        lootExpCache.global = val;
        saveLootExp();
    }

    function estimateLootExp(card) {
        if (card && card.name && lootExpCache.byMonster[card.name] > 0) return lootExpCache.byMonster[card.name];
        if (card && card.wave && lootExpCache.byWave[String(card.wave)] > 0) return lootExpCache.byWave[String(card.wave)];
        return lootExpCache.global > 0 ? lootExpCache.global : 0;
    }

    function parseLootExp(r) {
        if (!r || typeof r !== 'object') return 0;
        const direct = [r.exp_gained, r.gained_exp, r.xp_gained, r.exp_reward, r.reward_exp, r.exp, r.xp];
        for (const v of direct) {
            const n = parseInt(String(v == null ? '' : v).replace(/,/g, ''), 10);
            if (Number.isFinite(n) && n > 0) return n;
        }
        const msg = String(r.message || r.msg || r._raw || '');
        const m = msg.replace(/,/g, '').match(/\+?\s*(\d+)\s*(?:exp|xp)\b/i);
        return m ? parseInt(m[1], 10) : 0;
    }

    function calcXpDelta(before, after) {
        if (!before || !after || before.curXp === null || after.curXp === null) return 0;
        if (after.level === before.level) return Math.max(0, after.curXp - before.curXp);
        if (after.level > before.level && before.maxXp > 0) return Math.max(0, (before.maxXp - before.curXp) + after.curXp);
        return 0;
    }

    async function lootMonster(c, uid, opts = {}) {
        const r = await postJson('/loot.php', { monster_id: c.id, user_id: uid, instance_id: '0' });
        if (r.status === 'success') {
            lootedIds.add(c.id);
            const directExp = parseLootExp(r);
            if (directExp > 0) recordLootExp(c, directExp);
            state.run.looted++;
            if (!opts.deferSave) saveRunStats();
            if (!opts.quiet) {
                say(`Looted ${pretty(c.name)} (#${c.id})${directExp > 0 ? ` (+${short(directExp)} EXP)` : ''}.`, 'g');
            }
            if (!opts.skipResRefresh) refreshResources(false);
            if (!opts.deferSave) paint();
            return { ok: true, exp: directExp };
        }
        const why = String(r.message || r.status || r._raw || 'no reward');
        if (/already|looted/i.test(why)) lootedIds.add(c.id);
        else lootRetryAt.set(c.id, Date.now() + 600000);
        if (!opts.quiet) say(`Loot ${pretty(c.name)} (#${c.id}): ${why.slice(0, 80)}`);
        return { ok: false, exp: 0 };
    }

    async function scanDownedWaves(targetWaves) {
        const corpses = [];
        await hideDead(false);
        try {
            const perWave = await Promise.all(targetWaves.map(w => readWave(w).catch(() => [])));
            perWave.forEach(list => list.forEach(c => { if (canLootCard(c)) corpses.push(c); }));
        } finally {
            await hideDead(true);
        }
        corpses.sort((a, b) => a.expire - b.expire);
        return corpses;
    }

    async function lootBatchParallel(cards, uid, concurrency = 8) {
        let okCount = 0;
        let expSum = 0;
        for (let i = 0; i < cards.length; i += concurrency) {
            halt();
            const chunk = cards.slice(i, i + concurrency);
            const settled = await Promise.all(
                chunk.map(c => lootMonster(c, uid, { quiet: true, skipResRefresh: true, deferSave: true }).catch(() => ({ ok: false, exp: 0 })))
            );
            settled.forEach(res => {
                if (res && res.ok) {
                    okCount++;
                    expSum += res.exp || 0;
                }
            });
            if (i + concurrency < cards.length) await nap(100);
        }
        if (okCount > 0) {
            saveRunStats();
            refreshResources(true);
            paint();
        }
        return { okCount, expSum };
    }

    const getOrderedWaves = () => normalizeWaveOrder(cfg.waveOrder).map(k => waveMap[k]).filter(Boolean);
    const getActiveWaves = () => getOrderedWaves().filter(w => cfg.waves[w.key] !== false && (w.monsters.some(m => limitOf(m) > 0) || (cfg.includeBosses && (w.bosses || []).some(m => limitOf(m) > 0))));

    async function lootDownedWaves(activeWaves, uid) {
        const targetWaves = cfg.lootScope === 'all' ? getOrderedWaves() : activeWaves;
        const corpses = await scanDownedWaves(targetWaves);
        if (!corpses.length) return 0;
        setAct('Multi-looting', `Looting ${corpses.length} downed monster${corpses.length === 1 ? '' : 's'}…`);
        const { okCount, expSum } = await lootBatchParallel(corpses, uid, 8);
        if (okCount > 0) {
            say(`Multi-looted ${okCount}/${corpses.length} bodies${expSum > 0 ? ` (+${short(expSum)} EXP)` : ''}.`, 'g');
        }
        return okCount;
    }

    async function lootForStamina(activeWaves, uid) {
        const targetWaves = cfg.lootScope === 'all' ? getOrderedWaves() : activeWaves;
        let curStats = await readStats();
        if (curStats && curStats.expLeftPct !== null && curStats.expLeftPct > cfg.lootExpLeftPct) {
            say(`EXP left ${curStats.expLeftPct.toFixed(1)}% (${short(curStats.expLeft)} / ${short(curStats.maxXp)}) > ${cfg.lootExpLeftPct}% threshold — drinking potion instead.`);
            return false;
        }
        if (curStats && curStats.expLeftPct !== null) {
            say(`EXP left ${curStats.expLeftPct.toFixed(1)}% (${short(curStats.expLeft)} / ${short(curStats.maxXp)}) <= ${cfg.lootExpLeftPct}% — calculating multi-loot for rank-up.`);
        }
        const corpses = await scanDownedWaves(targetWaves);
        if (!corpses.length) return false;

        const startLevel = curStats ? curStats.level : 0;
        let expNeeded = curStats && curStats.expLeft !== null ? curStats.expLeft : null;
        let lootedNow = 0;

        while (corpses.length > 0) {
            halt();
            if (curStats && curStats.stamina > 0) return true;
            if (curStats && startLevel > 0 && curStats.level > startLevel) return true;

            const est = estimateLootExp(corpses[0]);
            // If EXP per body is unknown yet and we know how much EXP is left, probe 1 body to measure exact EXP
            if (!(est > 0) && expNeeded !== null && expNeeded > 0) {
                const probeCard = corpses.shift();
                setAct('Multi-looting', `Probing 1 ${pretty(probeCard.name)} to measure EXP/body…`);
                const probeRes = await lootMonster(probeCard, uid, { quiet: true, skipResRefresh: true });
                if (!probeRes.ok) continue;
                lootedNow++;
                await nap(150);
                const afterProbe = await readStats();
                const delta = probeRes.exp > 0 ? probeRes.exp : calcXpDelta(curStats, afterProbe);
                if (delta > 0) {
                    recordLootExp(probeCard, delta);
                    say(`Measured ~${short(delta)} EXP per ${pretty(probeCard.name)} loot.`, '');
                }
                if (afterProbe) {
                    curStats = afterProbe;
                    expNeeded = afterProbe.expLeft;
                    if ((startLevel > 0 && afterProbe.level > startLevel) || afterProbe.stamina > 0) {
                        if (afterProbe.level > startLevel) say(`Level ${startLevel} → ${afterProbe.level} from looting!`, 'g');
                        return true;
                    }
                }
                if (!(delta > 0)) {
                    // Server did not expose EXP delta; loot a small fast batch
                    const fallback = corpses.splice(0, Math.min(5, corpses.length));
                    if (!fallback.length) break;
                    const fbRes = await lootBatchParallel(fallback, uid, 5);
                    lootedNow += fbRes.okCount;
                    await nap(150);
                    const afterFb = await readStats();
                    if (afterFb) {
                        curStats = afterFb;
                        expNeeded = afterFb.expLeft;
                        if ((startLevel > 0 && afterFb.level > startLevel) || afterFb.stamina > 0) {
                            if (afterFb.level > startLevel) say(`Level ${startLevel} → ${afterFb.level} from multi-looting!`, 'g');
                            return true;
                        }
                    }
                }
                continue;
            }

            // Compute exact number of corpses needed to reach level-up EXP
            let needCount = corpses.length;
            if (expNeeded !== null && expNeeded > 0 && est > 0) {
                let acc = 0;
                needCount = 0;
                for (const c of corpses) {
                    acc += estimateLootExp(c) || est;
                    needCount++;
                    if (acc >= expNeeded) break;
                }
            } else if (expNeeded === null) {
                needCount = Math.min(8, corpses.length);
            }

            const batch = corpses.splice(0, Math.max(1, needCount));
            setAct('Multi-looting', `Looting ${batch.length} bodies at once${expNeeded ? ` (need ${short(expNeeded)} EXP, ~${short(est)}/body)` : ''}…`);
            const prevStats = curStats;
            const { okCount, expSum } = await lootBatchParallel(batch, uid, 8);
            lootedNow += okCount;
            if (!okCount) continue;

            await nap(150);
            const after = await readStats();
            const gained = expSum > 0 ? expSum : calcXpDelta(prevStats, after);
            if (gained > 0 && okCount > 0) {
                const perBody = Math.round(gained / okCount);
                if (perBody > 0) recordLootExp(batch[0], perBody);
            }
            say(`Multi-looted ${okCount} ${okCount === 1 ? 'body' : 'bodies'}${gained > 0 ? ` (+${short(gained)} EXP)` : ''}.`, 'g');

            if (after) {
                curStats = after;
                expNeeded = after.expLeft;
                if (startLevel > 0 && after.level > startLevel) {
                    say(`Level ${startLevel} → ${after.level} from multi-looting ${lootedNow} bodies!`, 'g');
                    return true;
                }
                if (after.stamina > 0) return true;
                if (expNeeded === 0) break;
            } else {
                break;
            }
        }
        return !curStats && lootedNow > 0;
    }

    const num0 = v => {
        const n = parseInt(String(v).replace(/,/g, ''), 10);
        return Number.isFinite(n) ? n : null;
    };

    async function heal(uid) {
        say('Using HP heal potion…');
        const r = await postJson('/user_heal_potion.php', { user_id: uid });
        if (r.status === 'success' || !/error|fail|no .*potion/i.test(String(r.message || r._raw || ''))) {
            state.run.heals++;
            saveRunStats();
            say('Healed with HP potion.', 'g');
            if (liveRes.hpMax) liveRes.hpCur = liveRes.hpMax;
            refreshResources(true);
            paint();
        } else {
            say(`Heal failed: ${String(r.message || r._raw || 'unknown').slice(0, 80)}`, 'e');
        }
        await nap(1200);
    }

    async function swing(id, sk, uid) {
        const j = await postJson('/damage.php', { skill_id: sk[1], stamina_cost: sk[0], monster_id: id, user_id: uid });
        applyDamageJsonResources(j);
        const msg = String(j.message || j.msg || j._raw || '');
        return {
            ok: (j.status !== 'error' && j.retaliation !== undefined) || j.status === 'success',
            msg,
            low: msg.toLowerCase(),
            total: num0(j.totaldmgdealt),
            stamina: num0(j.stamina),
            targetHp: j.hp && j.hp.value !== undefined ? num0(j.hp.value) : null,
            hp0: Boolean(j.retaliation && Number(j.retaliation.user_hp_after) === 0)
        };
    }

    async function castClass(id, uid, label, battleUrl, only) {
        let sk = chosenClassSkill(cfg.classSkill);
        if (!sk) {
            await fetchClassSkills([battleUrl]);
            sk = chosenClassSkill(cfg.classSkill);
        }
        if (!sk) {
            state.run.csOff = true;
            say('No class skill found yet. Join a battle once or press "Read my class skills". Continuing without it.', 'e');
            return null;
        }
        for (let attempt = 0; attempt < 4; attempt++) {
            const j = await postJson('/damage.php', { skill_id: sk.id, stamina_cost: sk.cost, monster_id: id, user_id: uid });
            applyDamageJsonResources(j);
            const msg = String(j.message || j.msg || j._raw || '');
            const low = msg.toLowerCase();
            if (low.includes('slow down')) { await nap(1000 + attempt * 300); continue; }
            if (low.includes('already dead')) return { dead: true };
            if (low.includes('you are dead')) return { died: true };
            if (/not enough mana|out of mana|no mana/.test(low)) {
                if (!cfg.classMana || state.run.mana >= cfg.maxMana) {
                    state.run.csOff = true;
                    say('Out of mana for class skill. Continuing without it.', 'e');
                    return null;
                }
                setAct(label, 'Out of mana. Drinking mana potion…');
                const mr = await takeManaPotions();
                if (!mr.ok) {
                    state.run.csOff = true;
                    say('Could not drink mana potion. Continuing without class skill.', 'e');
                    return null;
                }
                state.run.mana += mr.used;
                saveRunStats();
                say(`Drank ${mr.used} mana potion${mr.used === 1 ? '' : 's'}.`);
                await nap(1000);
                continue;
            }
            if (/stamina|energy|exhaust|too tired/.test(low)) {
                return only ? { noStamina: true } : null;
            }
            const total = num0(j.totaldmgdealt);
            if (j.status === 'error' || (j.status !== 'success' && total === null)) {
                state.run.csOff = true;
                say(`Class skill ${sk.name} refused (${msg.slice(0, 60) || 'error'}). Continuing without it.`, 'e');
                return null;
            }
            say(`Cast ${sk.name}.`);
            return {
                total,
                stamina: num0(j.stamina),
                targetHp: j.hp && j.hp.value !== undefined ? num0(j.hp.value) : null,
                hp0: Boolean(j.retaliation && Number(j.retaliation.user_hp_after) === 0)
            };
        }
        return null;
    }

    async function fightMonster(w, c, limit, uid, activeWaves) {
        let total = c.dmg;
        let perSt = 0;
        let stamina = null;
        let slow = 0;
        let zero = 0;
        let heals = 0;
        let rejoined = false;
        let probe = false;
        let justCast = false;
        let csForce = 0;
        const seen = {};
        const bad = {};
        const label = `${pretty(c.name)} #${c.id}`;
        const pace = PACE[cfg.speed] || 1000;

        state.target = { name: `${pretty(c.name)} (#${c.id})`, wave: `${w.name} W${w.wave}`, limit, dmg: total };
        paint();

        while (true) {
            halt();
            const room = limit - total;
            if (room <= 0) return 'done';

            const csOnly = classOnlyOn() && !state.run.csOff;
            const csSk = csOnly ? chosenClassSkill(cfg.classSkill) : null;
            const needSt = csOnly ? Math.max(csSk ? csSk.cost : 0, csForce) : 1;

            let pick = SLASHES[SLASHES.length - 1];
            if (!cfg.smart) {
                pick = SLASHES.find(s => s[0] <= cfg.bigSlash && !bad[s[0]] && (stamina === null || stamina >= s[0]))
                    || SLASHES[SLASHES.length - 1];
            } else if (perSt > 0) {
                const afford = room / perSt;
                pick = SLASHES.find(s => s[0] <= cfg.bigSlash && !bad[s[0]]
                    && (seen[s[0]] ? s[0] <= afford : s[0] * 2 <= afford || s[0] === 1)
                    && (stamina === null || stamina >= s[0])) || SLASHES[SLASHES.length - 1];
            }
            if (probe) {
                pick = SLASHES[SLASHES.length - 1];
                probe = false;
            }

            if (stamina !== null && stamina < needSt && cfg.lootFirst) {
                setAct(label, 'Out of stamina. Checking downed monsters to loot…');
                if (await lootForStamina(activeWaves, uid)) {
                    stamina = null;
                    probe = true;
                    await nap(600);
                    continue;
                }
            }
            if (stamina !== null && stamina < needSt) {
                setAct(label, 'Out of stamina. Drinking stamina potion…');
                if (!(await takeStaminaPotion())) {
                    throw new Needs(state.run.potions >= cfg.maxPotions
                        ? `Out of stamina and potion budget (${cfg.maxPotions}) is used up. Raise it in Options or Reset Tracker.`
                        : 'Out of stamina and no stamina potion could be drunk.');
                }
                stamina = null;
                continue;
            }

            if (csOnly) {
                csForce = 0;
                const cr = await castClass(c.id, uid, label, `/battle.php?id=${c.id}`, true);
                if (!cr) {
                    if (state.run.csOff) throw new Needs('Class skill only: class skill could not be cast (check log).');
                    await nap(pace);
                    continue;
                }
                if (cr.dead) return 'dead';
                if (cr.died) {
                    if (++heals > 8) throw new Needs('You keep dying in this fight.');
                    await heal(uid);
                    continue;
                }
                if (cr.noStamina) { stamina = 0; csForce = 1; continue; }
                if (cr.total !== null && cr.total > total) {
                    const gainCs = cr.total - total;
                    state.run.dmg += gainCs;
                    state.run.hits++;
                    const mtCs = getMonsterTrack(c.name);
                    if (mtCs) { mtCs.hits++; mtCs.dmg += gainCs; }
                    saveRunStats();
                    emitTrackerEvent('damage');
                    total = cr.total;
                    state.target.dmg = total;
                    zero = 0;
                } else if (++zero >= 5) {
                    say(`${label}: five class skill casts did no damage, skipping.`, 'e');
                    return 'stuck';
                }
                if (cr.stamina !== null) stamina = cr.stamina;
                setAct(label, `${short(total)} / ${short(limit)} · ${csSk ? csSk.name : 'Class skill'}`);
                if (cr.hp0) await heal(uid);
                if (cr.targetHp !== null && cr.targetHp <= 0) return 'dead';
                if (total >= limit) return 'done';
                await nap(pace);
                continue;
            }

            if (pick[0] === 1000 && cfg.classSkill && !justCast && !state.run.csOff) {
                const sk0 = chosenClassSkill(cfg.classSkill);
                if (!sk0 || stamina === null || stamina >= pick[0] + sk0.cost) {
                    const cr = await castClass(c.id, uid, label, `/battle.php?id=${c.id}`, false);
                    if (cr) {
                        if (cr.dead) return 'dead';
                        if (cr.died) {
                            if (++heals > 8) throw new Needs('You keep dying in this fight.');
                            await heal(uid);
                            continue;
                        }
                        justCast = true;
                        if (cr.total !== null && cr.total > total) {
                            const gainPre = cr.total - total;
                            state.run.dmg += gainPre;
                            state.run.hits++;
                            const mtPre = getMonsterTrack(c.name);
                            if (mtPre) { mtPre.hits++; mtPre.dmg += gainPre; }
                            saveRunStats();
                            emitTrackerEvent('damage');
                            total = cr.total;
                            state.target.dmg = total;
                        }
                        if (cr.stamina !== null) stamina = cr.stamina;
                        if (cr.hp0) await heal(uid);
                        if (cr.targetHp !== null && cr.targetHp <= 0) return 'dead';
                        if (total >= limit) return 'done';
                        await nap(pace);
                        continue;
                    }
                }
            }

            const r = await swing(c.id, pick, uid);
            justCast = false;
            if (r.low.includes('slow down')) {
                if (++slow > 20) throw new Needs('Server keeps saying "slow down". Switch Pace to Careful.');
                setAct(label, 'Server asked to slow down. Backing off…');
                await nap(1000 + slow * 200);
                continue;
            }
            slow = 0;
            if (r.low.includes('already dead')) return 'dead';
            if (r.low.includes('you are dead')) {
                if (++heals > 8) throw new Needs('You keep dying in this fight.');
                await heal(uid);
                continue;
            }
            if (!r.ok || r.total === null) {
                if (/stamina|energy|exhaust|too tired/.test(r.low)) { stamina = 0; continue; }
                if (/join/.test(r.low) && !rejoined) {
                    rejoined = true;
                    await postForm('/user_join_battle.php', { monster_id: c.id, user_id: uid });
                    await nap(500);
                    continue;
                }
                if (pick[0] > 1) {
                    bad[pick[0]] = true;
                    say(`${label}: ${pick[2]} refused (${r.msg.slice(0, 60)}). Falling back.`, 'e');
                    continue;
                }
                say(`${label}: attack refused (${r.msg.slice(0, 80) || 'unknown'})`, 'e');
                return 'refused';
            }

            const gain = r.total - total;
            if (gain > 0) {
                perSt = Math.max(perSt, gain / pick[0]);
                seen[pick[0]] = true;
                zero = 0;
                state.run.dmg += gain;
                const mt = getMonsterTrack(c.name);
                if (mt) { mt.hits++; mt.dmg += gain; }
            } else if (++zero >= 5) {
                say(`${label}: five swings in a row did 0 damage, skipping.`, 'e');
                return 'stuck';
            }

            state.run.hits++;
            saveRunStats();
            emitTrackerEvent('damage');
            total = r.total;
            if (r.stamina !== null) stamina = r.stamina;
            state.target.dmg = total;
            setAct(label, `${short(total)} / ${short(limit)} · ${pick[2]}${cfg.smart ? ' (Smart)' : ''}`);
            if (r.hp0) await heal(uid);
            if (r.targetHp !== null && r.targetHp <= 0) return 'dead';
            if (total >= limit) return 'done';
            await nap(pace);
        }
    }

    async function runLoop() {
        const uid = await findUid();
        if (!uid) throw new Needs('Player ID not found. Enter it in Options -> Player ID, or reload while signed in.');

        if (!getActiveWaves().length) {
            throw new Needs('No regular monster has a damage limit yet. Open the Targets tab and set a limit (e.g. 50m).');
        }

        const skipUntil = new Map();
        while (true) {
            halt();
            const orderedWaves = getActiveWaves();
            if (!orderedWaves.length) {
                throw new Needs('No enabled wave has a damage limit. Enable a wave or set a limit in Targets.');
            }
            let worked = 0;
            await hideDead(true);

            for (let i = 0; ; i++) {
                halt();
                const currentOrdered = getActiveWaves();
                if (!currentOrdered.length || i >= currentOrdered.length) break;
                const w = currentOrdered[i];

                setAct(`Scanning #${i + 1} ${w.name} (W${w.wave})…`, '', 'running');
                let list;
                try {
                    list = await readWave(w);
                } catch (e) {
                    say(`${w.name}: ${e.message}`, 'e');
                    continue;
                }

                const todo = list
                    .filter(x => x.alive && limitOf(x.name) > 0 && x.dmg < limitOf(x.name) && !(skipUntil.get(x.id) > Date.now()))
                    .sort((a, b) => (b.joined ? 1 : 0) - (a.joined ? 1 : 0));

                let foughtHere = false;
                for (const c of todo) {
                    halt();
                    const limit = limitOf(c.name);
                    setAct(pretty(c.name), c.joined ? 'Continuing battle…' : 'Joining battle…', 'running');
                    state.target = { name: `${pretty(c.name)} (#${c.id})`, wave: `#${i + 1} ${w.name} W${w.wave}`, limit, dmg: c.dmg };
                    paint();

                    if (!c.joined) {
                        const joinRes = await postForm('/user_join_battle.php', { monster_id: c.id, user_id: uid });
                        if (/error/i.test(joinRes) && !/already/i.test(joinRes)) {
                            say(`Could not join ${pretty(c.name)} (#${c.id}); skipping 5 min.`, 'e');
                            skipUntil.set(c.id, Date.now() + 300000);
                            continue;
                        }
                        await nap(450);
                    }

                    const res = await fightMonster(w, c, limit, uid, currentOrdered);
                    const mtRes = getMonsterTrack(c.name);
                    if (res === 'done') {
                        state.run.cleared++;
                        if (mtRes) mtRes.done++;
                        saveRunStats();
                        worked++;
                        foughtHere = true;
                        say(`${pretty(c.name)} (#${c.id}): limit reached (${short(limit)}).`, 'g');
                    } else if (res === 'dead') {
                        state.run.kills++;
                        if (mtRes) mtRes.kills++;
                        saveRunStats();
                        worked++;
                        foughtHere = true;
                        say(`${pretty(c.name)} (#${c.id}): killed!`, 'g');
                    } else {
                        say(`${pretty(c.name)} (#${c.id}): ${res}.`);
                        skipUntil.set(c.id, Date.now() + 300000);
                    }
                    paint();
                }

                // Restart from #1 preference wave whenever monsters were cleared in this wave
                if (foughtHere) {
                    i = -1;
                    continue;
                }
            }

            const finalWaves = getActiveWaves();
            if (cfg.loot && !cfg.keepLoot) {
                setAct('Looting downed monsters…', '', 'running');
                await lootDownedWaves(finalWaves, uid);
            }

            if (worked) continue;
            state.target = null;

            if (cfg.whenDone === 'stop') {
                setAct('All done', 'Every matching regular monster reached its limit.', 'done');
                say('All targets are at their damage limit.', 'g');
                return;
            }
            setAct('Watching waves', 'All living targets are at their limit. Rechecking in 60s…', 'waiting');
            await nap(60000);
        }
    }

    let isUnloading = false;
    window.addEventListener('beforeunload', () => { isUnloading = true; });

    async function startFarm(isResume = false, opts = {}) {
        if (state.on) return;
        state.on = true;
        state.stopReq = false;
        state.status = 'running';
        state.act = isResume ? 'Resuming farm…' : 'Starting farm…';
        state.sub = 'Preparing battle loop…';
        state.target = null;
        state.run.csOff = false;
        tryAcquireLease(LOCAL_FARM_LOCK_KEY, TAB_FARM_TTL_MS, true);
        const hideBefore = getCookie('hide_dead_monsters');
        say(isResume ? 'Resumed Auto Monster Farm after page load.' : 'Auto Monster Farm started.');
        paint();

        try {
            if (isCloudConfigured() && !opts.alreadyClaimed) {
                await claimCloudControl();
            }
            if (!(await gameAF.pause(say))) {
                throw new Needs("Turn off the game's built-in Auto Farm first, then press Start.");
            }
            await runLoop();
            setWanted(false);
        } catch (e) {
            if (isUnloading) return;
            setWanted(false);
            if (e instanceof Halt) {
                state.status = 'stopped';
                setAct('Stopped', `${state.run.cleared} finished · ${state.run.kills} kills · ${short(state.run.dmg)} damage.`);
                say('Stopped.');
            } else {
                state.status = 'error';
                setAct('Stopped: needs you', e.message || String(e));
                say(e.message || String(e), 'e');
            }
        } finally {
            if (!isUnloading) {
                setCookie('hide_dead_monsters', hideBefore === null ? '1' : hideBefore);
                await gameAF.restore(say);
            }
            state.on = false;
            state.stopReq = false;
            state.target = null;
            releaseLease(LOCAL_FARM_LOCK_KEY);
            if (!isUnloading && isCloudConfigured()) {
                await releaseCloudControl();
                if (switchPendingTarget) {
                    const nextDev = switchPendingTarget;
                    switchPendingTarget = null;
                    const res = await sendRemoteDeviceCommand('start', nextDev);
                    if (res.ok) say(`Switched farm to ${nextDev.name}.`, 'g');
                    else say(`Could not start on ${nextDev.name}: ${res.error || 'error'}`, 'e');
                }
            } else {
                switchPendingTarget = null;
            }
            paint();
        }
    }

    let lockPending = false;
    async function launchFarm(isResume = false, opts = {}) {
        if (state.on || lockPending) return;
        if (isAnotherTabFarmingLocally()) {
            setAct('Running in another tab', 'Only one tab per device can farm at once.', 'waiting');
            paint();
            return;
        }
        if (isCloudConfigured() && !opts.skipRemoteCheck && !opts.skipTakeoverWait) {
            lockPending = true;
            setAct(isResume ? 'Checking sync…' : 'Syncing…', 'Checking remote device status…', 'waiting');
            await syncCloud({ pushLocal: false, immediate: true, skipStopCheck: true });
            lockPending = false;
            if (!isWanted() || state.on) {
                if (!state.on) setAct('Stopped', '', 'stopped');
                return;
            }
            const remoteOwner = getRemoteOwnerInfo();
            if (remoteOwner) {
                setWanted(false);
                setAct(`Already running on ${remoteOwner.name}`, `Use "Stop ${remoteOwner.name}, Sync & Start Here" below to switch.`, 'remote_active');
                say(isResume ? `Auto-resume paused: already running on ${remoteOwner.name}.` : `Already running on ${remoteOwner.name}.`, 'e');
                return;
            }
        }
        const runLocked = async () => {
            if (!tryAcquireLease(LOCAL_FARM_LOCK_KEY, TAB_FARM_TTL_MS, false)) {
                setAct('Running in another tab', 'Another tab already holds the farm lock.', 'waiting');
                return;
            }
            try {
                if (!isWanted() || state.on) {
                    if (!state.on) setAct('Stopped', '', 'stopped');
                    return;
                }
                await startFarm(isResume, opts);
            } finally {
                releaseLease(LOCAL_FARM_LOCK_KEY);
            }
        };

        if (navigator.locks?.request) {
            lockPending = true;
            setAct(isResume ? 'Resuming…' : 'Starting…', 'Acquiring tab lock…', 'waiting');
            navigator.locks.request('ds_olympus_farm_lock', async () => {
                lockPending = false;
                if (!isWanted() || state.on) {
                    if (!state.on) setAct('Stopped', '', 'stopped');
                    return;
                }
                await runLocked();
            }).catch(() => {
                lockPending = false;
                runLocked();
            });
        } else {
            runLocked();
        }
    }

    R('go').addEventListener('click', () => {
        if (state.on) {
            switchPendingTarget = null;
            setWanted(false);
            state.stopReq = true;
            say('Stopping after current action…');
            paint();
        } else if (isWanted()) {
            switchPendingTarget = null;
            setWanted(false);
            setAct('Stopped', 'Cancelled auto-resume.', 'stopped');
            say('Stopped.');
        } else {
            setWanted(true);
            launchFarm(false);
        }
    });

    deferBootLevelCheck = isCloudConfigured();
    readResourcesFromDoc(document);
    renderLog();
    paint();
    applySavedPosition();
    if (!liveRes.hasDomHpMana || liveRes.hpCur === null) {
        refreshResources(false);
    }
    setInterval(() => {
        if (!isOpen || activeTab !== 'fight') return;
        const resInfo = readResourcesFromDoc(document);
        if (resInfo && resInfo.changed) paint();
        else if (!state.on && !getRemoteOwnerInfo()) refreshResources(false);
    }, 2000);
    if (isCloudConfigured() && tryAcquireLease(CLOUD_POLLER_KEY, TAB_POLLER_TTL_MS, isWanted())) {
        lastCloudPollAt = Date.now();
        syncCloud({ pushLocal: false }).finally(() => {
            deferBootLevelCheck = false;
            if (liveRes.level) handleObservedLevel(liveRes.level);
        });
    } else if (deferBootLevelCheck) {
        setTimeout(() => {
            deferBootLevelCheck = false;
            if (liveRes.level) handleObservedLevel(liveRes.level);
        }, 2500);
    }

    if (!catalogMeta.lastScanAt || Date.now() - catalogMeta.lastScanAt > 600000) {
        setTimeout(() => { discoverGameWaves({ silent: true }); }, 700);
    }

    if (isWanted()) {
        setTimeout(() => {
            if (isWanted() && !state.on) launchFarm(true);
        }, 400);
    }
})();
