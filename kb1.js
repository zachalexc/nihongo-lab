// Kanji Basic 1 + 2 (漢字基礎, Steps 1–12) tab: unlocking, settings and the class data source.
// The class data is in the app's own formats (data.json words, sentence_data.json sentences)
// with an optional `kb1` field on each entry. app.js builds sessions from it with the same
// builders the other tabs use; kb1_core.js adds the class-only question types.
// The data is decrypted in memory only and is gone on page reload (as on the Dev tab).
//
// CourseTab(cfg) builds such a tab for any course bundle in this shape: the class (window.KB1, below)
// or the public Kanji Course (window.Course from COURSE_CONFIG, round 9).
//   cfg.prefix    DOM id / data-attribute / radio-name prefix ('kb1' -> #kb1-..., data-kb1-step, kb1-mode)
//   cfg.load      async (ctx, password) -> bundle
//   cfg.wording   user-facing strings for kb1_core.js (undefined = the class wording)
//   cfg.floorStep course kanji always counted as known (undefined = class default 6; public course 0)
//   cfg.text      tab strings (unit names, alerts); cfg.renderInfo(data, $) writes the data line
//   cfg.public    no password: open() loads meta + index (cfg.loadMeta) when the tab is shown and draws the
//                 Units; prepare() loads the level files of the ticked Units (cfg.loadLevel) on Start
function CourseTab(cfg) {
    'use strict';

    const P = cfg.prefix;
    const T = cfg.text;
    let ctx = null;      // from app.js: decryptEncFile, flashElementColor, updateLiveEstimator, renderMasterList, isKnown, knownIds
    let data = null;     // { meta, vocabulary: [...data.json entries], sentences: [...sentence_data.json entries] }
    let byId = new Map();
    let kanjiMap = null;  // kanji entries (for the kanji hover cards after an answer)
    let allKanji = null, extraMap = null;   // caches: every kanji entry by char; kanjiExtra by char

    const $ = id => document.getElementById(id);
    const ticked = kind => Array.from(document.querySelectorAll(`[data-${P}-${kind}]`))
        .filter(cb => cb.checked).map(cb => cb.getAttribute(`data-${P}-${kind}`));

    function init(context) {
        ctx = context;
        if (cfg.public) { initPublic(); return; }
        const btn = $(`${P}-unlock-btn`), input = $(`${P}-password-input`);
        if (!btn || !input) return;
        btn.addEventListener('click', () => unlock(input.value));
        document.addEventListener('change', e => { if (e.target.name === `${P}-mode`) showModeOptions(); });
        [`${P}-exam-count`, `${P}-exam-minutes`].forEach(id => {
            const el = $(id);
            if (el) el.addEventListener('input', () => { ctx.saveSettings(); ctx.updateLiveEstimator(); });
        });
        showModeOptions();
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter') { e.preventDefault(); unlock(input.value); }
        });
    }

    async function unlock(password) {
        const input = $(`${P}-password-input`), err = $(`${P}-error-msg`), btn = $(`${P}-unlock-btn`);
        if (!password) {
            ctx.flashElementColor(input, 'var(--error-color)');
            err.textContent = 'Please enter a password';
            return;
        }
        err.textContent = '';
        btn.disabled = true; btn.textContent = 'Unlocking...';
        try {
            const bundle = await cfg.load(ctx, password);
            if (!bundle || !bundle.meta || !Array.isArray(bundle.vocabulary) || !Array.isArray(bundle.sentences)) {
                throw new Error('Unexpected data');
            }
            data = bundle;
            byId = new Map(data.vocabulary.map(w => [w.id, w]));
            kanjiMap = null; allKanji = null; extraMap = null;
            renderInfo();
            renderLearnedList();
            $(`${P}-lock-view`).classList.add('hidden');
            $(`${P}-settings-view`).classList.remove('hidden');
            input.value = '';
            ctx.updateLiveEstimator();
        } catch (e) {
            console.warn(`${P} unlock failed:`, e);
            ctx.flashElementColor(input, 'var(--error-color)');
            input.focus();
            err.textContent = 'Incorrect password';
        } finally {
            btn.disabled = false; btn.textContent = 'Unlock';
        }
    }

    // Extra options for the chosen mode (the kanji question types)
    function showModeOptions() {
        const box = $(`${P}-kanji-options`);
        if (box) box.classList.toggle('hidden', mode() !== 'kb1-kanji');
        const exam = $(`${P}-exam-options`);
        if (exam) exam.classList.toggle('hidden', mode() !== 'kb1-exam');
        const endless = $(`${P}-endless-options`);
        if (endless) endless.classList.toggle('hidden', mode() !== 'kb1-endless');
    }

    function renderInfo() {
        if (cfg.renderInfo) cfg.renderInfo(data, $, cfg.public ? pub : undefined);
    }

    // The app's own "learned" list (check to exclude), for the class words.
    function renderLearnedList() {
        const container = $(`master-list-${P}`);
        if (!container) return;
        const words = data.vocabulary.filter(w => w.type !== 'kanji')
            .sort((a, b) => (a.kb1.steps[0] - b.kb1.steps[0]) || (b.kb1.in_class - a.kb1.in_class) || 0);
        ctx.renderMasterList(container, words, T.wordsNoun, cfg.learnedLabel ||
            (w => `${w.base.kanji}（${w.base.kana}） ${w.meaning}${w.kb1.generated ? ' · generated' : w.kb1.in_class ? '' : ' · extra'}`));
    }

    function options() {
        const steps = ticked('step').map(v => parseInt(v, 10));
        const kanjiTypes = ticked('kanji-type');
        const examTypes = ticked('exam-type');
        const num = (id, dflt) => { const v = parseInt($(id)?.value, 10); return Number.isFinite(v) && v > 0 ? v : dflt; };
        return {
            steps,
            includeExtra: !!($(`${P}-include-extra`) && $(`${P}-include-extra`).checked),
            requireOkurigana: !!($(`${P}-okurigana`) && $(`${P}-okurigana`).checked),
            furigana: furiganaOn(),     // over kanji that aren't class kanji
            exclude: new Set(ctx.knownIds()),
            kanjiTypes,
            examTypes,
            examCount: Math.min(200, num(`${P}-exam-count`, 50)),
            examMinutes: $(`${P}-exam-timer`)?.checked ? Math.min(180, num(`${P}-exam-minutes`, 50)) : 0,
            ...(cfg.floorStep !== undefined ? { floorStep: cfg.floorStep } : {}),
            ...(cfg.wording ? { wording: cfg.wording } : {}),
        };
    }

    // The tab's furigana tick-box; the public course also follows the shared "Show furigana" setting
    // (cfg.furiganaAllowed, package 11). The class tab has no cfg.furiganaAllowed: its own tick-box only.
    function furiganaOn() {
        return (!cfg.furiganaAllowed || cfg.furiganaAllowed()) && (!$(`${P}-furigana`) || $(`${P}-furigana`).checked);
    }

    function mode() {
        return document.querySelector(`input[name="${P}-mode"]:checked`)?.value || 'kb1-reading-typed';
    }

    function isUnlocked() { return cfg.public ? !!pub.meta : !!data; }
    function findWord(id) { return byId.get(id) || null; }
    // Kanji for the hover cards after an answer: every class kanji (Basic 1 + all Basic 2 Steps), whatever
    // Steps are selected. Others are "Not a class kanji" and get kanjiExtra() (dictionary meaning).
    function kanjiByChar() {
        if (!kanjiMap && data) kanjiMap = data.vocabulary.filter(w => w.type === 'kanji');
        if (!allKanji && kanjiMap) allKanji = new Map(kanjiMap.map(k => [k.base.kanji, k]));
        return allKanji || new Map();
    }
    // The furigana class list (selected Steps: Basic 1 + Basic 2 up to the highest selected Step), so the
    // hover word keeps the prompt's furigana.
    function furiKanjiByChar() {
        if (!kanjiMap && data) kanjiMap = data.vocabulary.filter(w => w.type === 'kanji');
        return kanjiMap ? KB1Core.classKanji(kanjiMap, options().steps, cfg.floorStep) : new Map();
    }
    // Kanji in class words that have no kanji entry: { meaning, on, kun } from KANJIDIC2 (bundle kanjiExtra).
    function kanjiExtra() {
        if (!extraMap && data) {
            extraMap = new Map(Object.entries(data.kanjiExtra || {}));
            // public course: course kanji of levels not loaded yet get their card from index.json
            if (cfg.public && pub.index) for (const [c, [, meaning, on, kun]] of Object.entries(pub.index))
                if (!kanjiByChar().has(c) && !extraMap.has(c)) extraMap.set(c, { meaning, on, kun });
        }
        return extraMap || new Map();
    }

    function estimateHtml() {
        if (cfg.public && !ready()) return pubEstimateHtml();
        if (!data) return 'Estimated Flashcards: <span>Locked</span>';
        if (mode() === 'kb1-endless') {
            return window.Endless ? window.Endless.estimateHtml(endlessSource(true)) : 'Recall now: <span>…</span> · Long-term: <span>…</span> · Fading: <span>…</span>';
        }
        const label = mode() === 'kb1-exam' ? 'Exam questions' : 'Estimated Flashcards';
        return `${label}: <span>${KB1Core.estimate(data, options(), mode())}</span>`;
    }

    // The entries a session draws from, or null (after telling the user why).
    function source() {
        if (!data && !(cfg.public && !options().steps.length)) { alert(T.locked); return null; }
        const opts = options();
        if (!opts.steps.length) { alert(T.chooseUnit); return null; }
        if (mode() === 'kb1-kanji' && !opts.kanjiTypes.length) { alert('Please choose at least one question type.'); return null; }
        if (mode() === 'kb1-exam' && !opts.examTypes.length) { alert('Please choose at least one question type.'); return null; }
        // Basic 2 Steps have no sentences yet, generated or from a handout (Step 7's stay in the private folder)
        if (cfg.public) {
            if (!ready()) { alert(T.locked); return null; }
            return { words: KB1Core.selectWords(data, opts), sentences: [], kanji: KB1Core.selectKanji(data, opts),
                     special: KB1Core.specialWords(data, opts), kanjiAll: data.vocabulary.filter(w => w.type === 'kanji'), opts };
        }
        const gen = new Set([...(data.meta.generated_steps || []), ...(data.meta.handout_steps || [])]);
        if (KB1Core.SENTENCE_MODES.includes(mode()) && opts.steps.every(st => gen.has(st)) && !KB1Core.selectSentences(data, opts).length) {
            alert(T.noSentences); return null;
        }
        return { words: KB1Core.selectWords(data, opts), sentences: KB1Core.selectSentences(data, opts),
                 kanji: KB1Core.selectKanji(data, opts), special: KB1Core.specialWords(data, opts),
                 kanjiAll: data.vocabulary.filter(w => w.type === 'kanji'), opts };
    }

    // Endless mode's pool: KB1Core.selectWords over every Step in the bundle, or only the ticked Steps
    // when "Only the Steps ticked above" is on. It ignores the known-word list (endless learns that
    // itself) and never reads knownIds(). quiet: no alerts (estimator).
    function endlessSource(quiet) {
        if (!data) { if (!quiet) alert(T.locked); return null; }
        const tickedSteps = ticked('step').map(v => parseInt(v, 10));
        const filter = !!($(`${P}-endless-filter`) && $(`${P}-endless-filter`).checked);
        const allSteps = [...new Set(data.vocabulary.flatMap(w => w.kb1.steps))].sort((a, b) => a - b);
        const steps = filter ? tickedSteps : allSteps;
        if (!steps.length) { if (!quiet) alert(T.chooseUnit); return null; }
        const opts = {
            steps,
            includeExtra: !!($(`${P}-include-extra`) && $(`${P}-include-extra`).checked),
            exclude: new Set(),
        };
        return { words: KB1Core.selectWords(data, opts), kanjiAll: data.vocabulary.filter(w => w.type === 'kanji'),
                 steps, furigana: furiganaOn() };
    }

    // ---- public course (cfg.public): no password, data loaded in two steps ----
    const pub = { meta: null, index: null, loaded: new Map(), opening: null, failed: false };
    const LEVEL_ORDER = ['N5', 'N4', 'N3', 'N2', 'N1'];
    const esc = s => KB1Core.escapeHtml(String(s));

    function initPublic() {
        document.addEventListener('change', e => { if (e.target.name === `${P}-mode`) showModeOptions(); });
        showModeOptions();
        const box = $(`${P}-units`);
        if (box) box.addEventListener('change', e => {
            const lv = e.target.getAttribute(`data-${P}-level`);
            if (lv) box.querySelectorAll(`[data-${P}-step][data-${P}-lv="${lv}"]`).forEach(cb => { cb.checked = e.target.checked; });
            syncLevels();
        });
        const learned = $(`${P}-learned`);
        if (learned) learned.addEventListener('toggle', () => { if (learned.open) prepare(true); });
        const tab = $(`tab-${P}`);
        if (tab && !tab.classList.contains('hidden')) open();      // tab shown before the app finished starting
    }

    // Called when the tab is shown: meta + index, then the Units list (once).
    function open() {
        if (pub.meta) return Promise.resolve(true);
        if (!ctx) return Promise.resolve(false);                    // init() opens it if the tab is already shown
        if (pub.opening) return pub.opening;
        const msg = $(`${P}-loading-msg`), err = $(`${P}-error-msg`);
        if (msg) msg.textContent = T.loading;
        if (err) err.textContent = '';
        pub.opening = loadMetaOnce().then(({ meta, index }) => {
            if (!meta || !Array.isArray(meta.units) || !meta.levels || !meta.course) throw new Error('Unexpected course data');
            pub.meta = meta; pub.index = index || {};
            if (meta.course) cfg.wording = Object.assign({}, cfg.wording, {
                ...(meta.course.dictTag ? { notOnList: meta.course.dictTag } : {}),
                ...(meta.course.noWord ? { noWord: meta.course.noWord } : {}),
                ...(meta.course.notIn ? { notIn: meta.course.notIn } : {}) });
            renderUnits();
            renderInfo();
            $(`${P}-lock-view`).classList.add('hidden');
            $(`${P}-settings-view`).classList.remove('hidden');
            ctx.saveSettings();
            ctx.updateLiveEstimator();
            return true;
        }).catch(e => {
            console.warn(`${P} load failed:`, e);
            pub.opening = null;
            if (msg) msg.textContent = '';
            if (err) err.textContent = navigator.onLine === false ? T.offline : T.loadFailed;
            return false;
        });
        return pub.opening;
    }

    // meta + index, fetched once and shared by open() and indexCards() (forgotten on a failure, so a retry fetches again)
    let metaLoad = null;
    function loadMetaOnce() {
        if (!metaLoad) {
            const p = cfg.loadMeta();
            metaLoad = p;
            p.catch(() => { if (metaLoad === p) metaLoad = null; });
        }
        return metaLoad;
    }
    // Public course only (package 11): the course kanji index for the JLPT tab's hover cards. No UI side effects:
    // it renders nothing, saves nothing and leaves pub.meta to open(). Resolves to null on a failure.
    function indexCards() {
        return loadMetaOnce().then(({ index }) => index || {}, () => null);
    }

    // The levels with a data file, easiest first; their Units from meta.units.
    function levels() {
        return LEVEL_ORDER.filter(lv => pub.meta.levels[lv] && pub.meta.levels[lv].file);
    }
    function unitLabel(u) { return `${u.level} · ${pub.meta.course.unit || 'Unit'} ${u.n}`; }

    function renderUnits() {
        const box = $(`${P}-units`);
        if (!box) return;
        const saved = (ctx.savedSetting && ctx.savedSetting('courseUnits')) || cfg.defaultUnits || [];
        const want = new Set(Array.isArray(saved) ? saved : []);
        box.innerHTML = levels().map(lv => {
            const units = pub.meta.units.filter(u => u.level === lv);
            const L = pub.meta.levels[lv];
            const open = units.some(u => want.has(`${lv}:${u.n}`));
            return `<details class="course-level"${open ? ' open' : ''}>` +
                `<summary><span class="course-level-name">${esc(lv)}</span> <span class="course-level-info">${units.length} ${esc(pub.meta.course.units || 'Units')} · ${L.kanji} kanji · ${L.words} words</span>` +
                ` <span class="course-level-count" data-${P}-count="${esc(lv)}"></span></summary>` +
                `<label class="checkbox-label active-option course-whole-level"><input type="checkbox" data-${P}-level="${esc(lv)}"><span class="custom-checkbox"></span>Whole level (${esc(lv)})</label>` +
                `<div class="checkbox-group">` + units.map(u =>
                    `<label class="checkbox-label active-option"><input type="checkbox" data-${P}-step="${u.no}" data-${P}-lv="${esc(lv)}" data-${P}-unit="${esc(lv)}:${u.n}"${want.has(`${lv}:${u.n}`) ? ' checked' : ''}>` +
                    `<span class="custom-checkbox"></span>${esc(unitLabel(u))} <span class="course-unit-info">${u.kanji} kanji · ${u.words} words</span></label>`).join('') +
                `</div></details>`;
        }).join('');
        syncLevels();
    }

    // Each level's "whole level" box and ticked count follow its Unit boxes.
    function syncLevels() {
        const box = $(`${P}-units`);
        if (!box) return;
        box.querySelectorAll(`[data-${P}-level]`).forEach(lb => {
            const lv = lb.getAttribute(`data-${P}-level`);
            const cbs = Array.from(box.querySelectorAll(`[data-${P}-step][data-${P}-lv="${lv}"]`));
            const n = cbs.filter(cb => cb.checked).length;
            lb.checked = n === cbs.length && n > 0;
            lb.indeterminate = n > 0 && n < cbs.length;
            const c = box.querySelector(`[data-${P}-count="${lv}"]`);
            if (c) c.textContent = n ? `(${n} ticked)` : '';
        });
    }

    // Saved as labels ("N5:1"), so a rebuild that renumbers the global Units keeps the ticks; null = not drawn yet.
    function unitLabels() {
        if (!pub.meta) return null;
        return ticked('unit');
    }

    // Levels the ticked Units need: every level up to the hardest ticked one (a word's easier kanji are taught
    // there, and furigana/hover cards need their entries).
    function neededLevels() {
        const steps = ticked('step').map(v => parseInt(v, 10));
        if (!pub.meta || !steps.length) return [];
        const lvOf = new Map(pub.meta.units.map(u => [u.no, u.level]));
        const hardest = Math.max(...steps.map(s => LEVEL_ORDER.indexOf(lvOf.get(s))));
        return levels().filter(lv => LEVEL_ORDER.indexOf(lv) <= hardest);
    }
    function ready() { return !!pub.meta && neededLevels().every(lv => pub.loaded.has(lv)); }

    // On Start (and when the learned list is opened): fetch the missing level files, then rebuild data.
    async function prepare(quiet) {
        if (!pub.meta && !(await open())) return false;
        const need = neededLevels().filter(lv => !pub.loaded.has(lv));
        if (!need.length) return true;
        try {
            const docs = await Promise.all(need.map(lv => cfg.loadLevel(lv, pub.meta.levels[lv])));
            docs.forEach((d, i) => {
                if (!d || !Array.isArray(d.vocabulary)) throw new Error('Unexpected level file');
                pub.loaded.set(need[i], d);
            });
        } catch (e) {
            console.warn(`${P} level load failed:`, e);
            if (!quiet) alert(navigator.onLine === false ? T.offlineLevel : T.loadFailed);
            return false;
        }
        const docs = levels().filter(lv => pub.loaded.has(lv)).map(lv => pub.loaded.get(lv));
        data = { meta: { course: pub.meta.course, levels: docs.map(d => d.meta) }, sentences: [],
                 vocabulary: docs.flatMap(d => d.vocabulary), kanjiExtra: Object.assign({}, ...docs.map(d => d.kanjiExtra || {})) };
        byId = new Map(data.vocabulary.map(w => [w.id, w]));
        kanjiMap = null; allKanji = null; extraMap = null;
        renderInfo();
        renderLearnedList();
        ctx.updateLiveEstimator();
        return true;
    }

    // Before the level files are loaded: an estimate from meta.units (exact once loaded).
    function pubEstimateHtml() {
        if (!pub.meta) return `Estimated Flashcards: <span>${esc(T.loadingShort)}</span>`;
        const steps = new Set(ticked('step').map(v => parseInt(v, 10)));
        const units = pub.meta.units.filter(u => steps.has(u.no));
        if (!units.length) return 'Estimated Flashcards: <span>0</span>';
        const m = mode();
        let n;
        if (m === 'kb1-kanji') n = units.reduce((a, u) => a + u.kanji, 0) * Math.max(1, ticked('kanji-type').length);
        else if (m === 'kb1-special-typed' || m === 'kb1-special-mc') n = Math.round(units.reduce((a, u) => {
            const L = pub.meta.levels[u.level], all = pub.meta.units.filter(x => x.level === u.level);
            return a + (L.special || 0) * u.words / Math.max(1, all.reduce((b, x) => b + x.words, 0));
        }, 0));
        else n = units.reduce((a, u) => a + u.words, 0);
        return `Estimated Flashcards: <span>~${n}</span>`;
    }

    // ---- suggested study order (round 10): kun'yomi only -> on'yomi only -> both -> word modes ----
    // From the ticked Kanji readings question types (both tabs). Returns { text, button, apply } for the
    // next stage, or null for a custom tick set (e.g. kun typed + on choose, or Kun'yomi-or-on'yomi alone).
    //   kun stage: only kun-typed / kun-mc   -> the same forms for on'yomi only
    //   on stage:  only on-typed / on-mc     -> kun + on in the same forms (both)
    //   both:      every kun form ticked has its on partner and vice versa (Kun'yomi or on'yomi? may be ticked)
    //              -> Word -> reading (type it if the typed pair is ticked, else choose)
    function readingsNext() {
        const t = new Set(ticked('kanji-type'));
        const kun = ['kun-typed', 'kun-mc'].filter(x => t.has(x)), on = ['on-typed', 'on-mc'].filter(x => t.has(x));
        const setTypes = types => () => {
            document.querySelectorAll(`[data-${P}-kanji-type]`).forEach(cb => { cb.checked = types.includes(cb.getAttribute(`data-${P}-kanji-type`)); });
        };
        if (kun.length && !on.length && !t.has('onkun')) {
            return { stage: 'kun', text: "Kun'yomi look easy. Ready for on'yomi?", button: "Next: on'yomi only",
                     apply: setTypes(kun.map(x => x.replace('kun', 'on'))) };
        }
        if (on.length && !kun.length && !t.has('onkun')) {
            return { stage: 'on', text: 'On\'yomi look easy. Ready for both readings together?', button: 'Next: both readings',
                     apply: setTypes([...on.map(x => x.replace('on', 'kun')), ...on]) };
        }
        if (kun.length && kun.length === on.length && kun.every(x => t.has(x.replace('kun', 'on')))) {
            const m = t.has('kun-typed') ? 'kb1-reading-typed' : 'kb1-reading-mc';
            return { stage: 'both', text: `Readings look easy. Ready for the words in these ${T.unitsNoun || 'Units'}?`,
                     button: m === 'kb1-reading-typed' ? 'Next: word → reading (type it)' : 'Next: word → reading (choose)',
                     apply: () => {
                         const r = document.querySelector(`input[name="${P}-mode"][value="${m}"]`);
                         if (r) r.checked = true;
                         showModeOptions();
                     } };
        }
        return null;
    }

    const wording = () => cfg.wording;
    return { init, isUnlocked, findWord, kanjiByChar, furiKanjiByChar, kanjiExtra, estimateHtml, source, endlessSource, mode, options,
             wording, prefix: P, readingsNext, ...(cfg.public ? { open, prepare, ready, unitLabels, indexCards } : {}) };
}

