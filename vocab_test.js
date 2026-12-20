// vocab_test.js — the Vocab Size tab (package 10, round 33): a 60-word test that estimates how many of the words in
// jlpt_words.json + jlpt_beyond.json the learner knows. Pick the meaning out of four, or Don't know.
//   VocabTestCore: pure (pool, bands, sample, distractors, estimate, wording); Node-testable (module.exports).
//   VocabTest: the UI in #tab-vocabsize, attached only in a page. app.js calls VocabTest.open() when the tab is shown.
// The words come from SrsContentJLPT.loadFile('words' / 'beyond'), read only: fields are copied, the shared items are never
// changed (Endless shares that memo). vocab_test.json?v=<DATA_V> (build_vocab_test.py, private) gives each row's kind
// (n/v/a/d, x = not used); when its word-file versions differ from SrsContentJLPT.VERSIONS, kinds come from the meaning.
// Scoring: right +1, wrong -1/3, Don't know 0 (blind guessing scores 0 on average). Results stay in this browser only.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api.core;
    else { root.VocabTestCore = api.core; root.VocabTest = api.ui(root); }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const DATA_V = 'b7ccbdb1e4';                 // = vocab_test.json build (test_vocab_test.py checks it)
    const DATA_FILE = 'vocab_test.json';
    const N_BANDS = 10, PER_BAND = 6, N_ITEMS = N_BANDS * PER_BAND;
    const WRONG = -1 / 3, Z80 = 1.28;
    const STORE_KEY = 'japaneseStudyApp_VocabSize', KEEP = 5, RECENT_TESTS = 2;
    const NUDGE_AFTER = 4, GUESS_NOTE = 10;
    const STOP = new Set(('a an the to of in on at for with by from as or and be is are not no it its one ones oneself someone ' +
        'something somebody sth sb etc e g i e up out off into very that this esp').split(' '));

    // ---- small helpers
    function makeRng(seed) {                     // mulberry32
        let a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function shuffle(arr, rng) {
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
        return a;
    }
    const items2 = g => String(g || '').split('; ').filter(Boolean);
    const meaningOf = g => items2(g).slice(0, 2).join('; ');
    const firstOf = g => (items2(g)[0] || '').toLowerCase().trim();
    function contentWords(s) {
        return new Set(String(s).toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[^a-z0-9]+/).filter(w => w.length > 1 && !STOP.has(w)));
    }
    const fmt = n => Math.round(n).toLocaleString('en-US');
    const round100 = n => Math.round(n / 100) * 100;

    // ---- the pool: words + beyond items (itemsFromDoc order), kinds from vocab_test.json, excluded rows left out,
    // ranked by Zipf (then the easier level, then the spelling), cut into N_BANDS bands of equal size
    function kindsFor(items, kinds) {
        if (kinds && kinds.length === items.length) return kinds;
        return items.map(it => (/^to /.test(it.gloss || '') ? 'v' : 'n')).join('');   // fallback: no exclusions
    }
    function buildPool(opts) {
        const words = opts.words || [], beyond = opts.beyond || [], data = opts.data, ver = opts.versions || {};
        const ok = !!(data && data.words_v === ver.words && data.beyond_v === ver.beyond &&
            typeof data.words === 'string' && data.words.length === words.length &&
            typeof data.beyond === 'string' && data.beyond.length === beyond.length);
        const kw = kindsFor(words, ok ? data.words : null), kb = kindsFor(beyond, ok ? data.beyond : null);
        const seen = new Set(), pool = [];
        [[words, kw], [beyond, kb]].forEach(([items, kinds]) => items.forEach((it, i) => {
            const kind = kinds[i];
            if (kind === 'x' || seen.has(it.key) || !it.gloss) return;
            seen.add(it.key);
            pool.push({ key: it.key, text: it.text, reading: it.reading, gloss: it.gloss, level: it.level || 0, zipf: it.zipf,
                        kind, meaning: meaningOf(it.gloss), first: firstOf(it.gloss) });
        }));
        pool.sort((a, b) => (b.zipf - a.zipf) || (b.level - a.level) || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
        const N = pool.length, bands = [];
        for (let b = 0; b < N_BANDS; b++) {
            const start = Math.round(b * N / N_BANDS), end = Math.round((b + 1) * N / N_BANDS);
            bands.push({ start, end, size: end - start });
            for (let i = start; i < end; i++) pool[i].band = b;
        }
        const levels = [5, 4, 3, 2, 1].map(lv => pool.filter(w => w.level === lv).length);
        return { words: pool, bands, size: N, fallback: !ok, levels };
    }

    // ---- distractors: 3 other pool words of the same kind from the same band (then the next one, then any band, then any
    // kind); each meaning's first item differs from the others', and shares no content word with the right meaning
    function distractors(P, w, rng) {
        const cw = contentWords(w.meaning), picked = [], firsts = new Set([w.first]), texts = new Set([w.meaning]);
        const near = w.band + 1 < N_BANDS ? w.band + 1 : w.band - 1;
        const fits = x => x.key !== w.key && !firsts.has(x.first) && !texts.has(x.meaning) &&
            ![...contentWords(x.meaning)].some(t => cw.has(t));
        const tiers = [
            x => x.band === w.band && x.kind === w.kind,
            x => x.band === near && x.kind === w.kind,
            x => x.kind === w.kind,
            () => true,
        ];
        for (const tier of tiers) {
            if (picked.length >= 3) break;
            for (const x of shuffle(P.words.filter(tier), rng)) {
                if (picked.length >= 3) break;
                if (!fits(x)) continue;
                picked.push(x); firsts.add(x.first); texts.add(x.meaning);
            }
        }
        return picked;
    }

    // ---- the sample: PER_BAND words from each band, none of the recent keys (unless a band runs short), shuffled
    function sample(P, rng, recent) {
        const avoid = new Set(recent || []), out = [];
        P.bands.forEach((bd, b) => {
            const all = P.words.slice(bd.start, bd.end);
            let cand = all.filter(x => !avoid.has(x.key));
            if (cand.length < PER_BAND) cand = all;
            shuffle(cand, rng).slice(0, PER_BAND).forEach(w => {
                const ds = distractors(P, w, rng);
                const choices = shuffle([w].concat(ds), rng);
                out.push({ key: w.key, text: w.text, reading: w.reading, meaning: w.meaning, band: b, kind: w.kind,
                           choices: choices.map(x => x.meaning), answer: choices.indexOf(w) });
            });
        });
        return shuffle(out, rng);
    }

    // ---- the estimate. answers: [{ band, result: 'right' | 'wrong' | 'dk' }]
    function estimate(P, answers) {
        const B = P.bands.map(bd => ({ size: bd.size, n: 0, right: 0, wrong: 0, dk: 0 }));
        answers.forEach(a => { const b = B[a.band]; b.n++; b[a.result]++; });
        let est = 0, varSum = 0;
        B.forEach(b => {
            const n = b.n;
            if (!n) { b.share = 0; varSum += b.size * b.size * 0.25; return; }
            const m = (b.right + WRONG * b.wrong) / n;
            const ss = b.right * (1 - m) ** 2 + b.wrong * (WRONG - m) ** 2 + b.dk * m * m;
            const pt = Math.min(0.98, Math.max(0.02, (b.right + WRONG * b.wrong + 0.5) / (n + 1)));
            varSum += b.size * b.size * Math.max(ss / Math.max(n - 1, 1), pt * (1 - pt)) / n;
            b.share = m;
            est += b.size * m;
        });
        est = Math.min(P.size, Math.max(0, est));
        const sd = Math.sqrt(varSum);
        const tot = k => answers.filter(a => a.result === k).length;
        return { estimate: est, lo: Math.max(0, est - Z80 * sd), hi: Math.min(P.size, est + Z80 * sd), sd, bands: B,
                 right: tot('right'), wrong: tot('wrong'), dk: tot('dk'), size: P.size };
    }

    // ---- the wording (round 32 A3, R32-2, Q3: no JLPT level label)
    function wording(E, levels) {
        const est = round100(E.estimate), lo = round100(E.lo), hi = round100(E.hi);
        const out = {
            headline: `About ${fmt(est)} words (likely ${fmt(lo)}–${fmt(hi)})`,
            sub: 'Kanji words from the JLPT lists and common words beyond them, counted when you can pick the meaning out of four. ' +
                 `This test can measure up to ${fmt(E.size)} words.`,
            notes: [],
        };
        if (E.hi < 1000) out.notes.push('Fewer than 1,000 words: this test is coarse below 1,000. Try again after more study.');
        if (E.estimate >= 9000) out.notes.push('At least 9,000: near the top of what this test can measure.');
        if (E.wrong >= GUESS_NOTE) out.notes.push(`You picked a wrong meaning ${E.wrong} times; guessing makes the estimate less reliable.`);
        if (levels) {
            let c = 0;
            const parts = levels.map((n, i) => { c += n; return `${i ? 'N5–N' + (5 - i) : 'N5'} ${fmt(c)}`; });
            out.reference = 'For reference, the JLPT lists hold ' + parts.join(' · ') + ' of these words.';
        }
        return out;
    }
    const bandLabel = (bd, b) => b === 0 ? `Most common ${fmt(bd.end)}` : `${fmt(bd.start + 1)}–${fmt(bd.end)}`;
    const NUDGE = "Not sure? Press Don't know: guesses make the result less accurate.";

    // ---- saved results (this browser only, no sync): the last KEEP tests
    function readStore(ls) {
        try { const s = JSON.parse(ls.getItem(STORE_KEY) || 'null'); return s && Array.isArray(s.results) ? s : { v: 1, results: [] }; }
        catch (e) { return { v: 1, results: [] }; }
    }
    function addResult(store, r) { return { v: 1, results: [r].concat(store.results).slice(0, KEEP) }; }
    function recentKeys(store) { return store.results.slice(0, RECENT_TESTS).reduce((a, r) => a.concat(r.keys || []), []); }
    function shortDate(iso) { const d = new Date(iso); return isNaN(d) ? '' : `${d.getMonth() + 1}/${d.getDate()}`; }
    const lastLine = r => r ? `Last time: about ${fmt(round100(r.est))} (${shortDate(r.date)})` : '';

    const core = { DATA_V, DATA_FILE, N_BANDS, PER_BAND, N_ITEMS, WRONG, Z80, STORE_KEY, KEEP, RECENT_TESTS, NUDGE_AFTER, GUESS_NOTE, NUDGE,
                   makeRng, shuffle, meaningOf, contentWords, buildPool, distractors, sample, estimate, wording, bandLabel,
                   readStore, addResult, recentKeys, lastLine, round100 };

    // ================================================================= the UI (page only)
    function ui(root) {
        if (typeof document === 'undefined') return null;
        const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const $ = id => document.getElementById(id);
        let P = null, loading = null, T = null;      // pool, its promise, the running test

        function store() { try { return readStore(root.localStorage); } catch (e) { return { v: 1, results: [] }; } }
        function save(s) { try { root.localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } }
        function show(view) { ['vs-intro', 'vs-test', 'vs-result'].forEach(id => { const el = $(id); if (el) el.classList.toggle('hidden', id !== view); }); }
        function seed() {
            try { const a = new Uint32Array(1); root.crypto.getRandomValues(a); return a[0]; } catch (e) { return (Math.random() * 4294967296) >>> 0; }
        }

        function loadPool() {
            if (P) return Promise.resolve(P);
            if (loading) return loading;
            const J = root.SrsContentJLPT;
            if (!J) return Promise.reject(new Error('no word lists'));
            const data = fetch(DATA_FILE + '?v=' + DATA_V).then(r => (r.ok ? r.json() : null)).catch(() => null);
            loading = Promise.all([J.loadFile('words'), J.loadFile('beyond'), data])
                .then(([words, beyond, d]) => (P = buildPool({ words, beyond, data: d, versions: J.VERSIONS })))
                .finally(() => { loading = null; });
            return loading;
        }

        function renderIntro() {
            const last = store().results[0];
            $('vs-last').textContent = lastLine(last);
            $('vs-error').textContent = '';
            $('vs-loading').classList.add('hidden');
            $('vs-start').disabled = false;
            show('vs-intro');
        }

        function start() {
            $('vs-error').textContent = '';
            $('vs-start').disabled = true;
            if (!P) $('vs-loading').classList.remove('hidden');
            loadPool().then(pool => {
                $('vs-loading').classList.add('hidden');
                $('vs-start').disabled = false;
                const items = sample(pool, makeRng(seed()), recentKeys(store()));
                T = { items, i: 0, answers: [], wrong: 0, nudge: false };
                $('vs-nudge').textContent = NUDGE;
                $('vs-nudge').classList.add('hidden');
                show('vs-test');
                renderItem();
            }, () => {
                $('vs-loading').classList.add('hidden');
                $('vs-start').disabled = false;
                $('vs-error').textContent = "Couldn't load the word lists. Check the connection and try again.";
            });
        }

        function renderItem() {
            const it = T.items[T.i];
            $('vs-progress').textContent = `${T.i + 1} / ${T.items.length}`;
            $('vs-word').textContent = it.text;
            $('vs-choices').innerHTML = it.choices.map((c, k) =>
                `<button type="button" class="btn btn-secondary choice-btn vs-choice" data-k="${k}"><span class="choice-num">${k + 1}</span><span>${esc(c)}</span></button>`).join('');
        }

        function answer(k) {
            if (!T) return;
            const it = T.items[T.i];
            const result = k === null ? 'dk' : (k === it.answer ? 'right' : 'wrong');
            T.answers.push({ band: it.band, result, key: it.key });
            if (result === 'wrong' && ++T.wrong >= NUDGE_AFTER && !T.nudge) { T.nudge = true; $('vs-nudge').classList.remove('hidden'); }
            T.i++;
            if (T.i < T.items.length) renderItem(); else finish();
        }

        function quit() { T = null; renderIntro(); }

        function finish() {
            const E = estimate(P, T.answers), W = wording(E, P.levels), prev = store().results[0];
            save(addResult(store(), { date: new Date().toISOString(), est: Math.round(E.estimate), lo: Math.round(E.lo), hi: Math.round(E.hi),
                                      keys: T.items.map(x => x.key) }));
            $('vs-headline').textContent = W.headline;
            $('vs-sub').textContent = W.sub;
            $('vs-notes').innerHTML = W.notes.map(n => `<p>${esc(n)}</p>`).join('');
            $('vs-bars').innerHTML = E.bands.map((b, i) => {
                const pct = Math.round(Math.min(1, Math.max(0, b.share)) * 100);
                return `<div class="vs-bar-row"><span class="vs-bar-label">${esc(bandLabel(P.bands[i], i))}</span>` +
                    `<span class="vs-bar"><span class="vs-bar-fill" style="width:${pct}%"></span></span><span class="vs-bar-pct">${pct}%</span></div>`;
            }).join('');
            $('vs-reference').textContent = W.reference || '';
            const miss = T.items.filter((x, i) => T.answers[i].result !== 'right');
            $('vs-miss-count').textContent = String(miss.length);
            $('vs-miss').innerHTML = miss.map(x => `<li><span class="vs-miss-word">${esc(x.text)}</span> <span class="vs-miss-reading">${esc(x.reading)}</span> ${esc(x.meaning)}</li>`).join('');
            $('vs-miss-wrap').classList.toggle('hidden', !miss.length);
            $('vs-miss-wrap').open = false;
            $('vs-prev').textContent = lastLine(prev);
            T = null;
            show('vs-result');
        }

        let wired = false;
        function wire() {
            if (wired || !$('tab-vocabsize')) return;
            wired = true;
            $('vs-start').addEventListener('click', start);
            $('vs-again').addEventListener('click', start);
            $('vs-quit').addEventListener('click', quit);
            $('vs-dk').addEventListener('click', () => answer(null));
            $('vs-choices').addEventListener('click', e => { const b = e.target.closest('.vs-choice'); if (b) answer(parseInt(b.dataset.k, 10)); });
            document.addEventListener('keydown', e => {
                if (!T || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
                const tab = $('tab-vocabsize'), view = $('vs-test');
                if (!tab || tab.classList.contains('hidden') || view.classList.contains('hidden')) return;
                const t = e.target;
                if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
                const k = e.key.toLowerCase();
                if (k >= '1' && k <= '4') { e.preventDefault(); answer(parseInt(k, 10) - 1); }
                else if (k === '5' || k === 'd') { e.preventDefault(); answer(null); }
            });
        }

        // called by app.js switchTab each time the tab is shown (a running test stays as it is)
        function open() { wire(); if (!T && $('vs-result') && $('vs-result').classList.contains('hidden')) renderIntro(); }
        return { open, running: () => !!T, _state: () => ({ test: T, pool: P }) };   // running(): v1.1, for usage.js
    }

    return { core, ui };
}));
