// usage.js — study time (round 39): how long a signed-in learner actively studies, per day and per tab and mode,
// shown in the Account panel at the top of every tab. Kanji Match (match/) doesn't load this file, so it never counts.
//   NLUsageCore: pure (day and week keys, folding, adding, stats rows, tick credit, write cadence, the cloud list,
//                the time format); Node-testable (module.exports).
//   NLUsage:     the UI and the timer, attached only in a page. app.js calls NLUsage.init(...) at the end of initApp().
// A moment counts only when: signed in (Endless.account().user), "Track my study time" ticked (localStorage
// nlUsageOn !== '0', per device, on by default), the page visible and focused, a study session running (app.js
// NLUsageMode() returns '<tab>:<mode>') and the last key / click / tap / input at most IDLE_MS ago.
// Storage: localStorage nlUsage_<uid> = { v: 1, days: { 'YYYY-MM-DD': { '<tab>:<mode>': seconds } }, old: {...},
//   sentTotal, sentAt, wipedSeen, pendingWipe, writes: { day, n } } (read-add-write on every store, so two open tabs add up).
// Cloud (cloud_firebase.js usage(uid)): one doc per device users/{uid}/usage/<deviceId> = { v: 1, mt, d: JSON string },
//   written only by that device (full overwrite), plus users/{uid}/usage/wiped = { v: 1, mt } after "Delete my study time".
//   Few writes: on load / sign-in when anything is unsent; on hidden (>= 10 min apart) or session end (>= 5 min apart)
//   with >= 60 s unsent; at most 30 a day. One list() per load (+ on opening the panel after 10 min). No rules deployed
//   (permission-denied): counting goes on locally, no further usage cloud call until the next load.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api.core;
    else { root.NLUsageCore = api.core; root.NLUsage = api.ui(root); }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const TICK_MS = 5000, IDLE_MS = 60000, MAX_GAP = 15000;
    const KEEP_DAYS = 400, SHORT_DAYS = 120, MAX_D = 190000;
    const MIN_UNSENT = 60, HIDE_GAP = 10 * 60000, END_GAP = 5 * 60000, MAX_WRITES = 30, READ_GAP = 10 * 60000;
    const STATS_EVERY = 30000;

    // ---- days (the device's local date)
    const pad = n => String(n).padStart(2, '0');
    function dayKey(ms) { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
    function keyDate(key) { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); }
    function addDays(key, n) { const d = keyDate(key); d.setDate(d.getDate() + n); return dayKey(d.getTime()); }
    // Monday of the local week that holds ms
    function weekStartKey(ms) { const d = new Date(ms); const back = (d.getDay() + 6) % 7; return addDays(dayKey(ms), -back); }

    // ---- records
    const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
    const cleanMap = m => {
        const out = {};
        if (isObj(m)) for (const [k, v] of Object.entries(m)) if (typeof v === 'number' && isFinite(v) && v > 0) out[k] = Math.round(v);
        return out;
    };
    function cleanData(x) {
        const days = {};
        if (isObj(x && x.days)) for (const [d, m] of Object.entries(x.days)) {
            if (!/^\d{4}-\d\d-\d\d$/.test(d)) continue;
            const c = cleanMap(m);
            if (Object.keys(c).length) days[d] = c;
        }
        return { days, old: cleanMap(x && x.old) };
    }
    function emptyRec() { return { v: 1, days: {}, old: {}, sentTotal: 0, sentAt: 0, wipedSeen: 0, pendingWipe: 0, writes: { day: '', n: 0 } }; }
    function readRec(str) {
        let x = null;
        try { x = str ? JSON.parse(str) : null; } catch (e) { x = null; }
        const r = emptyRec();
        if (!isObj(x) || x.v !== 1) return r;
        Object.assign(r, cleanData(x));
        for (const k of ['sentTotal', 'sentAt', 'wipedSeen', 'pendingWipe']) if (typeof x[k] === 'number' && isFinite(x[k])) r[k] = x[k];
        if (isObj(x.writes) && typeof x.writes.day === 'string' && typeof x.writes.n === 'number') r.writes = { day: x.writes.day, n: x.writes.n };
        return r;
    }
    function addSecs(rec, day, key, secs) {
        if (!(secs > 0)) return rec;
        const m = rec.days[day] || (rec.days[day] = {});
        m[key] = (m[key] || 0) + secs;
        return rec;
    }
    function total(data) {
        let t = 0;
        for (const m of Object.values(data.days || {})) for (const v of Object.values(m)) t += v;
        for (const v of Object.values(data.old || {})) t += v;
        return t;
    }
    // Days older than KEEP_DAYS fold into old (totals per key); if the JSON would pass MAX_D, fold older than SHORT_DAYS
    function fold(data, today) {
        const step = keep => {
            const cut = addDays(today, -keep), days = {}, old = Object.assign({}, data.old);
            for (const [d, m] of Object.entries(data.days)) {
                if (d < cut) for (const [k, v] of Object.entries(m)) old[k] = (old[k] || 0) + v;
                else days[d] = Object.assign({}, m);
            }
            return { days, old };
        };
        let out = step(KEEP_DAYS);
        if (JSON.stringify(out).length > MAX_D) out = step(SHORT_DAYS);
        return out;
    }
    function docData(rec, today, now) { return { v: 1, mt: Math.round(now), d: JSON.stringify(fold(rec, today)) }; }
    function parseDoc(data) {
        if (!isObj(data) || data.v !== 1 || typeof data.mt !== 'number' || typeof data.d !== 'string') return null;
        let x; try { x = JSON.parse(data.d); } catch (e) { return null; }
        return Object.assign({ mt: data.mt }, cleanData(x));
    }
    const DEVICE_RE = /^[A-Za-z0-9]{16}$/;
    function newDeviceId(rand) {
        const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let s = '';
        for (let i = 0; i < 16; i++) s += A[Math.floor(rand() * 62) % 62];
        return s;
    }

    // ---- the cloud list: [{ id, data }] -> what this device does with it
    // wiped.mt > rec.wipedSeen: "Delete my study time" ran on another device -> this device clears its local study time.
    // Other devices' docs written before the newest wipe this device knows are stale and left out of the stats.
    function applyList(rec, docs, deviceId) {
        let wipedMt = 0, own = false;
        for (const x of docs) {
            if (x.id === 'wiped' && x.data && typeof x.data.mt === 'number') wipedMt = Math.max(wipedMt, x.data.mt);
            if (x.id === deviceId) own = true;
        }
        let cleared = false;
        if (wipedMt > rec.wipedSeen) {
            rec.days = {}; rec.old = {}; rec.sentTotal = 0; rec.wipedSeen = wipedMt;
            cleared = true;
        }
        const others = {};
        for (const x of docs) {
            if (x.id === 'wiped' || x.id === deviceId || !DEVICE_RE.test(x.id)) continue;
            const p = parseDoc(x.data);
            if (p && p.mt > rec.wipedSeen) others[x.id] = p;
        }
        return { rec, others, cleared, ownDoc: own, wipedMt };
    }

    // ---- stats: this device's local data + the other devices' cached docs
    function stats(local, others, now) {
        const today = dayKey(now), week = weekStartKey(now);
        const out = { today: {}, week: {}, all: {} };
        const add = (m, k, v) => { m[k] = (m[k] || 0) + v; };
        for (const src of [local].concat(others || [])) {
            for (const [d, m] of Object.entries(src.days || {})) for (const [k, v] of Object.entries(m)) {
                add(out.all, k, v);
                if (d >= week && d <= today) add(out.week, k, v);
                if (d === today) add(out.today, k, v);
            }
            for (const [k, v] of Object.entries(src.old || {})) add(out.all, k, v);
        }
        return out;
    }
    const sum = m => Object.values(m).reduce((a, b) => a + b, 0);
    // Rows for the table: Total, then each tab with time (tab order from labels), its modes indented below.
    // labels = { tabs: [[id, label], ...], modes: { '<tab>:<mode>': label } }
    function rows(st, labels) {
        const tabsOrder = (labels && labels.tabs) || [], modes = (labels && labels.modes) || {};
        const out = [{ kind: 'total', label: 'Total', today: sum(st.today), week: sum(st.week), all: sum(st.all) }];
        const keys = Object.keys(st.all).filter(k => st.all[k] > 0);
        const tabOf = k => k.split(':')[0];
        const tabIds = tabsOrder.map(t => t[0]);
        for (const t of [...new Set(keys.map(tabOf))]) if (!tabIds.includes(t)) tabIds.push(t);
        const modeOrder = Object.keys(modes);
        for (const t of tabIds) {
            const mk = keys.filter(k => tabOf(k) === t);
            if (!mk.length) continue;
            const pick = m => mk.reduce((a, k) => a + (m[k] || 0), 0);
            const tl = (tabsOrder.find(x => x[0] === t) || [t, t])[1];
            out.push({ kind: 'tab', key: t, label: tl, today: pick(st.today), week: pick(st.week), all: pick(st.all) });
            mk.sort((a, b) => {
                const ia = modeOrder.indexOf(a), ib = modeOrder.indexOf(b);
                return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib) || (a < b ? -1 : a > b ? 1 : 0);
            });
            for (const k of mk) out.push({ kind: 'mode', key: k, label: modes[k] || k.slice(t.length + 1),
                                           today: st.today[k] || 0, week: st.week[k] || 0, all: st.all[k] || 0 });
        }
        return out;
    }
    // "0 min" under 30 s, "N min" under an hour, "h:mm" from an hour
    function fmt(sec) {
        const m = Math.round((sec || 0) / 60);
        if (m < 60) return `${m} min`;
        return `${Math.floor(m / 60)}:${pad(m % 60)}`;
    }

    // ---- one tick: how many ms it credits.
    // c = { now, prev (the previous tick), lastInput, wasActive (the previous tick credited), ok (signed in, on, visible,
    // focused and a session running, all at this tick) }. A tick gap > MAX_GAP (sleep, a throttled timer) credits 0;
    // time after lastInput + IDLE_MS isn't credited; after a tick that didn't credit, time starts at the newest input.
    function tickCredit(c) {
        if (!c.ok) return 0;
        const elapsed = c.now - c.prev;
        if (!(elapsed > 0) || elapsed > MAX_GAP) return 0;
        const end = Math.min(c.now, c.lastInput + IDLE_MS);
        const start = c.wasActive ? c.prev : Math.max(c.prev, c.lastInput);
        return Math.max(0, Math.min(end - start, TICK_MS));
    }

    // ---- when to write this device's doc. s = { unsent (s), lastWriteAt, writes: { day, n }, today, pausedUntil, blocked }
    // reason: 'load' (page load / sign-in), 'hidden' (the page was hidden), 'end' (a session ended)
    function writeDue(s, reason, now) {
        if (s.blocked || (s.pausedUntil && now < s.pausedUntil)) return false;
        if (s.writes && s.writes.day === s.today && s.writes.n >= MAX_WRITES) return false;
        if (reason === 'load') return s.unsent > 0;
        if (s.unsent < MIN_UNSENT) return false;
        const since = now - (s.lastWriteAt || 0);
        if (reason === 'hidden') return since >= HIDE_GAP;
        if (reason === 'end') return since >= END_GAP;
        return false;
    }
    const errCode = e => String((e && e.code) || (e && e.message) || e || '');

    const core = { TICK_MS, IDLE_MS, MAX_GAP, KEEP_DAYS, SHORT_DAYS, MAX_D, MIN_UNSENT, HIDE_GAP, END_GAP, MAX_WRITES, READ_GAP,
                   dayKey, addDays, weekStartKey, emptyRec, readRec, addSecs, total, fold, docData, parseDoc, newDeviceId,
                   DEVICE_RE, applyList, stats, rows, fmt, tickCredit, writeDue, errCode };

    // =================================================================================================== UI
    function ui(root) {
        const doc = root.document;
        const $ = id => doc.getElementById(id);
        const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const LS = () => { try { return root.localStorage; } catch (e) { return null; } };
        const lsGet = k => { try { const s = LS(); return s ? s.getItem(k) : null; } catch (e) { return null; } };
        const lsSet = (k, v) => { try { const s = LS(); if (s) s.setItem(k, v); } catch (e) { /* private mode / full */ } };

        const api = {};
        api._now = () => Date.now();
        api._env = { hidden: () => !!doc.hidden, focus: () => (typeof doc.hasFocus === 'function' ? doc.hasFocus() : true) };
        const now = () => api._now();

        let O = null;                       // init options: mode, labels, endless, cloud, sync
        let uid = '', email = '';
        let timer = null, statsTimer = null, manual = false;
        let lastTick = 0, wasActive = false, lastInput = -Infinity, prevMode = null;
        let pending = {};                   // key -> ms not yet stored as whole seconds
        let blocked = false, pausedUntil = 0, cloudState = 'idle', statusMsg = '', lastReadAt = 0;
        let reading = null, writing = null;
        const counts = { reads: 0, writes: 0, dels: 0 };

        const recKey = () => 'nlUsage_' + uid, othersKey = () => 'nlUsageOthers_' + uid;
        const loadRec = () => readRec(lsGet(recKey()));
        const saveRec = r => lsSet(recKey(), JSON.stringify(r));
        function loadOthers() {
            try { const x = JSON.parse(lsGet(othersKey()) || '{}'); return isObj(x) ? x : {}; } catch (e) { return {}; }
        }
        const saveOthers = o => lsSet(othersKey(), JSON.stringify(o));
        const isOn = () => lsGet('nlUsageOn') !== '0';
        function deviceId() {
            let id = lsGet('nlUsageDevice');
            if (!id || !DEVICE_RE.test(id)) {
                const rand = () => { try { const a = new Uint32Array(1); root.crypto.getRandomValues(a); return a[0] / 4294967296; } catch (e) { return Math.random(); } };
                id = newDeviceId(rand);
                lsSet('nlUsageDevice', id);
            }
            return id;
        }
        function adapter() {
            if (!uid || !O || !O.cloud || typeof O.cloud.usage !== 'function') return null;
            try { return O.cloud.usage(uid); } catch (e) { return null; }
        }
        const cloudOk = () => !blocked && !(pausedUntil && now() < pausedUntil);

        // ---------- counting
        function noteInput() { lastInput = now(); }
        function flushPending() {
            if (!uid) { pending = {}; return; }
            const add = {};
            for (const [k, ms] of Object.entries(pending)) {
                const whole = Math.floor(ms / 1000);
                if (whole > 0) { add[k] = whole; pending[k] = ms - whole * 1000; }
            }
            if (!Object.keys(add).length) return;
            const r = loadRec(), day = dayKey(now());
            for (const [k, s] of Object.entries(add)) addSecs(r, day, k, s);
            saveRec(r);
        }
        function tick() {
            const t = now(), prev = lastTick;
            lastTick = t;
            if (!uid || !isOn()) { wasActive = false; prevMode = null; return; }
            let mode = null;
            try { mode = O && O.mode ? O.mode() : null; } catch (e) { mode = null; }
            const ok = !!mode && !api._env.hidden() && api._env.focus();
            const credit = tickCredit({ now: t, prev, lastInput, wasActive, ok });
            wasActive = credit > 0;
            if (credit > 0) { pending[mode] = (pending[mode] || 0) + credit; flushPending(); }
            if (prevMode && !mode) { flushPending(); maybeWrite('end'); }
            prevMode = mode;
            renderSummary();
        }
        function startTimer() {
            if (timer || manual || !uid || !isOn()) return;
            lastTick = now(); wasActive = false;
            timer = root.setInterval(tick, TICK_MS);
        }
        function stopTimer() { if (timer) { root.clearInterval(timer); timer = null; } }

        // ---------- cloud
        function failed(e) {
            const code = errCode(e);
            console.warn('Study time: cloud call failed', code);
            if (/permission-denied/.test(code)) { blocked = true; cloudState = 'blocked'; }
            else if (/resource-exhausted/.test(code)) {
                pausedUntil = O && O.sync && O.sync.nextPacificMidnight ? O.sync.nextPacificMidnight(now()) : now() + 86400000;
                cloudState = 'quota';
            } else cloudState = 'offline';
        }
        function maybeWrite(reason) {
            if (!uid || !isOn() || writing) return Promise.resolve(false);
            const A = adapter(); if (!A) return Promise.resolve(false);
            const r = loadRec(), t = now(), today = dayKey(t);
            const unsent = Math.max(0, total(r) - r.sentTotal);
            const due = writeDue({ unsent, lastWriteAt: r.sentAt, writes: r.writes, today, pausedUntil, blocked }, reason, t);
            if (!due) return Promise.resolve(false);
            return doWrite(A, r, t);
        }
        function doWrite(A, r, t) {
            const today = dayKey(t), id = deviceId();
            const folded = fold(r, today);
            r.days = folded.days; r.old = folded.old;
            r.writes = r.writes.day === today ? { day: today, n: r.writes.n + 1 } : { day: today, n: 1 };
            saveRec(r);
            const data = docData(r, today, t), sentTotal = total(r);
            counts.writes++;
            writing = Promise.resolve().then(() => A.set(id, data)).then(() => {
                const r2 = loadRec();
                r2.sentTotal = sentTotal; r2.sentAt = t;
                saveRec(r2);
                cloudState = 'ok';
                return true;
            }, e => { failed(e); return false; }).finally(() => { writing = null; renderStatus(); });
            return writing;
        }
        // Read the list (once per load after sign-in; again on opening the panel after READ_GAP), then a load write
        function cloudLoad(withWrite) {
            if (reading) return reading;
            const A = adapter();
            if (!A) { cloudState = 'local'; renderStatus(); return Promise.resolve(); }
            if (!cloudOk()) { renderStatus(); return Promise.resolve(); }
            const forUid = uid;
            counts.reads++;
            reading = Promise.resolve().then(() => A.list()).then(async docs => {
                if (uid !== forUid) return;
                lastReadAt = now();
                const id = deviceId();
                const res = applyList(loadRec(), docs || [], id);
                let r = res.rec;
                if (res.cleared) { pending = {}; saveRec(r); if (res.ownDoc) { counts.dels++; await A.del(id); } }
                if (r.pendingWipe) {                      // a Delete that couldn't reach the cloud earlier
                    for (const x of docs || []) if (x.id !== 'wiped') { counts.dels++; await A.del(x.id); }
                    counts.writes++;
                    await A.set('wiped', { v: 1, mt: Math.round(r.pendingWipe) });
                    r = loadRec(); r.pendingWipe = 0; r.sentTotal = 0; saveRec(r);
                    saveOthers({});
                    statusMsg = 'Your study time was deleted from the cloud too.';
                } else saveOthers(res.others);
                cloudState = 'ok';
                if (withWrite) await maybeWrite('load');
            }).catch(failed).finally(() => { reading = null; renderStats(); renderStatus(); renderSummary(); });
            return reading;
        }

        // ---------- account
        function accountChanged(a) {
            const u = a && a.user;
            const newUid = u ? u.uid : '';
            email = u ? (u.email || '') : '';
            if (newUid !== uid) {
                flushPending(); stopTimer();
                uid = newUid; pending = {}; prevMode = null; wasActive = false; lastReadAt = 0; statusMsg = '';
                cloudState = 'idle';
                if (uid) { startTimer(); cloudLoad(true); }
            }
            renderAll(a);
        }

        // ---------- delete
        function deleteAll() {
            if (!uid) return Promise.resolve();
            if (!root.confirm('Delete your study time from this device and the cloud? Endless progress isn\'t affected.')) return Promise.resolve();
            const t = now();
            const r = loadRec();
            r.days = {}; r.old = {}; r.sentTotal = 0; r.wipedSeen = t; r.pendingWipe = t;
            saveRec(r); saveOthers({}); pending = {};
            const A = adapter();
            const local = () => { statusMsg = 'Deleted on this device; the cloud copy will be deleted when you\'re online'; };
            if (!A || !cloudOk()) { local(); renderAll(); return Promise.resolve(); }
            counts.reads++;
            return Promise.resolve().then(() => A.list()).then(async docs => {
                for (const x of docs || []) if (x.id !== 'wiped') { counts.dels++; await A.del(x.id); }
                counts.writes++;
                await A.set('wiped', { v: 1, mt: Math.round(t) });
                const r2 = loadRec(); r2.pendingWipe = 0; saveRec(r2);
                statusMsg = 'Your study time was deleted.';
                cloudState = 'ok';
            }).catch(e => { failed(e); local(); }).finally(renderAll);
        }

        // ---------- rendering
        function account() { return O && O.endless && O.endless.account ? O.endless.account() : { user: null, available: false }; }
        function currentStats() {
            if (!uid) return null;
            const others = Object.values(loadOthers());
            return stats(loadRec(), others, now());
        }
        function renderSummary() {
            const s = $('account-summary'); if (!s) return;
            let text = 'Account (optional): sign in';
            if (uid) {
                text = 'Account · ' + (email || 'signed in');
                if (isOn()) { const st = currentStats(); text += ' · today ' + fmt(st ? sum(st.today) : 0); }
            } else if (!account().available && O) text = 'Account (optional)';
            if (s.textContent !== text) s.textContent = text;
        }
        function renderStats() {
            const box = $('usage-stats'); if (!box) return;
            const st = currentStats();
            if (!st) { box.innerHTML = ''; return; }
            const rs = rows(st, O && O.labels);
            box.innerHTML = '<table class="usage-table"><thead><tr><th></th><th>Today</th><th>This week</th><th>All time</th></tr></thead><tbody>' +
                rs.map(x => `<tr class="usage-row usage-${x.kind}" data-key="${esc(x.key || 'total')}"><th scope="row">${esc(x.label)}</th>` +
                    `<td>${fmt(x.today)}</td><td>${fmt(x.week)}</td><td>${fmt(x.all)}</td></tr>`).join('') + '</tbody></table>';
        }
        function renderStatus() {
            const el = $('usage-status'); if (!el) return;
            let text;
            if (!isOn()) text = 'Tracking is off on this device.';
            else if (cloudState === 'blocked') text = 'Saved on this device (cloud copy not available yet)';
            else if (cloudState === 'quota') text = 'Saved on this device (cloud paused until tomorrow: free daily limit)';
            else if (cloudState === 'offline') text = 'Saved on this device (offline; the cloud copy will be updated later)';
            else if (cloudState === 'local') text = 'Saved on this device';
            else text = 'Saved on this device and in the cloud';
            if (statusMsg) text = statusMsg + ' · ' + text;
            el.textContent = text;
        }
        function renderAll(a) {
            a = a || account();
            const has = id => !!$(id);
            if (!has('account-panel')) return;
            const available = !!(a && a.available);
            $('account-unavailable').classList.toggle('hidden', available || !O);
            $('account-out').classList.toggle('hidden', !!uid || !available);
            $('account-in').classList.toggle('hidden', !uid);
            $('account-who').textContent = 'Signed in as ' + (email || 'your Google account');
            $('usage-on').checked = isOn();
            const note = $('account-note');
            const n = !uid && a && a.note ? a.note : '';
            note.textContent = n; note.classList.toggle('hidden', !n);
            renderSummary(); renderStats(); renderStatus();
        }

        function openChanged() {
            const p = $('account-panel');
            if (statsTimer) { root.clearInterval(statsTimer); statsTimer = null; }
            if (!p || !p.open) return;
            renderAll();
            if (uid && now() - lastReadAt > READ_GAP) cloudLoad(false);
            statsTimer = root.setInterval(() => { renderStats(); renderSummary(); }, STATS_EVERY);
        }

        function init(opts) {
            O = opts || {};
            ['keydown', 'pointerdown', 'input', 'compositionend'].forEach(t =>
                doc.addEventListener(t, noteInput, { capture: true, passive: true }));
            doc.addEventListener('visibilitychange', () => {
                if (!doc.hidden) return;
                flushPending();
                maybeWrite('hidden');
            });
            const p = $('account-panel');
            if (p) {
                p.addEventListener('toggle', openChanged);
                $('account-signin-btn').addEventListener('click', () => { if (O.endless && O.endless.signIn) O.endless.signIn(); });
                $('account-signout-btn').addEventListener('click', () => { if (O.endless && O.endless.signOut) O.endless.signOut(); });
                $('usage-delete-btn').addEventListener('click', deleteAll);
                $('usage-on').addEventListener('change', e => {
                    const on = e.target.checked;
                    if (!on) { flushPending(); pending = {}; stopTimer(); }
                    lsSet('nlUsageOn', on ? '1' : '0');
                    if (on) startTimer();
                    renderAll();
                });
            }
            if (O.endless && O.endless.onAccount) O.endless.onAccount(accountChanged);
            renderAll();
        }

        Object.assign(api, {
            init,
            // tests
            _tick: tick, _flush: flushPending,
            _manual: on => { manual = !!on; if (manual) stopTimer(); else startTimer(); },
            _state: () => ({ uid, on: isOn(), pending: Object.assign({}, pending), lastInput, wasActive, blocked, pausedUntil, cloudState,
                             statusMsg, lastReadAt, rec: uid ? loadRec() : null, others: uid ? loadOthers() : null, counts: Object.assign({}, counts),
                             timer: !!timer, device: lsGet('nlUsageDevice') }),
            _write: reason => maybeWrite(reason), _load: () => cloudLoad(true), _idle: async () => { while (reading || writing) { try { await (reading || writing); } catch (e) { /* */ } } },
        });
        return api;
    }

    return { core, ui };
}));