// ---- the class tab (Kanji Basic 1+2): encrypted bundle, class wording ----
function kb1RenderInfo(data, $) {
    const c = data.meta.counts, el = $('kb1-data-info');
    // Steps with low-confidence (inferred, unconfirmed) handout answers, e.g. Step 6 before its class
    const provisional = [...new Set(data.vocabulary
        .filter(w => w.type === 'kanji' && w.kb1.confidence === 'low')
        .map(w => w.kb1.steps[0]))].sort();
    const gen = data.meta.generated_steps || [];
    const genWords = c.kb2_generated_words ?? c.kb2_words;      // handout Steps (Step 7) are not generated
    if (el) el.textContent =
        `${c.class_words} handout words · ${c.kanji} kanji · ${c.sentences} sentences · data ${data.meta.export_generated}` +
        (provisional.length ? ` · Step ${provisional.join(', ')} answers provisional` : '') +
        (gen.length ? ` · ${gen.length > 1 ? `Steps ${gen[0]}–${gen[gen.length - 1]}` : `Step ${gen[0]}`}: ${genWords} words generated from dictionaries, not from handouts` : '');
}

window.KB1 = CourseTab({
    prefix: 'kb1',
    load: (ctx, password) => ctx.decryptEncFile('kb1.enc', password),
    renderInfo: kb1RenderInfo,
    text: { wordsNoun: 'class words', locked: 'Please unlock the 漢字基礎１ tab first.',
            chooseUnit: 'Please choose at least one Step.', noSentences: 'No sentences for Steps 7–12 yet.', unitsNoun: 'Steps' },
});

