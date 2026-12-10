// Kanji Basic 1 + 2 (漢字基礎, Steps 1–12) tab: unlocking, settings and the class data source.
// The class data is in the app's own formats (data.json words, sentence_data.json sentences)
// with an optional `kb1` field on each entry. app.js builds sessions from it with the same
// builders the other tabs use; kb1_core.js adds the class-only question types.
// The data is decrypted in memory only and is gone on page reload (as on the Dev tab).
//
// CourseTab(cfg) builds such a tab for any course bundle in this shape: the class (window.KB1, below)
// or the public Kanji Course (COURSE_CONFIG; wired to its own tab in a later round).
//   cfg.prefix    DOM id / data-attribute / radio-name prefix ('kb1' -> #kb1-..., data-kb1-step, kb1-mode)
//   cfg.load      async (ctx, password) -> bundle
//   cfg.wording   user-facing strings for kb1_core.js (undefined = the class wording)
//   cfg.floorStep course kanji always counted as known (undefined = class default 6; public course 0)
//   cfg.text      tab strings (unit names, alerts); cfg.renderInfo(data, $) writes the data line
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
        if (cfg.renderInfo) cfg.renderInfo(data, $);
    }

    // The app's own "learned" list (check to exclude), for the class words.
    function renderLearnedList() {
        const container = $(`master-list-${P}`);
        if (!container) return;
        const words = data.vocabulary.filter(w => w.type !== 'kanji')
            .sort((a, b) => (a.kb1.steps[0] - b.kb1.steps[0]) || (b.kb1.in_class - a.kb1.in_class));
        ctx.renderMasterList(container, words, T.wordsNoun,
            w => `${w.base.kanji}（${w.base.kana}） ${w.meaning}${w.kb1.generated ? ' · generated' : w.kb1.in_class ? '' : ' · extra'}`);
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
            furigana: !$(`${P}-furigana`) || $(`${P}-furigana`).checked,     // over kanji that aren't class kanji
            exclude: new Set(ctx.knownIds()),
            kanjiTypes,
            examTypes,
            examCount: Math.min(200, num(`${P}-exam-count`, 50)),
            examMinutes: $(`${P}-exam-timer`)?.checked ? Math.min(180, num(`${P}-exam-minutes`, 50)) : 0,
            ...(cfg.floorStep !== undefined ? { floorStep: cfg.floorStep } : {}),
            ...(cfg.wording ? { wording: cfg.wording } : {}),
        };
    }

    function mode() {
        return document.querySelector(`input[name="${P}-mode"]:checked`)?.value || 'kb1-reading-typed';
    }

    function isUnlocked() { return !!data; }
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
        if (!extraMap && data) extraMap = new Map(Object.entries(data.kanjiExtra || {}));
        return extraMap || new Map();
    }

    function estimateHtml() {
        if (!data) return 'Estimated Flashcards: <span>Locked</span>';
        if (mode() === 'kb1-endless') {
            return window.Endless ? window.Endless.estimateHtml(endlessSource(true)) : 'Recall now: <span>…</span> · Long-term: <span>…</span> · Fading: <span>…</span>';
        }
        const label = mode() === 'kb1-exam' ? 'Exam questions' : 'Estimated Flashcards';
        return `${label}: <span>${KB1Core.estimate(data, options(), mode())}</span>`;
    }

    // The entries a session draws from, or null (after telling the user why).
    function source() {
        if (!data) { alert(T.locked); return null; }
        const opts = options();
        if (!opts.steps.length) { alert(T.chooseUnit); return null; }
        if (mode() === 'kb1-kanji' && !opts.kanjiTypes.length) { alert('Please choose at least one question type.'); return null; }
        if (mode() === 'kb1-exam' && !opts.examTypes.length) { alert('Please choose at least one question type.'); return null; }
        // Basic 2 Steps have no sentences yet, generated or from a handout (Step 7's stay in the private folder)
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
                 steps, furigana: !$(`${P}-furigana`) || $(`${P}-furigana`).checked };
    }

    const wording = () => cfg.wording;
    return { init, isUnlocked, findWord, kanjiByChar, furiKanjiByChar, kanjiExtra, estimateHtml, source, endlessSource, mode, options,
             wording, prefix: P };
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
            chooseUnit: 'Please choose at least one Step.', noSentences: 'No sentences for Steps 7–12 yet.' },
});

// ---- the public Kanji Course (round 8: defined only; its tab and loader come in round 9) ----
window.COURSE_CONFIG = {
    prefix: 'course',
    floorStep: 0,
    wording: { notOnList: 'dictionary', noWord: 'no course word uses this reading', notIn: 'Not in the course yet' },
    load: async () => { throw new Error('The Kanji Course loader comes in round 9'); },
    text: { wordsNoun: 'course words', locked: 'The Kanji Course is still loading.',
            chooseUnit: 'Please choose at least one Unit.', noSentences: 'The Kanji Course has no sentences.' },
};