// ---- the public Kanji Course (round 9): plain JSON under course/, no password ----
// meta.json (Units, levels, wording, credits) is fetched network-first when the tab is shown, with index.json
// (every course kanji: Unit, meaning, readings; ?v=meta.files.index); a level file (?v=its sha) only on Start.
// sw.js keeps index + level files cache-first per ?v= (works offline after the first load).
// meta.json has no ?v=, so it is always revalidated (cache: 'no-cache'; round 14)
async function courseFetchJson(url, init) {
    const r = await fetch(url, init);
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
}
function courseRenderInfo(data, $, pub) {
    const el = $('course-data-info');
    if (!el || !pub || !pub.meta) return;
    const M = pub.meta, lvs = ['N5', 'N4', 'N3', 'N2', 'N1'].filter(lv => M.levels[lv] && M.levels[lv].file);
    const kanji = lvs.reduce((a, lv) => a + M.levels[lv].kanji, 0), words = lvs.reduce((a, lv) => a + M.levels[lv].words, 0);
    el.textContent = `${M.course.title} · ${lvs.length > 1 ? `${lvs[0]}–${lvs[lvs.length - 1]}` : lvs[0]} · ` +
        `${kanji} kanji · ${words} words · ${M.licence}`;
}
window.COURSE_CONFIG = {
    prefix: 'course',
    public: true,
    floorStep: 0,
    defaultUnits: ['N5:1'],
    // the shared "Show furigana (JLPT and Kanji Course)" setting (app.js; package 11): off = no furigana here either
    furiganaAllowed: () => { const el = document.getElementById('furigana-show'); return !el || el.checked; },
    wording: { notOnList: 'dictionary', noWord: 'no course word uses this reading', notIn: 'Not in the course yet' },
    loadMeta: async () => {
        const meta = await courseFetchJson('course/meta.json', { cache: 'no-cache' });
        // ?v= is index.json's own sha (meta.files.index, round 10); older meta: the inputs hash
        const index = await courseFetchJson(`course/index.json?v=${encodeURIComponent((meta.files && meta.files.index) || meta.built || '')}`);
        return { meta, index };
    },
    loadLevel: (lv, L) => courseFetchJson(`course/${L.file}?v=${encodeURIComponent(L.sha || '')}`),
    load: async () => { throw new Error('The Kanji Course loads with open() and prepare()'); },
    renderInfo: courseRenderInfo,
    learnedLabel: w => `${w.base.kanji}（${w.base.kana}） ${w.meaning} · ${w.jlptLevel}`,
    text: { wordsNoun: 'course words', locked: 'The Kanji Course is still loading.',
            chooseUnit: 'Please choose at least one Unit.', noSentences: 'The Kanji Course has no sentences.', unitsNoun: 'Units',
            loading: 'Loading the course…', loadingShort: 'Loading…',
            loadFailed: "Couldn't load the Kanji Course. Please check your connection and try again.",
            offline: "You're offline and the Kanji Course hasn't been downloaded yet. Connect once to load it; after that it works offline.",
            offlineLevel: "You're offline and these Units haven't been downloaded yet. Connect once and press Start; after that they work offline." },
};
window.Course = CourseTab(window.COURSE_CONFIG);
