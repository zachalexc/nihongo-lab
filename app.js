(function() {
    "use strict";

// --- PRNG & PREDICTABLE SHUFFLE ---

// A basic Linear Congruential Generator (LCG) for predictable random numbers
function createPRNG(seed) {
    return function() {
        seed = (seed * 9301 + 49297) % 233280;
        return seed / 233280;
    }
}

// Deterministically shuffles an array using the provided seed. Ensures the vocabulary chunks remain identical across reloads.
function seededShuffle(array, seed) {
    const prng = createPRNG(seed);
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(prng() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}


// ?testfast=1 (browser tests only): answer-flow delays are a tenth as long. Read once; nothing is exposed.
const TEST_FAST = (() => { try { return new URLSearchParams(location.search).get('testfast') === '1'; } catch (_) { return false; } })();
const ms = n => TEST_FAST ? Math.max(1, Math.round(n / 10)) : n;

// --- STATE MANAGEMENT ---
const AppState = {
    omniDatabase: [],       // Verbs / Adjectives / Nouns words: data.json (N5–N4 + extra words), plus vocab/N3–N1.json once loaded
    baseDatabase: [],       // data.json rows only (sentence word lookups, getWordTranslation)
    sentenceDatabase: [],
    devSentenceDatabase: [],
    devSubsets: [],
    sentenceGroups: [],
    studyQueue: [],
    originalTotal: 0,
    completedCount: 0,
    currentStudyMode: 'translation',
    initialQueue: [],
    currentCategory: 'verb',
    knownWords: new Set(),
    readingRevealed: false,      // reading mode: Reveal showed the answer (main tabs use study_flow.js now)
    retypeQ: null,               // the missed question whose answer must be retyped (study_flow.js)
    retypeGrade: null,           // its grader: (q, answer) -> {correct}
    flashTimer: null,
    sessionResults: [],
    activeFuriganaIndex: -1,
    isKanjiDrawingMode: false,
    isGrading: false,
    lastSubmitTime: 0,
    isDevUnlocked: false,
    pendingNext: null,        // 漢字基礎１: feedback is showing; Enter / Next runs this to move on
    exam: null,               // 漢字基礎１ mock exam: { records, endsAt, timerId } while one is running
    sessionOver: true,        // study time (usage.js, round 39): no study-section session is running
    devMasteredSubsets: new Set()
};

// Restore persistent states for exclusions
try {
    AppState.knownWords = new Set(JSON.parse(localStorage.getItem('japaneseStudyApp_KnownWords') || '[]'));
} catch (error) {
    console.warn('Failed to parse known words. Resetting to empty.');
    AppState.knownWords = new Set();
}

try {
    AppState.masteredSubsets = new Set(JSON.parse(localStorage.getItem('japaneseStudyApp_MasteredSubsets') || '[]'));
} catch (error) {
    console.warn('Failed to parse mastered subsets. Resetting to empty.');
    AppState.masteredSubsets = new Set();
}

try {
    AppState.devMasteredSubsets = new Set(JSON.parse(localStorage.getItem('japaneseStudyApp_DevMasteredSubsets') || '[]'));
} catch (error) {
    console.warn('Failed to parse dev mastered subsets. Resetting to empty.');
    AppState.devMasteredSubsets = new Set();
}

function saveKnownWords() {
    localStorage.setItem('japaneseStudyApp_KnownWords', JSON.stringify(Array.from(AppState.knownWords)));
}

function saveMasteredSubsets() {
    localStorage.setItem('japaneseStudyApp_MasteredSubsets', JSON.stringify(Array.from(AppState.masteredSubsets)));
}

function saveDevMasteredSubsets() {
    localStorage.setItem('japaneseStudyApp_DevMasteredSubsets', JSON.stringify(Array.from(AppState.devMasteredSubsets)));
}

// --- DOM ELEMENTS ---
const UI = {
    settingsSection: document.getElementById('settings-section'),
    estimatorText: document.getElementById('live-estimator'),
    studySection: document.getElementById('study-section'),
    startBtn: document.getElementById('start-btn'),
    submitBtn: document.getElementById('submit-btn'),
    revealBtn: document.getElementById('reveal-btn'),
    skipBtn: document.getElementById('skip-btn'),
    retakeBtn: document.getElementById('retake-btn'),
    answerInput: document.getElementById('answer-input'),
    groupBtnsContainer: document.getElementById('group-buttons-container'),
    promptText: document.querySelector('.prompt-text'),
    sessionCounter: document.querySelector('.session-counter'),
    
    conjugationSettingsContainer: document.getElementById('conjugation-settings-container'),
    verbFormsContainer: document.querySelector('[data-form-target]')?.closest('.settings-group'),
    jlptCheckboxes: document.querySelectorAll('[data-jlpt-target]'),
    groupCheckboxes: document.querySelectorAll('[data-group-target]'),
    formCheckboxes: document.querySelectorAll('[data-form-target]'),
    subsetContainer: document.getElementById('subset-checkboxes-container'),

    tabBtns: document.querySelectorAll('.tab-btn'),
    tabVerbs: document.getElementById('tab-verbs'),
    tabAdjectives: document.getElementById('tab-adjectives'),
    tabNouns: document.getElementById('tab-nouns'),
    tabSentences: document.getElementById('tab-sentences'),
    tabDev: document.getElementById('tab-dev'),
    tabKb1: document.getElementById('tab-kb1'),
    tabCourse: document.getElementById('tab-course'),
    tabVocabSize: document.getElementById('tab-vocabsize'),
    tabJlpt: document.getElementById('tab-jlpt'),
    choiceBtnsContainer: document.getElementById('choice-buttons-container'),
    kb1NoneBtn: document.getElementById('kb1-none-btn'),
    kb1PractiseBtn: document.getElementById('kb1-practise-btn'),
    devLockView: document.getElementById('dev-lock-view'),
    devSettingsView: document.getElementById('dev-settings-view'),
    devPasswordInput: document.getElementById('dev-password-input'),
    devUnlockBtn: document.getElementById('dev-unlock-btn'),
    devErrorMsg: document.getElementById('dev-error-msg'),
    devSubsetStart: document.getElementById('dev-subset-start'),
    devSubsetEnd: document.getElementById('dev-subset-end'),
    devSubsetTo: document.getElementById('dev-subset-to'),
    devSubsetSingle: document.getElementById('dev-subset-single'),
    devSubsetRange: document.getElementById('dev-subset-range'),
    devHistoryIndicator: document.getElementById('dev-history-indicator'),
    jlptSettingsGroup: document.getElementById('jlpt-settings-group'),
    sentenceRangeSettingsGroup: document.getElementById('sentence-range-settings-group'),
    sentenceSubsetStart: document.getElementById('sentence-subset-start'),
    sentenceSubsetEnd: document.getElementById('sentence-subset-end'),
    sentenceSubsetEndWrapper: document.getElementById('sentence-subset-end-wrapper'),
    sentenceHistoryIndicator: document.getElementById('sentence-history-indicator'),
    audioSettingsGroup: document.getElementById('audio-settings-group'),
    subsetSettingsGroup: document.getElementById('subset-settings-group'),
    flashSettingsContainer: document.getElementById('flash-settings-container'),
    flashSpeedSlider: document.getElementById('flash-speed-slider'),
    flashSpeedNumber: document.getElementById('flash-speed-number'),
    flashLengthSlider: document.getElementById('flash-length-slider'),
    flashLengthNumber: document.getElementById('flash-length-number'),
    closeSessionBtn: document.getElementById('close-session-btn'),
    
    groupChoiceBtns: document.querySelectorAll('.group-btn'),
    audioToggleCheckbox: document.getElementById('audio-toggle'),
    bulkActionBtns: document.querySelectorAll('.bulk-action-btn'),

    audioToggleCorrectCheckbox: document.getElementById('audio-toggle-correct'),
    kanjiSettingsGroup: document.getElementById('kanji-settings-group'),
    answerSettingsGroup: document.getElementById('answer-settings-group'),
    kanjiPracticeToggle: document.getElementById('kanji-practice-toggle'),
    kanjiRevealToggle: document.getElementById('kanji-reveal-toggle'),
    kanjiInfoIcon: document.getElementById('kanji-info-icon'),
    kanjiTipBox: document.getElementById('kanji-tip-box'),
    srsInitialDelay: document.getElementById('srs-initial-delay'),
    srsFinalDelay: document.getElementById('srs-final-delay'),
};

// Shared answer flow (study_flow.js): retype after a miss, wait for Next, requeue
StudyFlow.init({ state: AppState, ui: UI, loadNext: () => loadNextQuestion(), flash: (el, c) => flashElementColor(el, c),
    clearFlash: el => clearElementFlash(el), ms });

// --- CORE ENGINE: SPACED REPETITION ---

// Standard Fisher-Yates Shuffle Algorithm for the active study queue
function shuffleArray(array) {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

// Course tabs: the class section ('kb1', window.KB1) and the public Kanji Course ('course', window.Course,
// round 9). Both run kb1_core.js on a bundle of the same shape.
function isCourseCat(c = AppState.currentCategory) { return c === 'kb1' || c === 'course'; }
// The Vocab Size tab (package 10, round 33): its own Start, test and result in #tab-vocabsize (vocab_test.js)
function isVocabSizeCat(c = AppState.currentCategory) { return c === 'vocabsize'; }
function activeCourse(c = AppState.currentCategory) {
    return c === 'kb1' ? (window.KB1 || null) : c === 'course' ? (window.Course || null) : null;
}

// Mode checks shared by the tabs. The 漢字基礎１ tab runs the same modes on class data.
// Verb groups (round 30, R29-5): "Group (I / II / III)" is a Target Form of Conjugation; the given form is shown.
// ('group' as a mode is only what an old save held; loadSettings turns it into Conjugation → Group.)
function isGroupMode() {
    if (AppState.currentCategory !== 'verb') return false;
    if (AppState.currentStudyMode === 'group') return true;
    return AppState.currentStudyMode === 'conjugation' &&
        document.querySelector('input[name="target-form"]:checked')?.value === 'group';
}
// The mode each tab starts in when it is shown (B0, round 30: Adjectives and Nouns set their own mode, so a
// Sentences Flash / Listening mode never carries over to them). Nouns: word → reading unless meaning → word is ticked.
function tabStudyMode(category) {
    const radio = name => document.querySelector(`input[name="${name}"]:checked`)?.value;
    if (category === 'sentence') return radio('sentence-study-mode') || 'reading';
    if (category === 'verb') return radio('verb-study-mode') || 'translation';
    if (category === 'adjective') return 'translation';
    if (category === 'noun') return radio('noun-study-mode') || 'word-reading';
    if (category === 'dev') return 'reading';
    if (isCourseCat(category)) return radio(`${category}-mode`) || 'kb1-reading-typed';
    if (category === 'jlpt') return 'jlpt-endless';
    if (category === 'vocabsize') return 'vocab-size';
    return AppState.currentStudyMode;
}
function isFlashMode() {
    return (AppState.currentCategory === 'sentence' || isCourseCat()) &&
        (AppState.currentStudyMode === 'flash' || AppState.currentStudyMode === 'listening');
}

// Manages the visibility of setting sections based on the selected study mode.
function updateModeUI() {
    const isVerbTab = AppState.currentCategory === 'verb';
    const isTranslation = AppState.currentStudyMode === 'translation';
    const isConjugation = AppState.currentStudyMode === 'conjugation';

    // These controls only exist within the Verbs tab
    if (isVerbTab) {
        if (UI.verbFormsContainer) {
            UI.verbFormsContainer.classList.toggle('hidden', !isTranslation);
        }
        UI.conjugationSettingsContainer.classList.toggle('hidden', !isConjugation);
    }

    // Toggle Flash/Listening settings specifically for the Sentences category
    if (UI.flashSettingsContainer) {
        const isFlashOrListening = isFlashMode();
        UI.flashSettingsContainer.classList.toggle('hidden', !isFlashOrListening);

        // Hide subsets specifically for Flash/Listening mode in Sentences tab
        if (UI.sentenceRangeSettingsGroup) {
            UI.sentenceRangeSettingsGroup.classList.toggle('hidden', isFlashOrListening);
        }
        
        // Hide speed multiplier specifically in Listening Mode
        const speedGroup = UI.flashSpeedSlider?.closest('.settings-group');
        if (speedGroup) {
            speedGroup.classList.toggle('hidden', AppState.currentStudyMode === 'listening');
        }
        
        // Hide flash display mode specifically in Listening Mode
        const displayModeGroup = document.querySelector('input[name="flash-display-mode"]')?.closest('.settings-group');
        if (displayModeGroup) {
            displayModeGroup.classList.toggle('hidden', AppState.currentStudyMode === 'listening');
        }
    }
    // Hide max length slider specifically for Reading mode
    if (UI.flashLengthSlider) {
        const lengthGroup = UI.flashLengthSlider.closest('.settings-group');
        if (lengthGroup) {
            lengthGroup.classList.toggle('hidden', !isFlashMode());
        }
    }

    // Nouns: the "kana-only words are skipped" note shows in word → reading only
    const nounKanaNote = document.getElementById('noun-kana-note');
    if (nounKanaNote) nounKanaNote.classList.toggle('hidden', AppState.currentStudyMode !== 'word-reading');

    // Toggle Final Review Delay visibility based on Kanji Practice Mode
    const finalDelayWrapper = document.getElementById('final-delay-wrapper');
    const kanjiToggle = document.getElementById('kanji-practice-toggle');
    
    if (finalDelayWrapper && kanjiToggle) {
        finalDelayWrapper.classList.toggle('hidden', kanjiToggle.checked);
    }
}

/**
 * Handles switching between study categories (Verbs, Adjectives, Nouns).
 */
function switchTab(category) {
    AppState.currentCategory = category;
    closeKanjiTaps();

    // Sync the study mode with the newly selected tab (every tab sets its own: round 30, B0)
    AppState.currentStudyMode = tabStudyMode(category);

    const targetId = (category === 'dev' || isCourseCat(category) || category === 'jlpt' || isVocabSizeCat(category)) ? `tab-${category}` : `tab-${category}s`;

    // Update active class on the tab buttons
    UI.tabBtns.forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === targetId);
    });

    // Toggle visibility of content wrappers
    [UI.tabVerbs, UI.tabAdjectives, UI.tabNouns, UI.tabSentences, UI.tabJlpt, UI.tabDev, UI.tabKb1, UI.tabCourse, UI.tabVocabSize].forEach(panel => {
        if (panel) panel.classList.toggle('hidden', panel.id !== targetId);
    });

    // Toggle visibility of specific settings groups for Sentences, Dev and 漢字基礎１ tabs
    const vocabSize = isVocabSizeCat(category);
    const hideCommonGroups = category === 'sentence' || category === 'dev' || isCourseCat(category) || category === 'jlpt' || vocabSize;
    [UI.jlptSettingsGroup, UI.subsetSettingsGroup, UI.audioSettingsGroup, UI.kanjiSettingsGroup, UI.answerSettingsGroup].forEach(group => {
        if (group) group.classList.toggle('hidden', hideCommonGroups);
    });
    // Vocab Size has its own Start inside the panel: the shared Start, estimator and SRS settings are hidden there
    [UI.startBtn, UI.estimatorText, document.getElementById('srs-settings-group')].forEach(el => {
        if (el) el.classList.toggle('hidden', vocabSize);
    });
    if (vocabSize && window.VocabTest) window.VocabTest.open();
    // "Show furigana" (package 11) applies to the JLPT and Kanji Course tabs only
    const furiGroup = document.getElementById('furigana-settings-group');
    if (furiGroup) furiGroup.classList.toggle('hidden', !(category === 'jlpt' || category === 'course'));
    // Class questions read the answer aloud like the vocabulary tabs, so keep the audio options there
    if (isCourseCat(category) && UI.audioSettingsGroup) UI.audioSettingsGroup.classList.remove('hidden');
    // Endless: the shared controls move into the visible tab; the JLPT word list loads the first time its tab is shown
    if (window.Endless) {
        if (category === 'jlpt') window.Endless.jlptShown();
        else if (category === 'kb1') window.Endless.attachShared('kb1');     // class only (Endless is paused for the course)
    }
    // Kanji Course: meta + index load the first time its tab is shown (the level files only on Start)
    if (category === 'course' && window.Course && window.Course.open) window.Course.open();

    // Refresh the UI state for the selected category
    renderSubsetCheckboxes();
    updateModeUI();
    saveSettings();
    updateLiveEstimator();
}


// Renders one "known words" list (check to exclude): a filter box, then one checkbox per word.
// Used by the Verbs/Adjectives/Nouns tabs and by the 漢字基礎１ tab (class words, same format).
function renderMasterList(container, words, label, labelFn) {
    if (!container) return;
    const describe = labelFn || (word => `${word.base.kana} (${word.meaning})`);
    container.innerHTML = `
        <div style="grid-column: 1 / -1; margin-bottom: 1rem; width: 100%; display: flex; flex-direction: column; gap: 0.5rem;">
            <input type="text" class="answer-input master-list-filter" 
                   placeholder="Filter ${label} by word or meaning..." 
                   style="text-align: left; font-size: 1rem; padding: 0.6rem 1rem;">
            <label class="checkbox-label kana-toggle-label" style="font-size: 0.85rem; color: var(--text-secondary); width: fit-content;">
                <input type="checkbox" class="kana-toggle" checked>
                <span class="custom-checkbox" style="width: 16px; height: 16px;"></span>
                Use Kana Input
            </label>
        </div>
    `;
    const escape = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    container.insertAdjacentHTML('beforeend', words.map(word => `
        <label class="checkbox-label active-option">
            <input type="checkbox" class="known-word-toggle" value="${escape(word.id)}" ${AppState.knownWords.has(word.id) ? 'checked' : ''}>
            <span class="custom-checkbox"></span>
            ${escape(describe(word))}
        </label>
    `).join(''));

    const filterInput = container.querySelector('.master-list-filter');
    const kanaToggle = container.querySelector('.kana-toggle');

    // Enable Japanese IME Support
    wanakana.bind(filterInput, { IMEMode: true });

    kanaToggle.addEventListener('change', (e) => {
        if (e.target.checked) {
            wanakana.bind(filterInput, { IMEMode: true });
        } else {
            wanakana.unbind(filterInput);
        }
    });

    filterInput.addEventListener('input', (e) => {
        const term = e.target.value.toLowerCase().trim();
        container.querySelectorAll('.checkbox-label:not(.kana-toggle-label)').forEach(lbl => {
            lbl.classList.toggle('hidden', !lbl.textContent.toLowerCase().includes(term));
        });
    });
}

 // Renders the master vocabulary lists for all categories to allow word exclusion
// (the N5–N4 words, plus the words of each ticked N3–N1 level once loaded).
function renderMasterLists() {
    const lv = new Set(activeJlptLevels());
    const shown = w => !VOCAB_LAZY.includes(w.jlptLevel) || lv.has(w.jlptLevel);
    renderMasterList(document.getElementById('master-list-verbs'), AppState.omniDatabase.filter(w => w.type === 'verb' && shown(w)), 'verbs');
    renderMasterList(document.getElementById('master-list-adjectives'), AppState.omniDatabase.filter(w => w.type === 'adjective' && shown(w)), 'adjectives');
    renderMasterList(document.getElementById('master-list-nouns'), AppState.omniDatabase.filter(w => w.type === 'noun' && shown(w)), 'nouns');
}

// --- Verbs / Adjectives / Nouns: the N3–N1 words (package 7) ---
// data.json (N5–N4) loads with the page; vocab/N3.json, N2.json and N1.json load only when their box in the top "JLPT Level"
// row is ticked (before a session starts). A level that fails is skipped this session and tried again at the next Start.
// VOCAB_V = the shared build of the four files (the first 10 hex of the sha256 of their bytes; checked by test_main_vocab.py
// and test_main.py). sw.js keeps vocab/N*.json cache-first per ?v= (DATA_PATH) and precaches data.json?v=<VOCAB_V>.
const VOCAB_V = 'a3ab7eba6b';
const VOCAB_LAZY = ['N3', 'N2', 'N1'];
const vocabLevels = { loaded: new Set(), loading: new Map(), failed: new Set() };

function activeJlptLevels() {
    return Array.from(UI.jlptCheckboxes).filter(cb => cb.checked).map(cb => cb.dataset.jlptTarget);
}

function loadVocabLevel(lv) {
    if (vocabLevels.loaded.has(lv)) return Promise.resolve(true);
    if (!vocabLevels.loading.has(lv)) {
        vocabLevels.loading.set(lv, fetch(`vocab/${lv}.json?v=${VOCAB_V}`)
            .then(r => { if (!r.ok) throw new Error(`vocab/${lv}.json: HTTP ${r.status}`); return r.json(); })
            .then(rows => {
                if (!vocabLevels.loaded.has(lv)) AppState.omniDatabase = AppState.omniDatabase.concat(rows.filter(w => w.jlptLevel === lv));
                vocabLevels.loaded.add(lv);
                vocabLevels.failed.delete(lv);
                return true;
            })
            .catch(() => { vocabLevels.failed.add(lv); return false; })
            .finally(() => { vocabLevels.loading.delete(lv); }));
    }
    return vocabLevels.loading.get(lv);
}

// Loads the ticked N3–N1 levels that aren't loaded (or failed) yet; null when there is nothing to load.
function ensureVocabLevels() {
    const need = activeJlptLevels().filter(lv => VOCAB_LAZY.includes(lv) && !vocabLevels.loaded.has(lv) && !vocabLevels.failed.has(lv));
    if (!need.length) return null;
    const p = Promise.all(need.map(loadVocabLevel)).then(() => {
        renderSubsetCheckboxes();
        renderMasterLists();
        updateLiveEstimator();
    });
    updateLiveEstimator();
    return p;
}

// N3–N1 nouns have no topic group (subType "noun"): they follow the level only. The other groups filter as before.
function inActiveGroups(word, activeGroups) {
    return (word.type === 'noun' && word.subType === 'noun') || activeGroups.includes(word.subType);
}

// Other accepted answers in Verbs / Adjectives / Nouns (meaning → word): for the dictionary form, the word's other readings
// (alt: the same dictionary entry); and the same form of every other word of the tab with the identical meaning (P7-6).
// Never alt readings for a conjugated form.
function mainMeaningIndex() {
    const index = new Map();
    for (const w of AppState.omniDatabase) {
        const k = `${w.type}\t${w.meaning}`;
        if (!index.has(k)) index.set(k, []);
        index.get(k).push(w);
    }
    return index;
}

function mainAcceptAnswers(word, formKey, index) {
    const out = new Set();
    if (formKey === 'base') (word.alt || []).forEach(a => out.add(a));
    for (const o of index.get(`${word.type}\t${word.meaning}`) || []) {
        if (o === word) continue;
        const f = formKey === 'base' ? o.base : (o.forms && o.forms[formKey]);
        if (!f) continue;
        if (f.kana) out.add(f.kana);
        if (f.kanji) out.add(f.kanji);
        if (f.romaji) out.add(f.romaji.toLowerCase());
    }
    return Array.from(out);
}

// Nouns (round 30). A spelling with a kanji: word → reading asks only these (kana-only nouns are skipped).
const hasKanjiChar = s => /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff々]/.test(s || '');
// Spellings shared by 2+ noun rows of the loaded levels (Nouns sessions load all of N5–N1 first): their word → reading
// prompt shows the meaning, so the reading asked for is clear (生 なま / せい).
function sharedNounSpellings() {
    const n = new Map();
    for (const w of AppState.omniDatabase) if (w.type === 'noun' && w.base.kanji) n.set(w.base.kanji, (n.get(w.base.kanji) || 0) + 1);
    return new Set([...n].filter(([, c]) => c > 1).map(([k]) => k));
}
// Meaning → word synonyms (Rule A, R29-4): a noun card also accepts every other noun row (N5–N1) one of whose meaning
// items equals the card's first meaning item, case-folded (朝 "morning" accepts 午前 "morning; a.m."). Nouns only.
const meaningItems = m => String(m || '').split(';').map(x => x.trim().toLowerCase()).filter(Boolean);
function nounSynonymIndex() {
    const index = new Map();
    for (const w of AppState.omniDatabase) {
        if (w.type !== 'noun') continue;
        for (const it of new Set(meaningItems(w.meaning))) {
            if (!index.has(it)) index.set(it, []);
            index.get(it).push(w);
        }
    }
    return index;
}
function nounSynonymAnswers(word, index) {
    const out = new Set();
    for (const o of index.get(meaningItems(word.meaning)[0]) || []) {
        if (o === word) continue;
        if (o.base.kana) out.add(o.base.kana);
        if (o.base.kanji) out.add(o.base.kanji);
        if (o.base.romaji) out.add(o.base.romaji.toLowerCase());
    }
    return out;
}

// Renders the 110 Sentence Subsets into the exclusion master list.
function renderSentenceMasterList() {
    const container = document.getElementById('master-list-sentences');
    if (!container) return;
    
    const html = [];
    for (let i = 1; i <= 110; i++) {
        const isChecked = AppState.masteredSubsets.has(i.toString());
        html.push(`
            <label class="checkbox-label active-option">
                <input type="checkbox" class="mastered-subset-toggle" value="${i}" ${isChecked ? 'checked' : ''}>
                <span class="custom-checkbox"></span>
                Subset ${i}
            </label>
        `);
    }
    container.innerHTML = html.join('');
}

// Dynamically builds the subset checkboxes based on active JLPT and Verb Group filters.
function renderSubsetCheckboxes() {
    if (!AppState.omniDatabase) return;

    // Handle Sentences, Dev and 漢字基礎１ category transition
    if (AppState.currentCategory === 'sentence' || AppState.currentCategory === 'dev' || isCourseCat() || AppState.currentCategory === 'jlpt' || isVocabSizeCat()) {
        // UI is now handled statically by the number inputs in HTML
        return;
    }

    // Get filtering criteria configuration for the current tab
    const panelMap = {
        'verb': { panel: UI.tabVerbs, selector: '[data-group-target]', attr: 'groupTarget' },
        'adjective': { panel: UI.tabAdjectives, selector: '[data-adj-group]', attr: 'adjGroup' },
        'noun': { panel: UI.tabNouns, selector: '[data-noun-group]', attr: 'nounGroup' }
    };
    const config = panelMap[AppState.currentCategory];

    const activeLevels = Array.from(UI.jlptCheckboxes).filter(cb => cb.checked).map(cb => cb.dataset.jlptTarget);
    const activeGroups = Array.from(config.panel.querySelectorAll(config.selector))
        .filter(cb => cb.checked)
        .map(cb => cb.dataset[config.attr]);

    // 1. Filter
    let filtered = AppState.omniDatabase.filter(word => 
        word.type === AppState.currentCategory &&
        activeLevels.includes(word.jlptLevel) && 
        inActiveGroups(word, activeGroups)
    );

    // 2. Alphabetical Sort
    filtered.sort((a, b) => a.base.romaji.localeCompare(b.base.romaji));

    // 3. Seeded Shuffle
    filtered = seededShuffle(filtered, 12345);

    // 4. Calculate Chunks
    const totalWords = filtered.length;
    const chunkSize = 10;
    const chunks = Math.ceil(totalWords / chunkSize);

    // 5. Render Checkboxes
    UI.subsetContainer.innerHTML = '';
    
    let settingsState = {};
    try {
        const savedData = localStorage.getItem('japaneseStudyApp_Settings');
        if (savedData) settingsState = JSON.parse(savedData);
    } catch (error) {
        console.warn('Failed to parse settings from localStorage for subset rendering.', error);
    }

    const htmlArray = [];
    for (let i = 0; i < chunks; i++) {
        const start = i * chunkSize + 1;
        const end = Math.min((i + 1) * chunkSize, totalWords);
        const label = `${start}-${end}`;
        const cbId = `subset-${AppState.currentCategory}-${i}`;   // per tab (older versions shared subset-<i>)
        
        // Restore saved subset state, default to true if not found
        const isChecked = settingsState[cbId] !== undefined ? settingsState[cbId] : true;

        const html = `
            <label class="checkbox-label active-option">
                <input type="checkbox" id="${cbId}" data-subset-index="${i}" ${isChecked ? 'checked' : ''}>
                <span class="custom-checkbox"></span>
                ${label}
            </label>
        `;
        htmlArray.push(html);
    }
    UI.subsetContainer.innerHTML = htmlArray.join('');
}

// Helper to retrieve the active chunked vocabulary list based on all filters.
function getFilteredAndChunkedVocab() {
    if (!AppState.omniDatabase) return [];

    if (AppState.currentCategory === 'sentence' || AppState.currentCategory === 'dev' || isCourseCat() || AppState.currentCategory === 'jlpt' || isVocabSizeCat()) {
        return [];
    }

    const panelMap = {
        'verb': { panel: UI.tabVerbs, selector: '[data-group-target]', attr: 'groupTarget' },
        'adjective': { panel: UI.tabAdjectives, selector: '[data-adj-group]', attr: 'adjGroup' },
        'noun': { panel: UI.tabNouns, selector: '[data-noun-group]', attr: 'nounGroup' }
    };
    const config = panelMap[AppState.currentCategory];

    const activeLevels = Array.from(UI.jlptCheckboxes).filter(cb => cb.checked).map(cb => cb.dataset.jlptTarget);
    const activeGroups = Array.from(config.panel.querySelectorAll(config.selector))
        .filter(cb => cb.checked)
        .map(cb => cb.dataset[config.attr]);

    let filtered = AppState.omniDatabase.filter(word => 
        word.type === AppState.currentCategory &&
        activeLevels.includes(word.jlptLevel) && 
        inActiveGroups(word, activeGroups)
    );

    // Apply strict sorting and deterministic shuffling
    filtered.sort((a, b) => a.base.romaji.localeCompare(b.base.romaji));
    filtered = seededShuffle(filtered, 12345);

    // Filter by active subsets
    const subsetCheckboxes = document.querySelectorAll('[data-subset-index]');
    const activeSubsets = Array.from(subsetCheckboxes)
        .filter(cb => cb.checked)
        .map(cb => parseInt(cb.dataset.subsetIndex, 10));

    const chunkSize = 10;
    filtered = filtered.filter((word, index) => {
        const chunkIndex = Math.floor(index / chunkSize);
        return activeSubsets.includes(chunkIndex);
    });

    // 6. Exclude known words
    filtered = filtered.filter(word => !AppState.knownWords.has(word.id));

    return filtered;
}


// Calculates the expected number of flashcards based on current settings.

function updateLiveEstimator() {
    UI.startBtn.disabled = false;
    if (isVocabSizeCat()) return;          // Vocab Size: no shared Start (vocab_test.js)
    // --- JLPT (Endless over the public JLPT words): Start waits for the word list and a ticked level ---
    if (AppState.currentCategory === 'jlpt') {
        const e = window.Endless ? window.Endless.jlptEstimate() : { html: 'Loading the word list…', canStart: false };
        UI.estimatorText.innerHTML = e.html;
        UI.startBtn.disabled = !e.canStart;
        return;
    }
    // --- 漢字基礎１ CATEGORY ESTIMATOR ---
    if (isCourseCat()) {
        UI.estimatorText.innerHTML = activeCourse() ? activeCourse().estimateHtml() : 'Estimated Flashcards: <span>Locked</span>';
        return;
    }

    // --- DEV CATEGORY ESTIMATOR ---
    if (AppState.currentCategory === 'dev') {
        if (!AppState.isDevUnlocked || !AppState.devSubsets || AppState.devSubsets.length === 0) {
            UI.estimatorText.innerHTML = `Estimated Flashcards: <span>Locked</span>`;
            return;
        }

        const isDevSingle = UI.devSubsetSingle ? UI.devSubsetSingle.checked : (UI.settingsSection.querySelector('input[name="dev-subset-mode"]:checked')?.value === 'single');
        let startVal = parseInt(UI.devSubsetStart?.value, 10) || 1;
        let endVal = isDevSingle ? startVal : (parseInt(UI.devSubsetEnd?.value, 10) || startVal);

        // Clamp to 1-42
        startVal = Math.max(1, Math.min(42, startVal));
        endVal = Math.max(1, Math.min(42, endVal));

        if (startVal > endVal) {
            const temp = startVal;
            startVal = endVal;
            endVal = temp;
        }

        let estimatedCount = 0;
        for (let s = startVal; s <= endVal; s++) {
            if (!AppState.devMasteredSubsets.has(s.toString())) {
                const subset = AppState.devSubsets[s - 1];
                if (subset) {
                    estimatedCount += subset.length;
                }
            }
        }
        UI.estimatorText.innerHTML = `Estimated Flashcards: <span>${estimatedCount}</span>`;
        return;
    }

    // --- SENTENCE CATEGORY ESTIMATOR ---
    if (AppState.currentCategory === 'sentence') {
        if (AppState.currentStudyMode === 'flash' || AppState.currentStudyMode === 'listening') {
            UI.estimatorText.innerHTML = 'Estimated Flashcards: <span>Endless</span>';
            return;
        }

        const isSingleMode = UI.settingsSection.querySelector('input[name="subset-mode"]:checked')?.value === 'single';
        let startVal = parseInt(UI.sentenceSubsetStart.value, 10);
        let endVal = isSingleMode ? startVal : parseInt(UI.sentenceSubsetEnd.value, 10);
        if (isNaN(endVal)) endVal = startVal;

        // Auto-swap for the estimate math if entered backwards
        if (startVal > endVal) {
            const temp = startVal;
            startVal = endVal;
            endVal = temp;
        }
        
        let estimatedCount = 0;
        if (!isNaN(startVal)) {
            let activeSubsets = 0;
            for (let s = startVal; s <= endVal; s++) {
                if (!AppState.masteredSubsets.has(s.toString())) {
                    activeSubsets++;
                }
            }
            estimatedCount = activeSubsets * 9; // 3 groups * 3 sentences
        }
        UI.estimatorText.innerHTML = `Estimated Flashcards: <span>${estimatedCount}</span>`;
        return;
    }

    // --- VOCABULARY CATEGORY ESTIMATOR ---
    // (N3–N1: "Loading N3 words…" while a ticked level loads; a level that failed is named and skipped)
    const loadingLv = activeJlptLevels().filter(lv => vocabLevels.loading.has(lv));
    if (loadingLv.length) {
        UI.estimatorText.innerHTML = `Loading ${loadingLv.join(', ')} words…`;
        UI.startBtn.disabled = true;
        return;
    }
    const failedLv = activeJlptLevels().filter(lv => vocabLevels.failed.has(lv));
    const failedNote = failedLv.length ? `<br><span class="vocab-load-failed" style="font-size: 0.85rem; color: var(--error-color);">Couldn't load the ${failedLv.join(', ')} words: skipped this session (tried again at the next Start).</span>` : '';
    const isGroupActive = isGroupMode();
    const filteredVocab = getFilteredAndChunkedVocab();

    let estimatedCount = 0;

    if (isGroupActive) {
        estimatedCount = filteredVocab.length;
    } else {
        const panelMap = {
            'verb': { panel: UI.tabVerbs, selector: '[data-form-target]', attr: 'formTarget' },
            'adjective': { panel: UI.tabAdjectives, selector: '[data-adj-form]', attr: 'adjForm' },
            'noun': { panel: UI.tabNouns, selector: null, attr: null }
        };
        const config = panelMap[AppState.currentCategory];

        const activeForms = config.selector ? Array.from(config.panel.querySelectorAll(config.selector))
            .filter(cb => cb.checked)
            .map(cb => cb.dataset[config.attr]) : ['base'];
        const nounReading = AppState.currentCategory === 'noun' && AppState.currentStudyMode === 'word-reading';

        filteredVocab.forEach(word => {
            if (nounReading && !hasKanjiChar(word.base.kanji)) return;   // kana-only nouns are skipped in word → reading
            activeForms.forEach(formKey => {
                const targetForm = formKey === 'base' ? word.base : (word.forms ? word.forms[formKey] : null);
                if (targetForm && (targetForm.kana || targetForm.romaji)) {
                    estimatedCount++;
                }
            });
        });
    }

    UI.estimatorText.innerHTML = `Estimated Flashcards: <span>${estimatedCount}</span>` + failedNote;
}


// --- QUESTION BUILDERS ---
// Shared by the vocabulary tabs, Sentences/Dev and 漢字基礎１. Each takes entries in the app's own
// formats (data.json words, sentence_data.json sentences) and returns study-queue questions.

// Flash & Listening: an endless queue of sentences (sentence_data.json format), limited by the
// Max Character Length setting, with recently seen ones moved to the back.
function buildFlashQuestions(sentenceList) {
    let sentences = [...sentenceList];
    
    // Filter out sentences longer than user-defined characters (ignoring punctuation)
    const maxLen = parseInt(UI.flashLengthNumber.value, 10) || 15;
    const cleanPunctuation = (str) => str.replace(/[。、？！\.\?!, ]/g, '');
    sentences = sentences.filter(s => cleanPunctuation(s.japanese_reading).length <= maxLen);
    
    // Retrieve memory of recently seen cards
    let flashMemory = [];
    try {
        flashMemory = JSON.parse(localStorage.getItem('japaneseStudyApp_FlashMemory') || '[]');
    } catch (e) {}

    // Shuffle all valid sentences randomly
    sentences = shuffleArray(sentences);
    
    // Push recently seen sentences to the back of the queue
    sentences.sort((a, b) => {
        const aSeen = flashMemory.includes(a.id) ? 1 : 0;
        const bSeen = flashMemory.includes(b.id) ? 1 : 0;
        return aSeen - bSeen; 
    });

    // Map to the study queue format
    const rawQuestions = sentences.map(item => {
        const displayMode = UI.settingsSection.querySelector('input[name="flash-display-mode"]:checked')?.value || 'kana';
        const flashContent = displayMode === 'kana' ? item.japanese_reading : item.japanese_text;

        return {
            type: 'sentence',
            wordId: item.id,
            flashContent: flashContent,
            promptText: AppState.currentStudyMode === 'listening' ? `Listen and type the sentence:` : `Type the sentence you saw:`,
            correctAnswerKana: cleanPunctuation(item.japanese_reading),
            correctAnswerRomaji: '___NO_ROMAJI___',
            readText: item.japanese_reading,
            step: 0
        };
    });
    
    AppState.originalTotal = '∞';
    return rawQuestions;
}

// Sentence reading (Sentences, Dev and 漢字基礎１): one sentence in sentence_data.json format.
function buildReadingQuestion(item, extra = {}) {
    return Object.assign({
        type: 'sentence',
        wordId: item.id,
        flashContent: item.japanese_reading,
        components: item.components, // Pass components down
        japaneseText: item.japanese_text, // Pass base text
        promptText: 'Type the kana reading. Use "-" to skip a word.',
        correctAnswerKana: item.japanese_reading.replace(/[。、？！\.\?!, ]/g, ''),
        correctAnswerRomaji: '___NO_ROMAJI___',
        readText: item.japanese_reading,
        step: 0
    }, extra);
}

// Verb group identification (Verbs tab: Conjugation with the Target Form "Group"): words in data.json format.
// givenKey = the Given Form shown (base = dictionary form, as before; masu, te, ta, nai). A word without it is left out.
function buildGroupQuestions(words, givenKey = 'base') {
    return words.flatMap(word => {
        const form = givenKey === 'base' ? word.base : (word.forms && word.forms[givenKey]);
        if (!form || !form.kana) return [];
        const exceptionMarker = word.isException ? ' ⚠️' : '';
        return [{
            wordId: word.id,
            formKey: 'base', 
            promptText: `Identify Group: <span>${form.kana} (${word.meaning})${exceptionMarker}</span>`,
            correctAnswer: word.subType,
            step: 0
        }];
    });
}

// Meaning -> word, typed (Nouns tab, 漢字基礎１): words in data.json format.
function buildNounQuestions(words) {
    return words.map(word => ({
        wordId: word.id,
        formKey: 'base',
        promptText: `Translate: <span>${word.meaning}</span>`,
        correctAnswerKana: word.base.kana,
        correctAnswerRomaji: word.base.romaji,
        readText: word.base.kana,
        kanjiText: word.base.kanji || '',
        step: 0
    }));
}

// Nouns, word → reading (round 30, the Nouns default): the spelling is shown, its reading is typed (kana or romaji).
// Accepted besides: the row's alt readings only (another word's reading is wrong here). kanjiText '' so that typing the
// shown kanji back is not "correct" and neither Kanji Practice nor Quick Reveal fires. Kana-only nouns are skipped.
// shared = spellings with 2+ noun rows: the prompt adds the meaning in small text.
function buildNounReadingQuestions(words, shared) {
    const esc = KB1Core.escapeHtml;
    return words.filter(w => hasKanjiChar(w.base.kanji)).map(word => {
        const alt = word.alt || [];
        const accept = [...alt, ...alt.map(a => wanakana.toRomaji(a).toLowerCase())];
        const hint = shared && shared.has(word.base.kanji)
            ? `<div class="noun-reading-hint" style="font-size: 0.95rem; color: var(--text-secondary); margin-top: 0.3rem;">${esc(word.meaning)}</div>` : '';
        return {
            ...(accept.length ? { acceptAnswers: accept } : {}),
            wordId: word.id,
            formKey: 'base',
            promptText: `Type the reading: <span lang="ja">${esc(word.base.kanji)}</span>${hint}`,
            correctAnswerKana: word.base.kana,
            correctAnswerRomaji: word.base.romaji,
            readText: word.base.kana,
            kanjiText: '',
            meaning: word.meaning,
            nounReading: true,
            step: 0
        };
    });
}

// Parses settings, filters omniDatabase, and builds the study queue.

function initializeSession(opts) {
    if (isVocabSizeCat()) return;          // Vocab Size runs its own test (vocab_test.js)
    // Verbs / Adjectives / Nouns: load the ticked N3–N1 levels first (a level that failed is tried again at each Start)
    if (['verb', 'adjective', 'noun'].includes(AppState.currentCategory) && !(opts && opts.vocabReady)) {
        vocabLevels.failed.clear();
        const p = ensureVocabLevels();
        if (p) {
            UI.startBtn.disabled = true;
            p.then(() => { UI.startBtn.disabled = false; initializeSession({ vocabReady: true }); });
            return;
        }
    }
    // Nouns: the shared-spelling hints (word → reading) and the synonym answers (meaning → word) look at every noun row of
    // N5–N1, so the N3–N1 files load first (cache first; a level that fails is left out of these lookups only)
    if (AppState.currentCategory === 'noun' && !(opts && opts.nounsReady)) {
        const rest = VOCAB_LAZY.filter(lv => !vocabLevels.loaded.has(lv));
        if (rest.length) {
            UI.startBtn.disabled = true;
            Promise.all(rest.map(loadVocabLevel)).then(() => {
                UI.startBtn.disabled = false;
                initializeSession({ vocabReady: true, nounsReady: true });
            });
            return;
        }
    }
    const isGroupActive = isGroupMode();
    // Verbs / Adjectives / Nouns typed modes: load the kanji cards in the background (shown after an answer)
    if (['verb', 'adjective', 'noun'].includes(AppState.currentCategory) && !isGroupActive) ensureKanjiInfo();
    const isConjugationActive = AppState.currentStudyMode === 'conjugation' && AppState.currentCategory === 'verb';
    const filteredVocab = getFilteredAndChunkedVocab();
    let rawQuestions = [];
    // Reset the "endless" marker a previous Flash/Listening session may have left behind
    AppState.originalTotal = 0;

    // --- JLPT tab: Endless over the public JLPT words (endless.js); no class data involved ---
    if (AppState.currentCategory === 'jlpt') {
        const js = window.Endless ? window.Endless.jlptSource() : null;
        if (js) window.Endless.start(js);
        return;
    }
    // --- 漢字基礎１ (class section): the class data is in the app's own formats, so the existing
    // modes use the shared builders; only the class-only modes come from kb1_core.js ---
    if (isCourseCat()) {
        // Endless mode runs its own session screen (endless.js); nothing else here changes.
        if (AppState.currentStudyMode === 'kb1-endless') {
            const es = activeCourse() && window.Endless ? activeCourse().endlessSource() : null;
            if (es) window.Endless.start(es);
            return;
        }
        // Kanji Course: fetch the level files of the ticked Units first, then start
        const C = activeCourse();
        if (C && C.prepare && !C.ready() && C.options().steps.length) {
            UI.startBtn.disabled = true;
            C.prepare().then(ok => { UI.startBtn.disabled = false; if (ok && C.ready()) initializeSession(); });
            return;
        }
        const src = C ? C.source() : null;
        if (!src) return;
        const mode = AppState.currentStudyMode;
        if (mode === 'translation') rawQuestions = buildNounQuestions(src.words);
        else if (mode === 'reading') rawQuestions = src.sentences.map(s => buildReadingQuestion(s, {
            englishTranslation: s.english_translation, showTranslation: true }));
        else rawQuestions = KB1Core.buildQueue(src, mode, src.opts);
        startExamState(mode === 'kb1-exam' ? src.opts : null);
    } else
    // --- NEW SENTENCE GATHERING LOGIC ---
    if (AppState.currentCategory === 'sentence') {
        
        if (AppState.currentStudyMode === 'flash' || AppState.currentStudyMode === 'listening') {
            // --- ENDLESS FLASH / LISTENING LOGIC ---
            rawQuestions = buildFlashQuestions(AppState.sentenceDatabase);

        } else {
            // --- RANGE SELECTION LOGIC (For Reading Mode) ---
            const isSingleMode = UI.settingsSection.querySelector('input[name="subset-mode"]:checked')?.value === 'single';
            let startVal = parseInt(UI.sentenceSubsetStart.value, 10);
            let endVal = isSingleMode ? startVal : parseInt(UI.sentenceSubsetEnd.value, 10);
            
            if (isNaN(startVal)) {
                alert("Please enter a Subset number.");
                return;
            }
            
            if (isNaN(endVal)) endVal = startVal;

            // Silently swap if the user entered them backwards
            if (startVal > endVal) {
                const temp = startVal;
                startVal = endVal;
                endVal = temp;
                
                // Update the UI so it visually corrects itself (only if they are actually in range mode)
                if (!isSingleMode) {
                    UI.sentenceSubsetStart.value = startVal;
                    UI.sentenceSubsetEnd.value = endVal;
                    saveSettings();
                }
            }

            if (startVal < 1 || endVal > 110) {
                alert("Please enter a valid subset range (1 - 110).");
                return;
            }

            // Record History
            updateSentenceHistory(startVal, endVal);

            let selectedGroups = [];
            
            // Subsets are 1-indexed for the user. Translate them to 0-index.
            // 1 Subset = 3 Groups
            // Subsets are 1-indexed for the user. Translate them to 0-index.
            // 1 Subset = 3 Groups
            for (let subset = startVal; subset <= endVal; subset++) {
                // --- EXCLUSION LOGIC ---
                if (AppState.masteredSubsets.has(subset.toString())) continue; 

                const groupStartIndex = (subset - 1) * 3;
                
                const group1 = AppState.sentenceGroups[groupStartIndex];
                const group2 = AppState.sentenceGroups[groupStartIndex + 1];
                const group3 = AppState.sentenceGroups[groupStartIndex + 2];
                
                if (group1) selectedGroups.push(group1);
                if (group2) selectedGroups.push(group2);
                if (group3) selectedGroups.push(group3);
            }

            if (selectedGroups.length === 0) {
                alert("No sentences found in this range.");
                return;
            }

            // Randomize groups
            selectedGroups = shuffleArray(selectedGroups);

            rawQuestions = selectedGroups.flatMap(group => {
                const shuffledGroup = shuffleArray(group);
                return shuffledGroup.map(item => buildReadingQuestion(item));
            });
        }
    } else if (AppState.currentCategory === 'dev') {
        if (!AppState.isDevUnlocked || !AppState.devSubsets || AppState.devSubsets.length === 0) {
            alert("Please unlock the Dev Sandbox first.");
            return;
        }

        const isDevSingle = UI.devSubsetSingle ? UI.devSubsetSingle.checked : (UI.settingsSection.querySelector('input[name="dev-subset-mode"]:checked')?.value === 'single');
        let startVal = parseInt(UI.devSubsetStart?.value, 10) || 1;
        let endVal = isDevSingle ? startVal : (parseInt(UI.devSubsetEnd?.value, 10) || startVal);

        // Clamp both values between 1 and 42
        startVal = Math.max(1, Math.min(42, startVal));
        endVal = Math.max(1, Math.min(42, endVal));

        // Silently swap if entered backwards
        if (startVal > endVal) {
            const temp = startVal;
            startVal = endVal;
            endVal = temp;
            if (!isDevSingle && UI.devSubsetStart && UI.devSubsetEnd) {
                UI.devSubsetStart.value = startVal;
                UI.devSubsetEnd.value = endVal;
                saveSettings();
            }
        }

        // Record History
        updateDevSentenceHistory(startVal, endVal);

        let selectedSubsets = [];
        for (let s = startVal; s <= endVal; s++) {
            if (AppState.devMasteredSubsets.has(s.toString())) continue;
            const subset = AppState.devSubsets[s - 1];
            if (subset) selectedSubsets.push(subset);
        }

        if (selectedSubsets.length === 0) {
            alert("No sentences found in this range or all selected subsets are excluded.");
            return;
        }

        selectedSubsets = shuffleArray(selectedSubsets);

        rawQuestions = selectedSubsets.flatMap(subset => {
            const shuffledSubset = shuffleArray(subset);
            return shuffledSubset.map(item => buildReadingQuestion(item, {
                englishTranslation: item.english_meaning || item.english || ''
            }));
        });
    } else if (isGroupActive) {
        // --- MODE 1: Verb groups (Conjugation, Target Form "Group"; the Given Form is shown) ---
        const givenKey = AppState.currentStudyMode === 'conjugation'
            ? (UI.settingsSection.querySelector('input[name="given-form"]:checked')?.value || 'base') : 'base';
        rawQuestions = buildGroupQuestions(filteredVocab, givenKey);
    } else if (isConjugationActive) {
        // --- MODE 2: Verb Conjugation (Single Form to Form) ---
        const givenKey = UI.settingsSection.querySelector('input[name="given-form"]:checked')?.value;
        const targetKey = UI.settingsSection.querySelector('input[name="target-form"]:checked')?.value;
        const formNameMap = { 'base': 'Dictionary', 'masu': 'Masu', 'te': 'Te', 'ta': 'Ta', 'nai': 'Nai' };

        if (!givenKey || !targetKey || givenKey === targetKey) {
            alert("Please ensure you have selected two different forms for conjugation.");
            return;
        }

        filteredVocab.forEach(word => {
            const givenForm = givenKey === 'base' ? word.base : (word.forms ? word.forms[givenKey] : null);
            const targetForm = targetKey === 'base' ? word.base : (word.forms ? word.forms[targetKey] : null);
            if (!givenForm || !targetForm) return;

            rawQuestions.push({
                wordId: word.id,
                formKey: targetKey,
                promptText: `Conjugate: <span>${givenForm.kana} &rarr; ${formNameMap[targetKey]}</span>`,
                correctAnswerKana: targetForm.kana,
                correctAnswerRomaji: targetForm.romaji,
                readText: targetForm.kana,
                kanjiText: targetForm.kanji || '',
                step: 0
            });
        });
    } else if (AppState.currentCategory === 'noun' && AppState.currentStudyMode !== 'translation') {
        // --- MODE 3a: Nouns, word → reading (the default since round 30) ---
        rawQuestions = buildNounReadingQuestions(filteredVocab, sharedNounSpellings());
    } else if (AppState.currentCategory === 'noun') {
        // --- MODE 3b: Nouns, meaning → word: alt, identical meanings (P7-6) and Rule A synonyms (R29-4) ---
        const index = mainMeaningIndex();
        const syn = nounSynonymIndex();
        rawQuestions = buildNounQuestions(filteredVocab);
        rawQuestions.forEach((q, i) => {
            const w = filteredVocab[i];
            const accept = new Set(mainAcceptAnswers(w, 'base', index));
            nounSynonymAnswers(w, syn).forEach(a => accept.add(a));
            // the card's own word (and its alt readings): an accepted answer outside these gets the "Also right" note
            const own = [w.base.kana, w.base.kanji, String(w.base.romaji || '').toLowerCase(), ...(w.alt || [])].filter(Boolean);
            own.forEach(a => accept.delete(a));
            (w.alt || []).forEach(a => accept.add(a));
            if (accept.size) q.acceptAnswers = Array.from(accept);
            q.ownAnswers = own;
        });
    } else {
        // --- MODE 4: Translation (Verbs/Adjectives) ---
        const activeForms = AppState.currentCategory === 'verb'
            ? Array.from(UI.formCheckboxes).filter(cb => cb.checked).map(cb => cb.dataset.formTarget)
            : Array.from(UI.tabAdjectives.querySelectorAll('[data-adj-form]')).filter(cb => cb.checked).map(cb => cb.dataset.adjForm);

        const index = mainMeaningIndex();
        filteredVocab.forEach(word => {
            activeForms.forEach(formKey => {
                const targetForm = formKey === 'base' ? word.base : (word.forms ? word.forms[formKey] : null);
                const displayFormName = formKey === 'base' ? 'Dictionary' : 
                                        formKey.charAt(0).toUpperCase() + formKey.slice(1);

                if (targetForm && (targetForm.kana || targetForm.romaji)) {
                    const accept = mainAcceptAnswers(word, formKey, index);
                    rawQuestions.push({
                        ...(accept.length ? { acceptAnswers: accept } : {}),
                        wordId: word.id,
                        formKey: formKey,
                        promptText: `Translate: <span>${word.meaning} &rarr; ${displayFormName}-form</span>`,
                        correctAnswerKana: targetForm.kana,
                        correctAnswerRomaji: targetForm.romaji,
                        readText: targetForm.kana,
                        kanjiText: targetForm.kanji || '',
                        step: 0
                    });
                }
            });
        });
    }

    if (rawQuestions.length === 0) {
        alert("Please ensure you have selected valid criteria to start.");
        return;
    }

    // Prepare queue
    if (AppState.originalTotal === '∞') {
        // Already shuffled and sorted by Memory logic
        AppState.studyQueue = rawQuestions;
    } else {
        AppState.studyQueue = shuffleArray(rawQuestions);
        AppState.originalTotal = AppState.studyQueue.length;
    }

    AppState.initialQueue = [...AppState.studyQueue]; 
    AppState.sessionResults = [];
    resetFirstTry();
    AppState.completedCount = 0;
    AppState.isGrading = false;
    AppState.lastSubmitTime = 0;

    AppState.sessionOver = false;
    UI.settingsSection.classList.add('hidden');
    UI.studySection.classList.remove('hidden');
    // 漢字基礎１ sessions get their own layout tweaks (phone spacing, sentence size, answer hint)
    UI.studySection.querySelector('.study-card')?.classList.toggle('kb1-session', isCourseCat());
    UI.answerInput.placeholder = isCourseCat() ? 'Type the reading in kana…' : 'Type answer in romaji or kana...';
    
    if (isFlashMode()) {
        UI.revealBtn.textContent = 'End Session';
    }

    toggleUIInputs();
    loadNextQuestion();
}

// True when the question is a sentence to read (Sentences/Dev reading mode, or a class sentence)
function isReadingQuestion(question) {
    if (isCourseCat()) return AppState.currentStudyMode === 'reading';
    return (AppState.currentCategory === 'sentence' || AppState.currentCategory === 'dev') && AppState.currentStudyMode === 'reading';
}

// Multiple-choice buttons (class questions). Clicking one, or pressing 1-4, submits it.
function renderChoiceButtons(question) {
    const box = UI.choiceBtnsContainer;
    if (!box) return;
    box.innerHTML = '';
    question.choices.forEach((choice, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-secondary choice-btn';
        btn.dataset.choiceIndex = String(i);
        if (question.choicesLang) btn.lang = question.choicesLang;
        const num = document.createElement('span');
        num.className = 'choice-num';
        num.textContent = String(i + 1);
        const label = document.createElement('span');
        label.className = 'choice-label';
        label.textContent = choice;
        btn.append(num, label);
        box.appendChild(btn);
    });
    box.classList.remove('hidden');
}

function toggleUIInputs() {
    if (isCourseCat() && !isGroupMode()) {   // chosen per question in loadNextQuestion
        UI.groupBtnsContainer.classList.add('hidden');
        return;
    }
    const isGroupActive = isGroupMode();
    if (isGroupActive) {
        UI.answerInput.classList.add('hidden');
        UI.submitBtn.classList.add('hidden'); 
        UI.groupBtnsContainer.classList.remove('hidden');
    } else {
        UI.answerInput.classList.remove('hidden');
        UI.submitBtn.classList.remove('hidden');
        UI.groupBtnsContainer.classList.add('hidden');
    }
}

async function loadNextQuestion() {
    if (AppState.studyQueue.length === 0) {
        finishSession();
        return;
    }

    const currentQuestion = AppState.studyQueue[0];

    // Class questions switch between typed answers, buttons and sentences from card to card
    if (isCourseCat() && UI.choiceBtnsContainer && !isGroupMode() && !isFlashMode()) {
        const isChoice = !!currentQuestion.choices;
        UI.choiceBtnsContainer.classList.toggle('hidden', !isChoice);
        UI.answerInput.classList.toggle('hidden', isChoice);
        UI.submitBtn.classList.toggle('hidden', isChoice);
        UI.revealBtn.classList.remove('hidden');
        UI.answerInput.readOnly = false;
        if (UI.kb1NoneBtn) UI.kb1NoneBtn.classList.toggle('hidden', !currentQuestion.allowNone);
        if (isChoice) renderChoiceButtons(currentQuestion);
        if (AppState.exam) {             // exam: no Reveal; typed answers go with Next
            UI.revealBtn.classList.add('hidden');
            UI.submitBtn.textContent = 'Next →';
        }
    } else if (UI.kb1NoneBtn) {
        UI.kb1NoneBtn.classList.add('hidden');
    }
    // Verbs / Adjectives / Nouns: undo what a wait for Next or a retype changed
    if (['verb', 'adjective', 'noun'].includes(AppState.currentCategory)) {
        toggleUIInputs();
        UI.revealBtn.classList.remove('hidden');
        UI.groupChoiceBtns.forEach(btn => { btn.style.outline = ''; });
    }

    if (isReadingQuestion(currentQuestion)) {
        const renderedSentence = currentQuestion.components 
            ? renderReadingSentence(currentQuestion.japaneseText, currentQuestion.components, AppState.activeFuriganaIndex)
            : currentQuestion.japaneseText;

        UI.promptText.innerHTML = `<div class="reading-sentence" style="font-size: 2.2rem; color: var(--accent-color); margin-bottom: 1rem;">${renderedSentence}</div><div style="font-size: 1rem; color: var(--text-secondary);">${currentQuestion.promptText}</div>`;
        UI.promptText.style.fontSize = ''; 
        UI.promptText.style.color = '';
        
        UI.answerInput.value = '';
        UI.answerInput.classList.remove('hidden');
        UI.submitBtn.classList.remove('hidden');
        UI.revealBtn.classList.add('hidden');
        UI.answerInput.focus();
    }
    
    // --- FLASH & LISTENING MODE LOGIC ---
    else if (isFlashMode()) {
        if (AppState.currentStudyMode === 'flash') {
            // Hide input area initially
            UI.answerInput.value = '';
            UI.answerInput.classList.add('hidden');
            UI.submitBtn.classList.add('hidden');
                    
            // Show the giant Japanese sentence
            UI.promptText.innerHTML = currentQuestion.flashContent;
            UI.promptText.style.fontSize = '2.5rem';
            UI.promptText.style.color = 'var(--accent-color)';
            UI.promptText.classList.remove('hidden');

            // Calculate time: length / 2.5 chars per second * multiplier
            const speedMultiplier = parseFloat(UI.flashSpeedNumber.value || 1);
            const displayTimeMs = (currentQuestion.flashContent.length / 2.5) * 1000 * speedMultiplier;

            AppState.flashTimer = setTimeout(() => {
                // Revert the styles and switch to the input mode
                UI.promptText.innerHTML = currentQuestion.promptText;
                UI.promptText.style.fontSize = ''; 
                UI.promptText.style.color = '';
                
                UI.answerInput.classList.remove('hidden');
                UI.submitBtn.classList.remove('hidden');
                UI.revealBtn.classList.remove('hidden');
                UI.answerInput.focus();
            }, displayTimeMs);
        } else if (AppState.currentStudyMode === 'listening') {
            // Setup UI for listening
            UI.promptText.innerHTML = currentQuestion.promptText + ' <button id="replay-audio-btn" style="background:none; border:none; cursor:pointer; font-size:1.2rem; vertical-align:middle; margin-left:10px;">🔊</button>';
            UI.promptText.style.fontSize = ''; 
            UI.promptText.style.color = '';
            
            UI.answerInput.value = '';
            UI.answerInput.classList.remove('hidden');
            UI.submitBtn.classList.remove('hidden');
            UI.revealBtn.classList.remove('hidden');
            UI.answerInput.focus();
            
            // Add replay functionality
            document.getElementById('replay-audio-btn').addEventListener('click', () => {
                speakJapanese(currentQuestion.readText);
                UI.answerInput.focus();
            });

            // Auto-play audio on load
            speakJapanese(currentQuestion.readText);
        }
    } else {
        // --- STANDARD VOCAB MODE ---
        const isGroupActive = isGroupMode();

        if (currentQuestion.step === 'kanji_review') {
            // Auto-trigger Drawing Mode for review cards
            AppState.isKanjiDrawingMode = true;
            UI.promptText.innerHTML = `<span style="color: var(--text-secondary); font-size: 1.2rem;">Loading Stroke Order...</span>`;
            
            const components = await buildKanjiPracticeData(currentQuestion.kanjiText);
            
            let html = `<div class="kanji-practice-container">`;
            components.forEach(comp => {
                if (comp.type === 'kanji') {
                    html += `<div class="kanji-svg-wrapper">${comp.svg}</div>`;
                } else {
                    html += `<div class="kana-text-wrapper">${comp.char}</div>`;
                }
            });
            html += `</div>`;
            html += `<div style="font-size: 1rem; color: var(--text-secondary);">${currentQuestion.promptText}</div>`;
            
            UI.promptText.innerHTML = html;
        } else {
            // Standard text prompt for fresh or Step 1/2 cards
            UI.promptText.innerHTML = currentQuestion.promptText;
            // Kanji Course word → reading: remember whether this prompt carried furigana (no Endless evidence then)
            if (AppState.currentCategory === 'course' && currentQuestion.qtype === 'reading-typed')
                currentQuestion.furiganaShown = /<ruby[\s>]/.test(currentQuestion.promptText || '');
        }

        if (!isGroupActive) {
            UI.answerInput.value = '';
            UI.answerInput.focus();
        }
    }
    
    updateCounter();
    AppState.isGrading = false;

}

async function evaluateAnswer(submittedAnswer) {
    const now = Date.now();
    if (AppState.isGrading || (now - AppState.lastSubmitTime < ms(300))) return;
    if (AppState.studyQueue.length === 0 && !AppState.pendingNext) return;

    // 漢字基礎１: while feedback is showing, Enter / Next moves on
    if (AppState.pendingNext) {
        AppState.lastSubmitTime = now;
        runPendingNext();
        return;
    }
    // 漢字基礎１: after a miss, the correct answer must be typed (or its button chosen) to move on
    if (AppState.retypeQ) {
        AppState.lastSubmitTime = now;
        checkRetype(submittedAnswer);
        return;
    }

    AppState.isGrading = true;
    AppState.lastSubmitTime = now;

    try {
        const currentQuestion = AppState.studyQueue[0];

        // --- ADD THIS ENTIRE BLOCK FOR READING MODE ---
        if (isReadingQuestion(currentQuestion)) {
            // Strip out punctuation so user input aligns with the base kana string
            const normalizedInput = submittedAnswer.trim().replace(/[。、？！\.\?!, ]/g, '');
            const isCorrect = (normalizedInput === currentQuestion.correctAnswerKana);

            // Class sentences: after a correct answer show the reading and English until Enter / Next
            const waitAfter = isCorrect && currentQuestion.showTranslation;
            if (waitAfter) {
                UI.promptText.innerHTML =
                    `<div lang="ja" style="font-size: 2.2rem; color: var(--accent-color); margin-bottom: 0.5rem;">${KB1Core.escapeHtml(currentQuestion.japaneseText)}</div>` +
                    `<div lang="ja" class="kb1-instruction">${KB1Core.escapeHtml(currentQuestion.readText)}</div>` +
                    `<div class="kb1-translation">${KB1Core.escapeHtml(currentQuestion.englishTranslation)}</div>`;
            }
            const goNext = () => waitAfter ? waitForNext(() => loadNextQuestion()) : setTimeout(() => loadNextQuestion(), ms(300));

            if (isCorrect) {
                AppState.readingRevealed = false;   // the card moves on: the next card's Reveal works again
                if (currentQuestion.step === 0) {
                    // First-try success -> Graduate
                    flashElementColor(UI.answerInput, 'var(--success-color)');
                    AppState.completedCount++;
                    AppState.activeFuriganaIndex = -1;
                    AppState.studyQueue.shift();
                    
                    goNext();
                } else {
                    // Corrected with spotlight -> SRS Re-insert 3 spaces down
                    flashElementColor(UI.answerInput, 'var(--success-color)');
                    AppState.activeFuriganaIndex = -1;
                    
                    const questionToRequeue = AppState.studyQueue.shift();
                    questionToRequeue.step = 0; // Reset step so it acts fresh when they see it again
                    const initialDelay = parseInt(UI.srsInitialDelay?.value, 10) || 4;
                    const insertIndex = Math.min(initialDelay, AppState.studyQueue.length);
                    AppState.studyQueue.splice(insertIndex, 0, questionToRequeue);
                    
                    goNext();
                }
            } else {
                flashElementColor(UI.answerInput, 'var(--error-color)');
                currentQuestion.step = 1; // Mark as failed on first try
                AppState.activeFuriganaIndex = findFirstErrorComponent(normalizedInput, currentQuestion.components);
                
                loadNextQuestion(); 
                AppState.isGrading = true;
                setTimeout(() => { AppState.isGrading = false; }, ms(300));
            }
            return;
        }
        // --- END READING MODE BLOCK ---

        // --- 漢字基礎１: every other class question is graded the same way, then waits for Enter / Next ---
        if (isCourseCat()) {
            gradeClassQuestion(currentQuestion, submittedAnswer);
            return;
        }

        if (isFlashMode()) {
            const score = calculateSimilarity(submittedAnswer, currentQuestion.correctAnswerKana);
            
            AppState.sessionResults.push({
                ...currentQuestion,
                userAnswer: submittedAnswer,
                score: score
            });

            const feedbackColor = score >= 80 ? 'var(--success-color)' : 'var(--error-color)';
            flashElementColor(UI.answerInput, feedbackColor);

            // Update Memory
            let flashMemory = [];
            try {
                flashMemory = JSON.parse(localStorage.getItem('japaneseStudyApp_FlashMemory') || '[]');
            } catch (e) {}
            
            // Remove if it exists, then add to front
            flashMemory = flashMemory.filter(id => id !== currentQuestion.wordId);
            flashMemory.unshift(currentQuestion.wordId);
            
            // Keep only 50 in memory to avoid bloated storage
            if (flashMemory.length > 50) flashMemory = flashMemory.slice(0, 50);
            localStorage.setItem('japaneseStudyApp_FlashMemory', JSON.stringify(flashMemory));

            // Move the current question to the end of the queue for endless cycling
            const currentQ = AppState.studyQueue.shift();
            AppState.studyQueue.push(currentQ);

            AppState.completedCount++;

            setTimeout(() => loadNextQuestion(), ms(500));
            return;
        }

        let isCorrect = false;
        let visualTarget = null; 
        
        const isGroupActive = isGroupMode();
        if (isGroupActive) {
            isCorrect = (submittedAnswer === currentQuestion.correctAnswer);
            visualTarget = UI.groupBtnsContainer;
        } else if (currentQuestion.choices) {
            // Multiple choice (class questions)
            isCorrect = (submittedAnswer === currentQuestion.correctAnswer);
            visualTarget = UI.choiceBtnsContainer;
            if (!isCorrect) markChoice(submittedAnswer, 'choice-wrong');
        } else {
            const normalizedInput = submittedAnswer.trim().toLowerCase();

            // Split the checks so we know HOW they got it right
            // (acceptAnswers: extra accepted spellings, e.g. on'yomi typed in hiragana or katakana)
            const isKanaMatch = normalizedInput === currentQuestion.correctAnswerKana || normalizedInput === currentQuestion.correctAnswerRomaji.toLowerCase()
                || (currentQuestion.acceptAnswers || []).includes(submittedAnswer.trim());
            const isExactKanjiMatch = currentQuestion.kanjiText && normalizedInput === currentQuestion.kanjiText;
            
            isCorrect = isKanaMatch || isExactKanjiMatch;
            visualTarget = UI.answerInput;
            // Nouns meaning → word: right, but with another noun's word (a synonym): the card's word is shown too (R29-4)
            currentQuestion._otherWord = !!(isCorrect && currentQuestion.ownAnswers && !isExactKanjiMatch &&
                !currentQuestion.ownAnswers.includes(submittedAnswer.trim()) && !currentQuestion.ownAnswers.includes(normalizedInput));
            
            // Attach flags temporarily to use in the logic below
            currentQuestion._isExactKanjiMatch = isExactKanjiMatch;
        }

        // --- NEW: KANJI DRAWING MODE EVALUATION ---
        if (AppState.isKanjiDrawingMode) {
            if (currentQuestion._isExactKanjiMatch) { 
                flashElementColor(visualTarget, 'var(--success-color)');
                AppState.isKanjiDrawingMode = false;
                
                const questionObj = AppState.studyQueue.shift();
                
                // Check if this was a delayed review or a fresh intercept
                if (questionObj.step === 'kanji_review') {
                    // They successfully reviewed the kanji. Graduate the word!
                    AppState.completedCount++;
                } else {
                    // They just intercepted it. Treat as a soft requeue for later.
                    questionObj.step = 'kanji_review'; 
                    
                    // Use the new unified SRS setting
                    const initialDelay = parseInt(UI.srsInitialDelay?.value, 10) || 4; 
                    const insertIndex = Math.min(initialDelay, AppState.studyQueue.length);
                    AppState.studyQueue.splice(insertIndex, 0, questionObj);
                }

                processCorrectAnswerVisuals(currentQuestion);
            } else {
                flashElementColor(visualTarget, 'var(--error-color)');
                setTimeout(() => { AppState.isGrading = false; }, ms(300));
            }
            return;
        }

        if (isCorrect) {
            const hasKanji = currentQuestion.kanjiText && /[\u4e00-\u9faf]/.test(currentQuestion.kanjiText);
            const practiceModeOn = UI.kanjiPracticeToggle && UI.kanjiPracticeToggle.checked;

            // Partial Success Intercept: They typed kana, but Practice Mode wants Kanji
            // (never for class questions: the class exam doesn't test writing kanji)
            if (practiceModeOn && hasKanji && !currentQuestion._isExactKanjiMatch && !isCourseCat()) {
                AppState.isKanjiDrawingMode = true;
                flashElementColor(visualTarget, 'var(--accent-color)'); // Blue "Info" flash

                // Fetch and show SVGs
                UI.promptText.innerHTML = `<span style="color: var(--text-secondary); font-size: 1.2rem;">Loading Stroke Order...</span>`;
                const components = await buildKanjiPracticeData(currentQuestion.kanjiText);
                
                let html = `<div class="kanji-practice-container">`;
                components.forEach(comp => {
                    if (comp.type === 'kanji') {
                        html += `<div class="kanji-svg-wrapper">${comp.svg}</div>`;
                    } else {
                        html += `<div class="kana-text-wrapper">${comp.char}</div>`;
                    }
                });
                html += `</div>`;
                html += `<div style="font-size: 1rem; color: var(--text-secondary);">${currentQuestion.promptText}</div>`;
                
                UI.promptText.innerHTML = html;
                UI.answerInput.value = '';
                UI.answerInput.focus();
                setTimeout(() => { AppState.isGrading = false; }, ms(300));
                return; // Stop here and wait for them to draw it
            }

            // Full Success
            mainAnswered(currentQuestion, true, visualTarget);
        } else {
            mainAnswered(currentQuestion, false, visualTarget);
        }
    } catch (err) {
        AppState.isGrading = false;
        throw err;
    }
}

// --- 漢字基礎１: feedback, then Enter / Next ---
// Shows the result and the full answer, then waits; the queue moves on only when the user says so.
function gradeClassQuestion(question, submittedAnswer) {
    const result = KB1Core.grade(question, submittedAnswer, findWordById, courseWording());
    if (AppState.exam) {                 // mock exam: no feedback, just record and move on
        AppState.exam.records.push({ q: question, answer: submittedAnswer, correct: result.correct });
        AppState.studyQueue.shift();
        AppState.completedCount++;
        loadNextQuestion();
        return;
    }
    recordFirstTry(question, result.correct);
    // Endless mode evidence: first answers to typed word → reading questions (not re-asks, retypes,
    // multiple choice or the exam). Fire-and-forget: the class flow never waits on it.
    if (question.qtype === 'reading-typed' && !question.step && window.Endless && window.KB1 && AppState.currentCategory === 'kb1') {
        try { window.Endless.recordExternal(window.KB1.findWord(question.wordId), result.correct, Date.now()); } catch (e) { /* never blocks */ }
    }
    // Kanji Course (package 11): the same first typed answers count in the JLPT tab's Endless, except when the prompt
    // showed furigana (flag set when it was shown) or when the answer was right but not the word's own reading
    if (question.qtype === 'reading-typed' && !question.step && window.Endless && window.Course && AppState.currentCategory === 'course'
        && !question.furiganaShown) {
        try {
            const w = window.Course.findWord(question.wordId);
            const own = w && submittedAnswer != null && String(submittedAnswer).trim() === w.base.kana;
            if (w && (!result.correct || own)) window.Endless.recordExternal(w, result.correct, Date.now(), { origin: 'course' });
        } catch (e) { /* never blocks */ }
    }
    const target = question.choices ? UI.choiceBtnsContainer : UI.answerInput;
    flashElementColor(target, result.correct ? 'var(--success-color)' : 'var(--error-color)');
    if (question.choices) {
        markChoice(question.correctAnswer, 'choice-correct');
        if (!result.correct && submittedAnswer != null) markChoice(submittedAnswer, 'choice-wrong');
    }
    UI.promptText.innerHTML += `<div class="kb1-feedback">${result.html}</div>`;
    addKanjiHover(question);
    // Kanji readings: the typed answer is repeated in the feedback, so the box can go until the next card
    if (question.qtype && question.qtype.startsWith('kanji-') && !question.choices) UI.answerInput.classList.add('hidden');
    if (!result.correct && question.readText && UI.audioToggleCheckbox.checked) speakJapanese(question.readText);
    if (result.correct && question.readText && UI.audioToggleCorrectCheckbox && UI.audioToggleCorrectCheckbox.checked) speakJapanese(question.readText);
    // a miss: retype (or choose) the correct answer -- if the setting is on; never for kun'yomi-or-on'yomi,
    // where pressing a button again adds nothing over reading the answer
    StudyFlow.afterAnswer(question, result.correct, { retype: retypeAfterMiss(question), grade: classGrade });
}

// Class grading, also used for the retype
function classGrade(q, answer) {
    return KB1Core.grade(q, answer, findWordById, courseWording());
}
// The open course's wording for kb1_core.js (undefined = the class wording)
function courseWording() {
    const c = activeCourse();
    return c && c.wording ? c.wording() : undefined;
}

// After an answer (correct or not) in word → reading (and ※ special): each kanji of the word shows its readings
// on hover (PC; the CSS only shows it for a mouse). The next card re-renders the prompt, so it goes away by itself.
// The public Kanji Course also opens the cards by tap on touch screens (.tap-cards, round 41); the class tab stays hover-only.
const KANJI_HOVER_QTYPES = new Set(['reading-typed', 'reading-mc', 'special-typed', 'special-mc']);
function addKanjiHover(question) {
    const C = activeCourse();
    if (!KANJI_HOVER_QTYPES.has(question.qtype) || !C || !C.kanjiByChar) return;
    const w = findWordById(question.wordId);
    const el = UI.promptText.querySelector('.kb1-word');
    if (!w || !w.kb1 || !el) return;
    const tag = el.querySelector('.kb1-extra-tag');          // ※ mode: keep the "extra" label
    const furigana = !!el.querySelector('ruby');              // keep the prompt's furigana (setting on), or none
    el.innerHTML = KB1Core.wordHoverHtml(w, C.kanjiByChar(), furigana,
        { furiKanji: C.furiKanjiByChar ? C.furiKanjiByChar() : undefined, extra: C.kanjiExtra ? C.kanjiExtra() : undefined,
          ...(C.wording && C.wording() ? { wording: C.wording() } : {}) }) + (tag ? ' ' + tag.outerHTML : '');
    el.classList.add('kb1-word-hover');
    const tap = AppState.currentCategory === 'course';
    if (tap) el.classList.add('tap-cards');
    const fb = UI.promptText.querySelector('.kb1-feedback');
    if (fb) fb.insertAdjacentHTML('beforeend', kanjiHintHtml(tap));
}

// Keep a kanji card inside the study card: shift it sideways if it would stick out
// (the arrow stays on the kanji). Used on hover (mouse) and on tap (touch screens).
function shiftKanjiTip(kh) {
    const tip = kh.querySelector('.kb1-ktip'), card = kh.closest('.study-card');
    if (!tip || !card) return;
    tip.style.setProperty('--kt-shift', '0px');
    const t = tip.getBoundingClientRect(), c = card.getBoundingClientRect(), pad = 8;
    let shift = 0;
    if (t.left < c.left + pad) shift = c.left + pad - t.left;
    else if (t.right > c.right - pad) shift = c.right - pad - t.right;
    tip.style.setProperty('--kt-shift', `${Math.round(shift)}px`);
}
document.addEventListener('mouseover', (e) => {
    const kh = e.target.closest && e.target.closest('.kb1-kh');
    if (!kh || (e.relatedTarget && kh.contains(e.relatedTarget))) return;
    shiftKanjiTip(kh);
});
// Touch screens (round 41): in the public places (.tap-cards: Kanji Course, Verbs / Adjectives / Nouns, JLPT Endless)
// a tap on a kanji opens its card (.kt-open) and closes any other; a second tap, a tap elsewhere, Escape, a new card
// or another tab closes it. "Touch" = no fine pointer that can hover, checked at tap time. The class tab has no .tap-cards.
function kanjiCardsByTap() { return !(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches); }
function kanjiHintHtml(tap) {
    return tap && kanjiCardsByTap() ? '<div class="kb1-hover-hint kb1-tap-hint">Tap a kanji to see its readings</div>'
        : '<div class="kb1-hover-hint">Hover a kanji to see its readings</div>';
}
function closeKanjiTaps(keep) {
    document.querySelectorAll('.kb1-kh.kt-open').forEach(k => { if (k !== keep) k.classList.remove('kt-open'); });
}
document.addEventListener('click', (e) => {
    const kh = e.target.closest && e.target.closest('.tap-cards .kb1-kh');
    if (kh && kanjiCardsByTap()) {
        const open = !kh.classList.contains('kt-open');
        closeKanjiTaps(kh);
        kh.classList.toggle('kt-open', open);
        if (open) shiftKanjiTip(kh);
        return;
    }
    closeKanjiTaps();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeKanjiTaps(); });
// Clicking a kanji keeps the cursor in the answer box (so Enter still goes to the retype)
document.addEventListener('mousedown', (e) => {
    if (e.target.closest && e.target.closest('.kb1-kh')) e.preventDefault();
});

function retypeAfterMiss(question) {
    const C = activeCourse();
    const box = document.getElementById(`${C ? C.prefix : 'kb1'}-retype`);
    return (!box || box.checked) && question.qtype !== 'kanji-onkun';
}

// The answer flow lives in study_flow.js; these keep the old names for the call sites here.
const requeueMissed = () => StudyFlow.requeueMissed();
const startRetype = question => StudyFlow.startRetype(question, classGrade);
const checkRetype = answer => StudyFlow.checkRetype(answer);
const skipRetype = () => StudyFlow.skipRetype();
const endRetype = () => StudyFlow.endRetype();

// --- 漢字基礎１ mock exam ---
function startExamState(opts) {
    stopExamTimer();
    AppState.exam = null;
    if (!opts) return;
    AppState.exam = { records: [], endsAt: opts.examMinutes ? Date.now() + opts.examMinutes * 60000 : 0, timerId: null };
    if (AppState.exam.endsAt) {
        AppState.exam.timerId = setInterval(() => {
            if (!AppState.exam) return;
            if (Date.now() >= AppState.exam.endsAt) finishSession();
            else updateCounter();
        }, 1000);
    }
}

function stopExamTimer() {
    if (AppState.exam && AppState.exam.timerId) clearInterval(AppState.exam.timerId);
}

function examTimeLeft() {
    if (!AppState.exam || !AppState.exam.endsAt) return '';
    const s = Math.max(0, Math.round((AppState.exam.endsAt - Date.now()) / 1000));
    return ` · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function showExamResults() {
    const exam = AppState.exam;
    stopExamTimer();
    // anything not reached (time ran out) counts as unanswered
    AppState.studyQueue.forEach(q => exam.records.push({ q, answer: null, correct: false }));
    AppState.studyQueue = [];
    const misses = exam.records.filter(r => !r.correct).map(r => Object.assign({}, r.q, { step: 0 }));
    const timeUp = exam.endsAt && Date.now() >= exam.endsAt;
    const unanswered = exam.records.filter(r => r.answer == null).length;
    const note = timeUp ? 'Time is up.' : (unanswered ? `Exam ended early: ${unanswered} unanswered.` : '');
    UI.studySection.querySelector('.study-card')?.classList.add('kb1-wide');
    UI.promptText.innerHTML = (note ? `<div class="kb1-instruction">${note}</div>` : '') +
        KB1Core.examResultsHtml(exam.records, findWordById);
    const right = exam.records.filter(r => r.correct).length;
    UI.sessionCounter.textContent = `${right} / ${exam.records.length}`;
    AppState.exam = null;
    UI.answerInput.style.display = 'none';
    UI.submitBtn.style.display = 'none';
    UI.skipBtn.classList.add('hidden');
    if (UI.choiceBtnsContainer) UI.choiceBtnsContainer.classList.add('hidden');
    if (UI.kb1NoneBtn) UI.kb1NoneBtn.classList.add('hidden');
    UI.retakeBtn.classList.add('hidden');
    UI.revealBtn.classList.remove('hidden');
    UI.revealBtn.textContent = 'Back to Settings';
    UI.revealBtn.onclick = resetToSettings;
    if (UI.kb1PractiseBtn) {
        UI.kb1PractiseBtn.classList.toggle('hidden', misses.length === 0);
        UI.kb1PractiseBtn.textContent = `Practise my misses (${misses.length})`;
        UI.kb1PractiseBtn.onclick = () => practiseMisses(misses);
    }
}

// A normal session (feedback, Next, re-queue) with just the exam's missed questions.
function practiseMisses(misses) {
    if (UI.kb1PractiseBtn) UI.kb1PractiseBtn.classList.add('hidden');
    UI.revealBtn.onclick = null;
    AppState.initialQueue = shuffleArray(misses.map(q => Object.assign({}, q)));
    AppState.originalTotal = AppState.initialQueue.length;
    retakeSession();
}

const waitForNext = continuation => StudyFlow.waitForNext(continuation);
const clearPendingNext = () => StudyFlow.clearPendingNext();
const runPendingNext = () => StudyFlow.runPendingNext();

// Skips the current card without marking it correct or incorrect -- no SRS
// penalty, no "completed" credit. For a bad/broken card (data error) or a
// card the user just doesn't want to see right now. Shrinks the session
// total along with the queue so "completed / total" still reaches 100%
// instead of permanently falling short by one for every skipped card.
function skipCurrentQuestion() {
    if (AppState.pendingNext || AppState.retypeQ) return;
    const now = Date.now();
    if (AppState.isGrading || (now - AppState.lastSubmitTime < ms(300))) return;
    if (AppState.studyQueue.length === 0) return;
    if (AppState.exam) {                 // mock exam: a skipped question is recorded as unanswered
        AppState.isGrading = true;
        AppState.lastSubmitTime = now;
        gradeClassQuestion(AppState.studyQueue[0], null);
        return;
    }

    AppState.isGrading = true;
    AppState.lastSubmitTime = now;

    // Clear any transient per-question state so the next card starts fresh.
    AppState.activeFuriganaIndex = -1;
    AppState.isKanjiDrawingMode = false;
    AppState.readingRevealed = false;
    hideStrokeOrderPopup();
    clearElementFlash(UI.answerInput);
    clearElementFlash(UI.groupBtnsContainer);
    if (UI.choiceBtnsContainer) clearElementFlash(UI.choiceBtnsContainer);

    AppState.studyQueue.shift();
    if (AppState.originalTotal > 0) AppState.originalTotal--;

    setTimeout(() => {
        AppState.isGrading = false;
        loadNextQuestion();
    }, ms(150));
}

// Colours one multiple-choice button by its text (class questions)
function markChoice(choiceText, className) {
    if (!UI.choiceBtnsContainer) return;
    UI.choiceBtnsContainer.querySelectorAll('.choice-btn').forEach(btn => {
        const label = btn.querySelector('.choice-label');
        if (label && label.textContent === choiceText) btn.classList.add(className);
    });
}

function processCorrectAnswerVisuals(currentQuestion) {
    let delay = 300; // Standard snappy delay

    // 1. Play Audio on Correct
    if (UI.audioToggleCorrectCheckbox && UI.audioToggleCorrectCheckbox.checked) {
        speakJapanese(currentQuestion.readText);
    }

    // 2. Quick Reveal (Kanji Flash)
    const isGroupActive = isGroupMode();
    
    // Only flash if the toggle is checked, the mode isn't "Group", and a kanji actually exists
    if (!isGroupActive && UI.kanjiRevealToggle && UI.kanjiRevealToggle.checked && currentQuestion.kanjiText) {
        UI.promptText.innerHTML = `
            <div style="font-size: 3.5rem; color: var(--accent-color); line-height: 1.2; margin-bottom: 0.5rem;">
                <ruby>${currentQuestion.kanjiText}<rt style="font-size: 1.2rem; color: var(--text-secondary);">${currentQuestion.correctAnswerKana}</rt></ruby>
            </div>
        `;
        UI.answerInput.value = ''; // Clear input early for a cleaner visual
        
        // --- DYNAMIC TIMING LOGIC ---
        // Reuse the "Flash Speed Multiplier" if it exists, otherwise default to 1.0
        const speedMultiplier = parseFloat(UI.flashSpeedNumber?.value || 1);
        // Calculate: (chars / 2.5 chars per sec) * multiplier * 1000ms, min 1000ms for readability
        const dynamicDelay = Math.max(1000, (currentQuestion.kanjiText.length / 2.5) * 1000 * speedMultiplier);
        
        delay = dynamicDelay; 
    }

    // Nouns (round 30): word → reading shows "kana · meaning", and a synonym answer shows the card's word, for at
    // least 1.2 s before moving on (otherwise the learner would never see them)
    const after = mainAfterLine(currentQuestion);
    if (!isGroupActive && after) {
        UI.promptText.insertAdjacentHTML('beforeend', after);
        delay = Math.max(delay, 1200);
    }

    setTimeout(() => loadNextQuestion(), ms(delay));
}

// Nouns: the line shown after a correct answer (empty for every other card)
function mainAfterLine(q) {
    const esc = KB1Core.escapeHtml;
    if (q._otherWord) return mainOtherWordNote(q);
    if (q.nounReading) return `<div class="main-after" style="color: var(--success-color); font-size: 1.2rem; margin-top: 0.4rem;">` +
        `<span lang="ja">${esc(q.correctAnswerKana)}</span> · ${esc(q.meaning || '')}</div>`;
    return '';
}
function mainOtherWordNote(q) {
    const esc = KB1Core.escapeHtml;
    const w = findWordById(q.wordId);
    const word = w && w.base.kanji ? `${esc(w.base.kanji)} (${esc(w.base.kana)})` : esc(q.correctAnswerKana);
    return `<div class="main-after main-other-word" style="color: var(--text-secondary); font-size: 1rem; margin-top: 0.4rem;">` +
        `Also right — this card's word: <span lang="ja">${word}</span></div>`;
}

// --- Verbs / Adjectives / Nouns: the shared answer flow (study_flow.js) ---
// Settings (Answer options): retype after a miss (on by default), move on by itself after a correct
// answer (on by default). Group buttons never ask for a retype. Reveal counts as a miss.
function mainSetting(id, fallback) {
    const el = document.getElementById(id);
    return el ? el.checked : fallback;
}

// Same rules as the first try: kana, romaji or the kanji spelling (group mode: the button's group)
function mainGrade(q, answer) {
    if (isGroupMode()) return { correct: answer === q.correctAnswer };
    const raw = String(answer == null ? '' : answer).trim();
    const n = raw.toLowerCase();
    const kana = n === q.correctAnswerKana || n === String(q.correctAnswerRomaji || '').toLowerCase()
        || (q.acceptAnswers || []).includes(raw);
    return { correct: kana || (!!q.kanjiText && n === q.kanjiText) };
}

// The answer under the prompt: kana (kanji) for typed cards; for group cards the group, with its button outlined
function showMainAnswer(q, correct) {
    if (isGroupMode()) {
        const groupMap = { 'group1': 'Group I', 'group2': 'Group II', 'group3': 'Group III' };
        const color = correct ? 'var(--success-color)' : 'var(--error-color)';
        UI.promptText.innerHTML += `<br><span style="color: ${color}; font-size: 1rem;">Correct: ${groupMap[q.correctAnswer]}</span>`;
        UI.groupChoiceBtns.forEach(btn => { if (btn.dataset.answer === q.correctAnswer) btn.style.outline = '2px solid var(--success-color)'; });
        return;
    }
    const word = findWordById(q.wordId);
    let displayKanji = '';
    if (word) {
        const form = q.formKey === 'base' ? word.base : (word.forms && word.forms[q.formKey]);
        if (form && form.kanji) displayKanji = ` (${form.kanji})`;
    }
    UI.promptText.innerHTML += `<br><span style="color: var(--accent-color); font-size: 1.2rem;">${q.correctAnswerKana}${displayKanji}${mainAnswerTail(q)}</span>`;
    mainKanjiHover(q);
    if (correct && q._otherWord) UI.promptText.insertAdjacentHTML('beforeend', mainOtherWordNote(q));
}
// Nouns word → reading: " · meaning" after the answer (escaped)
function mainAnswerTail(q) {
    return q.nounReading ? ` · ${KB1Core.escapeHtml(q.meaning || '')}` : '';
}

// --- Kanji cards in Verbs / Adjectives / Nouns (package 9) ---
// kanji_info.json (public, CC BY-SA 4.0; built by the private build_kanji_info.py from public data only):
// {kanji: {字: [meaning, [on...], [kun "た(べる)"...]]}, split: {"kanji\tkana": [[text, reading, on|kun|special|kana]...]}}.
// Loaded once, in the background, when a typed Verbs / Adjectives / Nouns session starts; a failure means no cards
// (the next session tries again). sw.js keeps it cache-first per ?v= (DATA_PATH). KANJI_INFO_V = the file's build.
const KANJI_INFO_V = 'aa4dd1e762';
let kanjiInfo = null, kanjiInfoLoading = null;
function ensureKanjiInfo() {
    if (kanjiInfo) return Promise.resolve(kanjiInfo);
    if (!kanjiInfoLoading) {
        kanjiInfoLoading = fetch(`kanji_info.json?v=${KANJI_INFO_V}`)
            .then(r => { if (!r.ok) throw new Error(`kanji_info.json: HTTP ${r.status}`); return r.json(); })
            .then(d => {
                // the class-shaped kanji entries KB1Core.kanjiTipHtml reads (meaning, kb1.on_readings, kb1.kun_readings)
                const map = new Map();
                for (const [c, [meaning, on, kun]] of Object.entries(d.kanji || {})) map.set(c, kanjiCard(c, meaning, on, kun));
                kanjiInfo = { map, split: d.split || {} };
                return kanjiInfo;
            })
            .catch(() => { kanjiInfoLoading = null; return null; });
    }
    return kanjiInfoLoading;
}

// A class-shaped kanji entry for the hover cards (meaning, on'yomi in hiragana, kun'yomi as "た(べる)")
function kanjiCard(c, meaning, on, kun) {
    return { id: `ki-${c}`, type: 'kanji', meaning, base: { kanji: c, kana: '' }, kb1: {
        on_readings: on.map(r => [r, []]),
        kun_readings: kun.map(text => {
            const i = text.indexOf('('), stem = i < 0 ? text : text.slice(0, i);
            const okurigana = i < 0 ? '' : text.slice(i + 1).replace(/\)$/, '');
            return { text, stem, okurigana, kana: stem + okurigana, variants: [] };
        }),
        special_readings: [] } };
}

// JLPT Endless (package 11): the kanji cards for its answer line and the Kanji Course's kanji for its prompt furigana.
// Public data only: course/index.json (via Course.indexCards(), shared with the course tab's own load) first, then
// kanji_info.json for the kanji it lacks. Loaded in the background on the first call (a JLPT session start); returns
// null until then. A failed index load is retried on the next call. Never touches the class tab (window.KB1).
let jlptCards = null, jlptCardsLoading = null;
function jlptKanjiCards() {
    if (jlptCards) return jlptCards;
    if (!jlptCardsLoading && window.Course && window.Course.indexCards) {
        jlptCardsLoading = Promise.all([window.Course.indexCards(), ensureKanjiInfo()]).then(([index, ki]) => {
            if (!index) { jlptCardsLoading = null; return; }
            const map = new Map();
            for (const [c, [, meaning, on, kun]] of Object.entries(index))
                map.set(c, kanjiCard(c, meaning, on.map(r => r.replace(/[ァ-ヶ]/g, x => String.fromCharCode(x.charCodeAt(0) - 0x60))), kun));
            if (ki) for (const [c, e] of ki.map) if (!map.has(c)) map.set(c, e);
            jlptCards = { map, course: new Set(Object.keys(index)), split: ki ? ki.split : {} };
        }).catch(() => { jlptCardsLoading = null; });
    }
    return null;
}

// "Show furigana (JLPT and Kanji Course)" (package 11): one shared tick-box, on by default; saved with the settings.
// Off: no furigana in JLPT Endless and the Kanji Course (whose own furigana tick-box is greyed). The class tab keeps its own.
function furiganaShow() {
    const el = document.getElementById('furigana-show');
    return !el || el.checked;
}
function applyFuriganaShow() {
    const cb = document.getElementById('course-furigana');
    if (!cb) return;
    const off = !furiganaShow();
    cb.disabled = off;
    const label = cb.closest('label');
    if (label) label.classList.toggle('disabled-option', off);
}

// The split of the form shown: the base word's own split, or for a conjugated form the base split's parts up to its last
// kanji when the form starts with them and the rest is the same kana (食べます = 食/た + べます). Otherwise null.
function mainFormSplit(word, form) {
    const split = kanjiInfo && kanjiInfo.split[`${word.base.kanji}\t${word.base.kana}`];
    if (!split) return null;
    if (form.kanji === word.base.kanji && form.kana === word.base.kana) return split;
    let last = -1;
    split.forEach((p, i) => { if (p[2] !== 'kana') last = i; });
    if (last < 0) return null;
    const head = split.slice(0, last + 1);
    const kt = head.map(p => p[0]).join(''), kr = head.map(p => p[1]).join('');
    if (!form.kanji.startsWith(kt) || !form.kana.startsWith(kr)) return null;
    const rest = form.kanji.slice(kt.length);
    if (rest !== form.kana.slice(kr.length)) return null;
    return rest ? [...head, [rest, rest, 'kana']] : head;
}

// After showMainAnswer (typed modes): each kanji of the answer's kanji spelling shows its card on hover (PC), or by tap
// on touch screens (.tap-cards, round 41). Without a checked split the "In this word" line is left out.
function mainKanjiHover(q) {
    if (!kanjiInfo || isGroupMode() || !['verb', 'adjective', 'noun'].includes(AppState.currentCategory)) return;
    const word = findWordById(q.wordId);
    const form = word && (q.formKey === 'base' ? word.base : (word.forms && word.forms[q.formKey]));
    const line = UI.promptText.lastElementChild;
    if (!form || !form.kanji || !word.base.kanji || !line || !Array.from(form.kanji).some(c => /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff々]/.test(c))) return;
    const split = mainFormSplit(word, form);
    const w = { base: { kanji: form.kanji, kana: form.kana }, kb1: { split: split || [] } };
    const html = KB1Core.wordHoverHtml(w, kanjiInfo.map, false, { wording: { notIn: 'No card for this kanji yet' } });
    line.innerHTML = `${q.correctAnswerKana} (<span class="main-hover tap-cards" lang="ja">${html}</span>)${mainAnswerTail(q)}`;
    if (!split) line.querySelectorAll('.kt-here').forEach(el => el.remove());
    if (line.querySelector('.kb1-kh')) line.insertAdjacentHTML('afterend', kanjiHintHtml(true));
}

// A graded main-tab answer (or Reveal, as a miss)
function mainAnswered(q, correct, visualTarget) {
    flashElementColor(visualTarget, correct ? 'var(--success-color)' : 'var(--error-color)');
    if (correct && mainSetting('main-auto-advance', true)) {
        // Auto-advance (default): as before -- graduate, or one more check later after an earlier miss
        const obj = AppState.studyQueue.shift();
        if (obj.step === 1) {
            obj.step = 2;
            const finalDelay = parseInt(UI.srsFinalDelay?.value, 10) || 10;
            AppState.studyQueue.splice(Math.min(finalDelay, AppState.studyQueue.length), 0, obj);
        } else {
            AppState.completedCount++;
        }
        processCorrectAnswerVisuals(q);
        return;
    }
    AppState.isKanjiDrawingMode = false;
    showMainAnswer(q, correct);
    if (!correct) {
        UI.answerInput.value = '';
        if (!isGroupMode() && UI.audioToggleCheckbox.checked) speakJapanese(q.readText);
    } else if (!isGroupMode() && UI.audioToggleCorrectCheckbox && UI.audioToggleCorrectCheckbox.checked) {
        speakJapanese(q.readText);
    }
    StudyFlow.afterAnswer(q, correct, { retype: !isGroupMode() && mainSetting('main-retype', true), grade: mainGrade });
}

// Reveal in reading mode (Sentences, Dev, class sentences): shows the answer, unchanged from before
function handleIncorrectAnswer(questionToRequeue, visualTarget) {
    if (AppState.readingRevealed) {
        setTimeout(() => { AppState.isGrading = false; }, ms(300));
        return;
    }
    
    AppState.readingRevealed = true;
    flashElementColor(visualTarget, 'var(--error-color)');
    
    const isGroupActive = isGroupMode();
    if (isGroupActive) {
        const groupMap = { 'group1': 'Group I', 'group2': 'Group II', 'group3': 'Group III' };
        UI.promptText.innerHTML += `<br><span style="color: var(--error-color); font-size: 1rem;">Correct: ${groupMap[questionToRequeue.correctAnswer]}</span>`;
    } else if (questionToRequeue.choices) {
        // Multiple choice: highlight the right button, show reading + meaning; they then tap it to continue
        markChoice(questionToRequeue.correctAnswer, 'choice-correct');
        UI.promptText.innerHTML += `<div class="kb1-answer"><span lang="ja">${KB1Core.escapeHtml(questionToRequeue.revealText)}</span>` +
            ` = <span lang="ja">${KB1Core.escapeHtml(questionToRequeue.correctAnswerKana)}</span>` +
            ` · ${KB1Core.escapeHtml(questionToRequeue.revealMeaning || '')}</div>`;
    } else if (questionToRequeue.kb1) {
        recordFirstTry(questionToRequeue, false);           // Reveal on the first look counts as a miss
        UI.promptText.innerHTML += `<div class="kb1-answer"><span lang="ja">${KB1Core.escapeHtml(questionToRequeue.correctAnswerKana)}</span>` +
            ` · ${KB1Core.escapeHtml(questionToRequeue.revealMeaning || '')}</div>`;
        UI.answerInput.value = '';
    } else {
        // Find the original word object to get kanji
        const originalWord = findWordById(questionToRequeue.wordId);
        let displayKanji = '';
        if (originalWord) {
            let targetForm;
            if (questionToRequeue.formKey === 'base') {
                targetForm = originalWord.base;
            } else if (originalWord.forms && originalWord.forms[questionToRequeue.formKey]) {
                targetForm = originalWord.forms[questionToRequeue.formKey];
            }

            if (targetForm && targetForm.kanji) {
                displayKanji = ` (${targetForm.kanji})`;
            }
        }
        UI.promptText.innerHTML += `<br><span style="color: var(--accent-color); font-size: 1.2rem;">${questionToRequeue.correctAnswerKana}${displayKanji}</span>`;
        UI.answerInput.value = '';
    }
    
    if (!isGroupActive && UI.audioToggleCheckbox.checked && AppState.currentStudyMode !== 'flash') {
        speakJapanese(questionToRequeue.readText);
    }

    setTimeout(() => { AppState.isGrading = false; }, ms(300));
}

// --- UTILITIES ---

// --- KANJIVG UTILITIES ---

// Checks if a character is a Kanji and returns its 5-digit hex code (KanjiVG format). Kanji Unicode Range: \u4e00-\u9faf
function getKanjiHex(char) {
    if (/[\u4e00-\u9faf]/.test(char)) {
        // Convert to hex and pad with leading zeros to ensure 5 digits
        return ('00000' + char.charCodeAt(0).toString(16)).slice(-5);
    }
    return null;
}

// In-memory cache of hex code -> SVG string (or null for a confirmed miss),
// so repeatedly hovering/clicking the same kanji (e.g. while reading a
// sentence) doesn't re-fetch it from GitHub every time.
const kanjiSvgCache = {};

// Fetches the raw SVG string from the KanjiVG GitHub repository.
async function fetchKanjiVG(hexCode) {
    if (Object.prototype.hasOwnProperty.call(kanjiSvgCache, hexCode)) {
        return kanjiSvgCache[hexCode];
    }

    const url = `https://raw.githubusercontent.com/KanjiVG/kanjivg/master/kanji/${hexCode}.svg`;
    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Kanji SVG not found for hex: ${hexCode}`);

        const rawText = await response.text();

        // Strip XML/DOCTYPE headers by matching strictly from <svg to </svg>
        const svgMatch = rawText.match(/<svg[\s\S]*<\/svg>/i);
        const svg = svgMatch ? svgMatch[0] : rawText;
        kanjiSvgCache[hexCode] = svg;
        return svg;

    } catch (error) {
        console.warn('KanjiVG Fetch Error:', error);
        kanjiSvgCache[hexCode] = null;
        return null;
    }
}

// Parses a Japanese word and builds an array of components (SVGs for kanji, text for kana).
async function buildKanjiPracticeData(wordText) {
    if (!wordText) return [];
    
    const components = [];
    for (const char of wordText) {
        const hex = getKanjiHex(char);
        if (hex) {
            const svgData = await fetchKanjiVG(hex);
            components.push({ type: 'kanji', char: char, svg: svgData });
        } else {
            components.push({ type: 'kana', char: char });
        }
    }
    return components;
}

// --- CLICK-TO-PRACTICE STROKE ORDER POPUP (Reading Mode) ---
// Lets a user click any kanji-containing word in a reading-mode sentence
// (standard or Dev Sandbox -- both render through renderReadingSentence)
// to pop up that word's stroke order diagrams above the hover-translation,
// so they can copy it with pen and paper without losing their place.

const strokeOrderPopupEls = {
    popup: document.getElementById('stroke-order-popup'),
    content: document.getElementById('stroke-order-content'),
    caption: document.getElementById('stroke-order-caption'),
    closeBtn: document.getElementById('stroke-order-close'),
};

let activeStrokeWordEl = null;   // the .hover-word span currently showing its popup
let strokeRequestToken = 0;      // guards against a stale async fetch overwriting a newer click

function hideStrokeOrderPopup() {
    if (!strokeOrderPopupEls.popup) return;
    strokeOrderPopupEls.popup.classList.add('hidden');
    if (activeStrokeWordEl) {
        activeStrokeWordEl.classList.remove('stroke-active');
        activeStrokeWordEl = null;
    }
}

function positionStrokeOrderPopup(anchorEl) {
    const popup = strokeOrderPopupEls.popup;
    if (!popup || !anchorEl) return;

    const anchorRect = anchorEl.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();
    const margin = 10;

    // Center over the word, clamped so it never runs off-screen horizontally.
    let left = anchorRect.left + (anchorRect.width / 2) - (popupRect.width / 2);
    left = Math.max(margin, Math.min(left, window.innerWidth - popupRect.width - margin));

    // Prefer sitting above the word (clearing its translation tooltip space);
    // if there isn't room, place it below the word instead.
    let top = anchorRect.top - popupRect.height - 14;
    if (top < margin) {
        top = anchorRect.bottom + 14;
    }

    popup.style.left = `${left}px`;
    popup.style.top = `${top}px`;
}

async function showStrokeOrderPopup(wordEl) {
    const popup = strokeOrderPopupEls.popup;
    if (!popup) return;

    const wordText = wordEl.dataset.word || '';
    const wordReading = wordEl.dataset.reading || '';

    // Clicking the already-open word again just closes it (toggle).
    if (activeStrokeWordEl === wordEl && !popup.classList.contains('hidden')) {
        hideStrokeOrderPopup();
        return;
    }

    if (activeStrokeWordEl) activeStrokeWordEl.classList.remove('stroke-active');
    activeStrokeWordEl = wordEl;
    wordEl.classList.add('stroke-active');

    const myToken = ++strokeRequestToken;

    strokeOrderPopupEls.content.innerHTML = `<div class="stroke-order-loading">Loading stroke order...</div>`;
    strokeOrderPopupEls.caption.textContent = wordReading ? `${wordText} (${wordReading})` : wordText;
    popup.classList.remove('hidden');
    positionStrokeOrderPopup(wordEl);

    const components = await buildKanjiPracticeData(wordText);

    // If the user clicked a different word (or closed it) while this was
    // in flight, drop the result rather than render it into a stale popup.
    if (myToken !== strokeRequestToken) return;

    const kanjiComponents = components.filter(c => c.type === 'kanji');

    if (kanjiComponents.length === 0) {
        strokeOrderPopupEls.content.innerHTML = `<div class="stroke-order-loading">No kanji found in this word.</div>`;
    } else {
        strokeOrderPopupEls.content.innerHTML = kanjiComponents.map(comp => {
            const svg = comp.svg || `<div class="stroke-order-loading">?</div>`;
            return `<div class="kanji-svg-wrapper">${svg}</div>`;
        }).join('');
    }

    positionStrokeOrderPopup(wordEl);
}

// Event delegation: works for any .hover-word.has-kanji rendered anywhere
// (standard sentence reading and Dev Sandbox reading both share this markup).
document.addEventListener('click', (e) => {
    const wordEl = e.target.closest('.hover-word.has-kanji');
    if (wordEl) {
        showStrokeOrderPopup(wordEl);
        return;
    }
    // Click outside the popup and outside any clickable word closes it.
    if (activeStrokeWordEl && !e.target.closest('.stroke-order-popup')) {
        hideStrokeOrderPopup();
    }
});

if (strokeOrderPopupEls.closeBtn) {
    strokeOrderPopupEls.closeBtn.addEventListener('click', hideStrokeOrderPopup);
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideStrokeOrderPopup();
});

// Keep the popup correctly anchored on resize/scroll instead of closing it --
// the whole point is that it stays put while the user copies it on paper.
window.addEventListener('resize', () => {
    if (activeStrokeWordEl) positionStrokeOrderPopup(activeStrokeWordEl);
});
window.addEventListener('scroll', () => {
    if (activeStrokeWordEl) positionStrokeOrderPopup(activeStrokeWordEl);
}, { capture: true, passive: true });

function updateSentenceHistory(start, end) {
    let history = [];
    try {
        history = JSON.parse(localStorage.getItem('japaneseStudyApp_ReadingHistory') || '[]');
    } catch (e) {}

    const subsetsStudied = end ? Array.from({length: end - start + 1}, (_, i) => start + i) : [start];
    
    subsetsStudied.forEach(subset => {
        // Prevent consecutive duplicates in the history
        if (history[history.length - 1] !== subset) {
            history.push(subset);
        }
    });

    // Cap array at maximum of 5 items
    if (history.length > 5) history = history.slice(-5);

    localStorage.setItem('japaneseStudyApp_ReadingHistory', JSON.stringify(history));
    renderSentenceHistory();
}

function renderSentenceHistory() {
    if (!UI.sentenceHistoryIndicator) return;
    let history = [];
    try {
        history = JSON.parse(localStorage.getItem('japaneseStudyApp_ReadingHistory') || '[]');
    } catch (e) {}

    if (history.length === 0) {
        UI.sentenceHistoryIndicator.innerHTML = `Recently studied: None`;
    } else {
        UI.sentenceHistoryIndicator.innerHTML = `Recently studied: ${history.join(', ')}`;
    }
}

function updateDevSentenceHistory(start, end) {
    let history = [];
    try {
        history = JSON.parse(localStorage.getItem('japaneseStudyApp_DevReadingHistory') || '[]');
    } catch (e) {}

    const subsetsStudied = end ? Array.from({length: end - start + 1}, (_, i) => start + i) : [start];
    
    subsetsStudied.forEach(subset => {
        if (history[history.length - 1] !== subset) {
            history.push(subset);
        }
    });

    if (history.length > 5) history = history.slice(-5);

    localStorage.setItem('japaneseStudyApp_DevReadingHistory', JSON.stringify(history));
    renderDevSentenceHistory();
}

function renderDevSentenceHistory() {
    if (!UI.devHistoryIndicator) return;
    let history = [];
    try {
        history = JSON.parse(localStorage.getItem('japaneseStudyApp_DevReadingHistory') || '[]');
    } catch (e) {}

    if (history.length === 0) {
        UI.devHistoryIndicator.innerHTML = `Recently studied: None`;
    } else {
        UI.devHistoryIndicator.innerHTML = `Recently studied: ${history.join(', ')}`;
    }
}

function renderDevSentenceMasterList() {
    const container = document.getElementById('master-list-dev-sentences');
    if (!container || !AppState.devSubsets) return;

    const html = [];
    for (let i = 1; i <= AppState.devSubsets.length; i++) {
        const isChecked = AppState.devMasteredSubsets.has(i.toString());
        html.push(`
            <label class="checkbox-label active-option">
                <input type="checkbox" class="dev-mastered-subset-toggle" value="${i}" ${isChecked ? 'checked' : ''}>
                <span class="custom-checkbox"></span>
                Subset ${i}
            </label>
        `);
    }
    container.innerHTML = html.join('');
}

function speakJapanese(text) {
    if (!text) return;
    window.speechSynthesis.cancel(); // Stop any current speech
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ja-JP';
    window.speechSynthesis.speak(utterance);
}


// Calculates string similarity using Levenshtein Distance, Returns a percentage from 0 to 100

function calculateSimilarity(str1, str2) {
    if (!str1 || !str2) return 0;
    const s1 = str1.toLowerCase();
    const s2 = str2.toLowerCase();
    
    const m = s1.length;
    const n = s2.length;
    const d = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

    for (let i = 0; i <= m; i++) d[i][0] = i;
    for (let j = 0; j <= n; j++) d[0][j] = j;

    for (let j = 1; j <= n; j++) {
        for (let i = 1; i <= m; i++) {
            const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
            d[i][j] = Math.min(
                d[i - 1][j] + 1,      // deletion
                d[i][j - 1] + 1,      // insertion
                d[i - 1][j - 1] + cost // substitution
            );
        }
    }
    
    const maxLength = Math.max(m, n);
    return ((maxLength - d[m][n]) / maxLength) * 100;
}

function updateCounter() {
    UI.sessionCounter.textContent = `${AppState.completedCount} / ${AppState.originalTotal}${examTimeLeft()}`;
}

function finishSession() {
    AppState.sessionOver = true;          // study time stops (exam results included)
    clearPendingNext();
    if (AppState.exam) {
        AppState.isGrading = false;
        clearElementFlash(UI.answerInput);
        showExamResults();
        return;
    }
    if (UI.kb1NoneBtn) UI.kb1NoneBtn.classList.add('hidden');
    if (AppState.flashTimer) {
        clearTimeout(AppState.flashTimer);
        AppState.flashTimer = null;
    }

    AppState.isGrading = false;
    clearElementFlash(UI.answerInput);
    clearElementFlash(UI.groupBtnsContainer);

    if (isFlashMode()) {
        const totalScore = AppState.sessionResults.reduce((sum, res) => sum + res.score, 0);
        const averageScore = AppState.sessionResults.length > 0 ? (totalScore / AppState.sessionResults.length).toFixed(1) : 0;
        UI.promptText.innerHTML = `Session Complete! <br><span style="color: var(--accent-color);">Average Accuracy: ${averageScore}%</span>`;
        
        // Show total completed for endless mode
        UI.sessionCounter.textContent = `${AppState.completedCount} Completed`;
        
        // Hide the retake button for endless flash mode
        UI.retakeBtn.classList.add('hidden');
    } else {
        UI.promptText.innerHTML = `Session Complete! <span>Great job!</span>`;
        // Show standard ratio for fixed modes
        UI.sessionCounter.textContent = `${AppState.originalTotal} / ${AppState.originalTotal}`;
        
        // --- NEW: Show the retake button for standard modes ---
        UI.retakeBtn.classList.remove('hidden');
    }

    UI.answerInput.style.display = 'none';
    UI.submitBtn.style.display = 'none';
    UI.groupBtnsContainer.style.display = 'none';
    if (UI.choiceBtnsContainer) UI.choiceBtnsContainer.classList.add('hidden');
    UI.revealBtn.textContent = 'Back to Settings';
    
    UI.revealBtn.onclick = resetToSettings;
    UI.skipBtn.classList.add('hidden');     // nothing left to skip (clearPendingNext above showed it again)
    // 漢字基礎１: Reveal was hidden during the session -- show Back to Settings instead
    if (isCourseCat()) {
        UI.revealBtn.classList.remove('hidden');
        addReadingsNextStep();
    }
}

// --- Suggested study order (round 10): kun'yomi -> on'yomi -> both -> words. Encouraged, never forced. ---
// First-try results of the current course-tab session: each question counts once, on its first answer
// (a Reveal on the first look counts as a miss; retypes and re-asks don't count).
function resetFirstTry() { AppState.firstTry = { seen: new WeakSet(), n: 0, ok: 0 }; }
function recordFirstTry(q, correct) {
    const F = AppState.firstTry;
    if (!F || !q || F.seen.has(q) || !isCourseCat()) return;
    F.seen.add(q); F.n++; if (correct) F.ok++;
}
const EASY_RATE = 0.9, EASY_MIN = 10;     // "easy": >= 90 % right on the first try, >= 10 cards
// End of a Kanji readings session that was easy: one line + a button for the next stage (same Units/Steps).
function addReadingsNextStep() {
    const C = activeCourse(), F = AppState.firstTry;
    if (!C || !C.readingsNext || AppState.currentStudyMode !== 'kb1-kanji' || !F || F.n < EASY_MIN || F.ok / F.n < EASY_RATE) return;
    const s = C.readingsNext();
    if (!s) return;
    const pct = Math.round(100 * F.ok / F.n);
    UI.promptText.insertAdjacentHTML('beforeend', `<div class="kb1-next-step" data-stage="${s.stage}">` +
        `<div class="kb1-next-text">${KB1Core.escapeHtml(s.text)} <span class="kb1-next-pct">(${pct} % right first time)</span></div>` +
        `<button type="button" class="btn btn-primary kb1-next-step-btn">${KB1Core.escapeHtml(s.button)}</button></div>`);
    UI.promptText.querySelector('.kb1-next-step-btn').addEventListener('click', () => {
        s.apply();
        AppState.currentStudyMode = C.mode();
        resetToSettings();
        saveSettings();
        updateModeUI();
        updateLiveEstimator();
        initializeSession();
    });
}

function retakeSession() {
    clearPendingNext();
    UI.studySection.querySelector('.study-card')?.classList.remove('kb1-wide');
    if (UI.kb1PractiseBtn) UI.kb1PractiseBtn.classList.add('hidden');
    AppState.studyQueue = [...AppState.initialQueue];
    AppState.studyQueue.forEach(q => { if (q.kb1 || !isCourseCat()) q.step = 0; });
    resetFirstTry();
    AppState.sessionOver = false;
    AppState.completedCount = 0;
    AppState.readingRevealed = false;
    AppState.isKanjiDrawingMode = false;
    AppState.activeFuriganaIndex = -1;
    AppState.isGrading = false;
    AppState.lastSubmitTime = 0;
    
    clearElementFlash(UI.answerInput);
    clearElementFlash(UI.groupBtnsContainer);

    // Reset the inline styles applied during the finished state
    UI.answerInput.style.display = '';
    UI.submitBtn.style.display = '';
    UI.groupBtnsContainer.style.display = '';
    if (UI.choiceBtnsContainer) { clearElementFlash(UI.choiceBtnsContainer); UI.choiceBtnsContainer.classList.add('hidden'); }
    UI.answerInput.classList.remove('hidden');
    UI.submitBtn.classList.remove('hidden');
    UI.revealBtn.textContent = isFlashMode() ? 'End Session' : 'Reveal';
    
    UI.revealBtn.onclick = null;
    UI.retakeBtn.classList.add('hidden');
    
    toggleUIInputs();
    loadNextQuestion();
}

function resetToSettings() {
    clearPendingNext();
    UI.studySection.querySelector('.study-card')?.classList.remove('kb1-wide');
    stopExamTimer();
    AppState.exam = null;
    if (UI.kb1PractiseBtn) UI.kb1PractiseBtn.classList.add('hidden');
    if (UI.kb1NoneBtn) UI.kb1NoneBtn.classList.add('hidden');
    window.speechSynthesis.cancel(); // Stop any currently playing audio
    
    AppState.studyQueue = [];
    AppState.completedCount = 0;
    AppState.readingRevealed = false;
    AppState.isKanjiDrawingMode = false;
    AppState.activeFuriganaIndex = -1;
    AppState.isGrading = false;
    AppState.lastSubmitTime = 0;
    
    clearElementFlash(UI.answerInput);
    clearElementFlash(UI.groupBtnsContainer);

    UI.answerInput.style.display = '';
    UI.submitBtn.style.display = '';
    UI.groupBtnsContainer.style.display = '';
    if (UI.choiceBtnsContainer) { clearElementFlash(UI.choiceBtnsContainer); UI.choiceBtnsContainer.classList.add('hidden'); }
    UI.answerInput.classList.remove('hidden');
    UI.submitBtn.classList.remove('hidden');
    UI.answerInput.value = '';
    UI.revealBtn.textContent = 'Reveal';
    
    UI.revealBtn.onclick = null;
    UI.retakeBtn.classList.add('hidden');
    
    UI.studySection.classList.add('hidden');
    UI.settingsSection.classList.remove('hidden');
    
    updateLiveEstimator();
}

// Map tracking active flash timers and true baseline border styles per element
const activeFlashes = new WeakMap();

function isKnownFlashColor(color) {
    if (!color) return false;
    return (
        color === 'var(--error-color)' ||
        color === 'var(--success-color)' ||
        color === 'var(--accent-color)' ||
        color.includes('239, 68, 68') ||
        color.includes('16, 185, 129') ||
        color.includes('92, 138, 255')
    );
}

function clearElementFlash(element) {
    if (!element) return;
    const flashInfo = activeFlashes.get(element);
    if (flashInfo) {
        clearTimeout(flashInfo.timerId);
        element.style.borderColor = flashInfo.originalBorderColor;
        element.style.borderWidth = flashInfo.originalBorderWidth;
        element.style.borderStyle = flashInfo.originalBorderStyle;
        if (element === UI.groupBtnsContainer && !flashInfo.originalBorderStyle) {
            element.style.borderStyle = 'none';
        }
        activeFlashes.delete(element);
    } else {
        const currentBorder = element.style.borderColor;
        if (isKnownFlashColor(currentBorder)) {
            element.style.borderColor = '';
            element.style.borderWidth = '';
            element.style.borderStyle = (element === UI.groupBtnsContainer) ? 'none' : '';
        }
    }
}

function flashElementColor(element, color, duration = 400) {
    if (!element) return;

    let flashInfo = activeFlashes.get(element);

    if (flashInfo) {
        // Clear pending revert timeout so multiple rapid calls do not prematurely reset or overwrite styles
        clearTimeout(flashInfo.timerId);
    } else {
        // Record baseline styles. If the element currently has a flash color, baseline must be clean ''
        const currentBorderColor = element.style.borderColor;
        flashInfo = {
            originalBorderColor: isKnownFlashColor(currentBorderColor) ? '' : currentBorderColor,
            originalBorderStyle: element.style.borderStyle,
            originalBorderWidth: element.style.borderWidth
        };
    }

    element.style.borderColor = color;
    element.style.borderWidth = '2px';
    element.style.borderStyle = 'solid';

    flashInfo.timerId = setTimeout(() => {
        element.style.borderColor = flashInfo.originalBorderColor;
        element.style.borderWidth = flashInfo.originalBorderWidth;
        element.style.borderStyle = flashInfo.originalBorderStyle;
        if (element === UI.groupBtnsContainer && !flashInfo.originalBorderStyle) {
            element.style.borderStyle = 'none';
        }
        activeFlashes.delete(element);
    }, duration);

    activeFlashes.set(element, flashInfo);
}

// Some sentence data tokenizes punctuation (、。？！, etc.) as its own
// component, e.g. { word_text: "、", word_reading: "、" }. The reading the
// user types has ALL punctuation stripped before comparison (see
// evaluateAnswer), so a non-empty reading of just "、" can never actually be
// typed -- it must never consume a cursor position or be reportable as "the"
// error, or it incorrectly flags the comma itself as a mistake regardless of
// where the user's real typo (if any) is.
function isPunctuationOnlyText(text) {
    return !!text && /^[。、？！\.\?!,]+$/.test(text);
}

// Evaluates the user's input against the chunked components to find the error point.
function findFirstErrorComponent(userInput, components) {
    let cursor = 0;

    for (let i = 0; i < components.length; i++) {
        const comp = components[i];
        const expectedReading = comp.word_reading;

        if (!expectedReading) continue; // Safety check for empty readings
        if (isPunctuationOnlyText(comp.word_text)) continue; // Never a real "word" to get wrong

        if (userInput[cursor] === '-') return i;

        const inputChunk = userInput.substring(cursor, cursor + expectedReading.length);
        if (inputChunk !== expectedReading) return i;

        cursor += expectedReading.length;
    }
    return -1;
}

//Renders the sentence by mapping components onto the full base text.
//Preserves original punctuation and injects hoverable dictionary tooltips.

function renderReadingSentence(japaneseText, components, activeIndex) {
    let result = '';
    let remainingText = japaneseText || '';

    if (!components || components.length === 0) return japaneseText;

    components.forEach((comp, i) => {
        const wordIndex = remainingText.indexOf(comp.word_text);
        
        if (wordIndex !== -1) {
            // Append any skipped characters (like punctuation) before the component
            result += remainingText.substring(0, wordIndex);

            // Some sentence data tokenizes punctuation as its own component
            // (e.g. "、" with word_reading "、"). It's not a real word -- don't
            // make it hoverable/clickable, and never give it a furigana hint
            // (findFirstErrorComponent already skips it when picking activeIndex,
            // but guard here too in case activeIndex ever points at it directly).
            if (isPunctuationOnlyText(comp.word_text)) {
                result += comp.word_text;
                remainingText = remainingText.substring(wordIndex + comp.word_text.length);
                return;
            }

            // Determine tooltip translation:
            // 1. Prioritize pre-embedded comp.english_meaning if present.
            // 2. If comp.english_meaning is an empty string or undefined (such as for punctuation or particles), keep blank.
            // 3. Fallback to dictionary lookup only as a safety net if english_meaning is missing entirely.
            let translation = "";
            if (typeof comp.english_meaning !== 'undefined') {
                translation = comp.english_meaning ? comp.english_meaning.trim() : "";
            } else {
                const isLikelyParticle = comp.type === "Particle" || (comp.word_text.length === 1 && !/[\u4E00-\u9FAF]/.test(comp.word_text));
                if (!isLikelyParticle) {
                    translation = getWordTranslation(comp.word_text, comp.word_reading) || "";
                }
            }

            const safeTranslation = translation ? translation.replace(/"/g, '&quot;') : "";
            const safeWord = comp.word_text.replace(/"/g, '&quot;');
            const safeReading = (comp.word_reading || '').replace(/"/g, '&quot;');
            const hasKanji = /[一-龯]/.test(comp.word_text);

            // Build the wrapper with the tooltip data attribute, plus the
            // data needed to look up stroke order on click for kanji words.
            let wordHtml = `<span class="hover-word${hasKanji ? ' has-kanji' : ''}" data-translation="${safeTranslation}" data-word="${safeWord}" data-reading="${safeReading}">`;

            // Append the target component, adding Furigana if it's the active index
            if (i === activeIndex && comp.word_reading) {
                wordHtml += `<ruby>${comp.word_text}<rt>${comp.word_reading}</rt></ruby>`;
            } else {
                wordHtml += comp.word_text;
            }
            
            wordHtml += `</span>`;
            result += wordHtml;

            // Slice off the processed portion to move the cursor forward
            remainingText = remainingText.substring(wordIndex + comp.word_text.length);
        }
    });

    // Append any trailing text (like the final period '。')
    result += remainingText;
    
    return result;
}


// A word by id: the app's vocabulary, then the unlocked class vocabulary (same format).
function findWordById(id) {
    return AppState.omniDatabase.find(word => word.id === id) || (window.KB1 ? window.KB1.findWord(id) : null)
        || (window.Course ? window.Course.findWord(id) : null);
}

// Helper function to find an exact string match in the base or explicit forms.

function findExactMatch(text, reading) {
    if (!text && !reading) return null;

    // 1. Try to find a direct match on the base form (data.json words only, not the N3–N1 files)
    const db = AppState.baseDatabase;
    let match = db.find(w => 
        (w.base.kanji && w.base.kanji === text) || 
        (w.base.kana === text) || 
        (w.base.kana === reading)
    );
    if (match) return match;

    // 2. Try the explicit conjugated forms (masu, te, ta, nai, negative, etc.)
    return db.find(w => {
        if (!w.forms) return false;
        return Object.values(w.forms).some(form => 
            (form.kanji && form.kanji === text) || 
            (form.kana === text) ||
            (form.kana === reading)
        );
    });
}

// Scans the OmniDatabase for a matching kanji or kana string and returns the English meaning. Includes fuzzy suffix matching to catch advanced conjugations (e.g. ました -> ます).
function getWordTranslation(text, reading) {
    if (!AppState.omniDatabase) return "";

    // Step 1: Check for an exact match first
    let match = findExactMatch(text, reading);
    if (match) return match.meaning;

    // Step 2: Fuzzy Suffix Matching
    // Map long conversational suffixes back to the standard forms stored in data.json
    const suffixMap = [
        // Masu-stem conjugations -> revert to 'ます' (masu)
        { endings: ['ませんでした', 'ません', 'ました', 'ましょう', 'たいん', 'たい'], replaceWith: 'ます' },
        // Te-form continuous/trials -> revert to 'て' (te)
        { endings: ['ています', 'ている', 'てみて'], replaceWith: 'て' },
        // Ta-form conditionals -> revert to 'た' (ta)
        { endings: ['たら'], replaceWith: 'た' },
        // Adjective polite negative -> revert to 'くない' (negative)
        { endings: ['くありません'], replaceWith: 'くない' },
        // Adjective adverbial -> revert to 'い' (base)
        { endings: ['く'], replaceWith: 'い' },
        // Na-adjective noun modifier -> revert to base (remove 'な')
        { endings: ['な'], replaceWith: '' },
        // 'Seems like' (sou) for i-adjectives -> revert to 'い'
        { endings: ['そう'], replaceWith: 'い' }
    ];

    for (let rule of suffixMap) {
        for (let ending of rule.endings) {
            // Check if the current word ends with one of the target suffixes
            if (text.endsWith(ending) || (reading && reading.endsWith(ending))) {
                
                // Strip the ending and swap it with the known form
                const fuzzyText = text.endsWith(ending) 
                    ? text.slice(0, -ending.length) + rule.replaceWith 
                    : text;
                    
                const fuzzyReading = (reading && reading.endsWith(ending)) 
                    ? reading.slice(0, -ending.length) + rule.replaceWith 
                    : reading;
                
                // Search the database again using the simplified string
                match = findExactMatch(fuzzyText, fuzzyReading);
                if (match) return match.meaning;
            }
        }
    }

    return "";
}

// --- STATE PERSISTENCE ---

// Stable settings key for a checkbox, from its id or data-* attribute. Boxes without one (known-word,
// mastered-subset and kana toggles, which keep their own state) are not saved. Older versions keyed
// id-less boxes as cb_<index>, which shifted with dynamic boxes; those keys are ignored and dropped.
function settingsKey(cb) {
    const d = cb.dataset;
    if (cb.id === 'usage-on') return null;     // the Account panel's tick-box keeps its own value (usage.js, nlUsageOn)
    if (cb.id) return cb.id;
    if (d.groupTarget) return d.groupTarget;
    if (d.formTarget) return d.formTarget;
    if (d.jlptTarget) return d.jlptTarget;
    if (d.adjGroup) return `adjGroup:${d.adjGroup}`;
    if (d.adjForm) return `adjForm:${d.adjForm}`;
    if (d.nounGroup) return `nounGroup:${d.nounGroup}`;
    return null;
}

function saveSettings() {
    const checkboxes = UI.settingsSection.querySelectorAll('input[type="checkbox"]');
    const settingsState = {};
    
    // Subset ticks of the other vocabulary tabs aren't on the page: keep their saved values
    // (old shared subset-<i> keys are not carried over, so they are dropped here)
    try {
        const prev = JSON.parse(localStorage.getItem('japaneseStudyApp_Settings') || '{}');
        for (const [k, v] of Object.entries(prev)) if (/^subset-(verb|adjective|noun)-\d+$/.test(k)) settingsState[k] = v;
    } catch (_) { /* unreadable: start fresh */ }
    checkboxes.forEach(cb => {
        const key = settingsKey(cb);
        if (key) settingsState[key] = cb.checked;
    });

    // Save both verb and sentence modes
    const activeVerbRadio = UI.settingsSection.querySelector('input[name="verb-study-mode"]:checked');
    if (activeVerbRadio) settingsState['verb-study-mode'] = activeVerbRadio.value;
    // Nouns mode and the Conjugation forms (round 30)
    ['noun-study-mode', 'given-form', 'target-form'].forEach(name => {
        const r = UI.settingsSection.querySelector(`input[name="${name}"]:checked`);
        if (r) settingsState[name] = r.value;
    });

    const activeSentenceRadio = UI.settingsSection.querySelector('input[name="sentence-study-mode"]:checked');
    if (activeSentenceRadio) settingsState['sentence-study-mode'] = activeSentenceRadio.value;

    const activeKb1Mode = UI.settingsSection.querySelector('input[name="kb1-mode"]:checked');
    if (activeKb1Mode) settingsState['kb1-mode'] = activeKb1Mode.value;
    const activeCourseMode = UI.settingsSection.querySelector('input[name="course-mode"]:checked');
    if (activeCourseMode) settingsState['course-mode'] = activeCourseMode.value;
    // Kanji Course Units as labels ("N5:1"); kept from the saved state until the Units are drawn
    const units = window.Course && window.Course.unitLabels ? window.Course.unitLabels() : null;
    if (units) settingsState.courseUnits = units;
    else {
        try {
            const prev = JSON.parse(localStorage.getItem('japaneseStudyApp_Settings') || '{}');
            if (Array.isArray(prev.courseUnits)) settingsState.courseUnits = prev.courseUnits;
        } catch (_) { /* unreadable: the default Unit */ }
    }
    ['kb1-exam-count', 'kb1-exam-minutes'].forEach(id => {
        const el = document.getElementById(id);
        if (el) settingsState[id] = el.value;
    });

    const activeSubsetMode = UI.settingsSection.querySelector('input[name="subset-mode"]:checked');
    if (activeSubsetMode) settingsState['subset-mode'] = activeSubsetMode.value;
    
    settingsState['sentenceSubsetStart'] = UI.sentenceSubsetStart.value;
    settingsState['sentenceSubsetEnd'] = UI.sentenceSubsetEnd.value;

    const activeDevSubsetMode = UI.settingsSection.querySelector('input[name="dev-subset-mode"]:checked');
    if (activeDevSubsetMode) settingsState['dev-subset-mode'] = activeDevSubsetMode.value;

    if (UI.devSubsetStart) settingsState['devSubsetStart'] = UI.devSubsetStart.value;
    if (UI.devSubsetEnd) settingsState['devSubsetEnd'] = UI.devSubsetEnd.value;

    // Save the new SRS inputs
    if (UI.srsInitialDelay) settingsState['srsInitialDelay'] = UI.srsInitialDelay.value;
    if (UI.srsFinalDelay) settingsState['srsFinalDelay'] = UI.srsFinalDelay.value;

    localStorage.setItem('japaneseStudyApp_Settings', JSON.stringify(settingsState));
}

function loadSettings() {
    let settingsState = null;
    try {
        const savedData = localStorage.getItem('japaneseStudyApp_Settings');
        if (savedData) settingsState = JSON.parse(savedData);
    } catch (error) {
        console.warn('Failed to parse settings from localStorage during loadSettings.', error);
    }

    if (settingsState) {
        // Load static checkboxes first
        const staticCheckboxes = UI.settingsSection.querySelectorAll('input[type="checkbox"]:not([data-subset-index])');
        
        staticCheckboxes.forEach(cb => {
            const key = settingsKey(cb);
            if (key && settingsState[key] !== undefined && !cb.disabled) {
                cb.checked = settingsState[key];
            }
        });

        // Restore radio states properly
        ['noun-study-mode', 'given-form', 'target-form'].forEach(name => {
            const radio = settingsState[name] && UI.settingsSection.querySelector(`input[name="${name}"][value="${settingsState[name]}"]`);
            if (radio) radio.checked = true;
        });
        // An old save's "Group Identification" mode is Conjugation, Dictionary → Group now (round 30, R29-5)
        if (settingsState['verb-study-mode'] === 'group') {
            settingsState['verb-study-mode'] = 'conjugation';
            const given = UI.settingsSection.querySelector('input[name="given-form"][value="base"]');
            const target = UI.settingsSection.querySelector('input[name="target-form"][value="group"]');
            if (given) given.checked = true;
            if (target) target.checked = true;
        }
        if (settingsState['verb-study-mode']) {
            const radio = UI.settingsSection.querySelector(`input[name="verb-study-mode"][value="${settingsState['verb-study-mode']}"]`);
            if (radio) radio.checked = true;
        }
        if (settingsState['sentence-study-mode']) {
            const radio = UI.settingsSection.querySelector(`input[name="sentence-study-mode"][value="${settingsState['sentence-study-mode']}"]`);
            if (radio) radio.checked = true;
        }
        ['kb1-exam-count', 'kb1-exam-minutes'].forEach(id => {
            const el = document.getElementById(id);
            if (el && settingsState[id]) el.value = settingsState[id];
        });
        if (settingsState['kb1-mode']) {
            const radio = UI.settingsSection.querySelector(`input[name="kb1-mode"][value="${settingsState['kb1-mode']}"]`);
            if (radio) radio.checked = true;
        }
        if (settingsState['course-mode']) {
            const radio = UI.settingsSection.querySelector(`input[name="course-mode"][value="${settingsState['course-mode']}"]`);
            if (radio) radio.checked = true;
        }
        if (settingsState['subset-mode']) {
            const radio = UI.settingsSection.querySelector(`input[name="subset-mode"][value="${settingsState['subset-mode']}"]`);
            if (radio) {
                radio.checked = true;
                UI.sentenceSubsetEndWrapper.classList.toggle('hidden', radio.value === 'single');
            }
        }
        if (settingsState['dev-subset-mode']) {
            const radio = UI.settingsSection.querySelector(`input[name="dev-subset-mode"][value="${settingsState['dev-subset-mode']}"]`);
            if (radio) {
                radio.checked = true;
                const isSingle = radio.value === 'single';
                if (UI.devSubsetTo) UI.devSubsetTo.classList.toggle('hidden', isSingle);
                if (UI.devSubsetEnd) UI.devSubsetEnd.classList.toggle('hidden', isSingle);
            }
        }

        // Initialize the study mode based on whatever tab is currently active (every tab: round 30, B0)
        AppState.currentStudyMode = tabStudyMode(AppState.currentCategory);
        
        if (settingsState['sentenceSubsetStart']) UI.sentenceSubsetStart.value = settingsState['sentenceSubsetStart'];
        if (settingsState['sentenceSubsetEnd']) UI.sentenceSubsetEnd.value = settingsState['sentenceSubsetEnd'];
        if (settingsState['devSubsetStart'] && UI.devSubsetStart) UI.devSubsetStart.value = settingsState['devSubsetStart'];
        if (settingsState['devSubsetEnd'] && UI.devSubsetEnd) UI.devSubsetEnd.value = settingsState['devSubsetEnd'];
        
        // Load the new SRS inputs
        if (settingsState['srsInitialDelay'] && UI.srsInitialDelay) UI.srsInitialDelay.value = settingsState['srsInitialDelay'];
        if (settingsState['srsFinalDelay'] && UI.srsFinalDelay) UI.srsFinalDelay.value = settingsState['srsFinalDelay'];

        updateModeUI();
    }
}

// --- DEV TAB CRYPTO & UNLOCK ---

function base64ToUint8Array(base64) {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
}

// Fetches an encrypted JSON file ({salt, nonce, ciphertext}, base64) and decrypts it with the password:
// PBKDF2-SHA256 (iterations stored in the file, default 100,000) -> AES-256-GCM. Throws on a wrong password.
// Used by the Dev and 漢字基礎１ tabs.
async function decryptEncFile(url, password) {
    const resp = await fetch(url, { cache: 'no-store' });
    if (!resp.ok) {
        throw new Error(`Failed to fetch ${url} (${resp.status})`);
    }

    const encData = await resp.json();
    const { salt, nonce, ciphertext } = encData;

    if (!salt || !nonce || !ciphertext) {
        throw new Error("Invalid encrypted file format.");
    }

    const saltBytes = base64ToUint8Array(salt);
    const nonceBytes = base64ToUint8Array(nonce);
    const cipherBytes = base64ToUint8Array(ciphertext);

    // 1. Import password as raw key material for PBKDF2
    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
        "raw",
        enc.encode(password),
        { name: "PBKDF2" },
        false,
        ["deriveKey"]
    );

    // 2. Derive 256-bit AES-GCM key using PBKDF2 (SHA-256). Newer files store their iteration
    //    count; older ones (sentences_dev.enc) used 100,000.
    const aesKey = await window.crypto.subtle.deriveKey(
        {
            name: "PBKDF2",
            salt: saltBytes,
            iterations: Number(encData.iterations) || 100000,
            hash: "SHA-256"
        },
        keyMaterial,
        { name: "AES-GCM", length: 256 },
        false,
        ["decrypt"]
    );

    // 3. Decrypt ciphertext using AES-GCM with nonce
    const decryptedBuffer = await window.crypto.subtle.decrypt(
        {
            name: "AES-GCM",
            iv: nonceBytes
        },
        aesKey,
        cipherBytes
    );

    return JSON.parse(new TextDecoder().decode(decryptedBuffer));
}

async function decryptDevData(password) {
    if (!password) {
        if (UI.devPasswordInput) flashElementColor(UI.devPasswordInput, 'var(--error-color)');
        if (UI.devErrorMsg) UI.devErrorMsg.textContent = 'Please enter a password';
        return;
    }

    if (UI.devErrorMsg) UI.devErrorMsg.textContent = '';
    if (UI.devUnlockBtn) {
        UI.devUnlockBtn.disabled = true;
        UI.devUnlockBtn.textContent = 'Unlocking...';
    }

    try {
        const parsedData = await decryptEncFile('sentences_dev.enc', password);

        AppState.devSentenceDatabase = parsedData;
        AppState.isDevUnlocked = true;

        // Chunk devSentenceDatabase into an array of subsets of 9 sequential sentences (41 subsets of 9 + 1 remainder subset of 3 = 42 subsets)
        const devSubsets = [];
        for (let i = 0; i < AppState.devSentenceDatabase.length; i += 9) {
            devSubsets.push(AppState.devSentenceDatabase.slice(i, i + 9));
        }
        AppState.devSubsets = devSubsets;

        // Populate Mastered Subsets checklist
        renderDevSentenceMasterList();

        // Render dev reading history
        renderDevSentenceHistory();

        if (UI.devLockView) UI.devLockView.classList.add('hidden');
        if (UI.devSettingsView) UI.devSettingsView.classList.remove('hidden');
        if (UI.devErrorMsg) UI.devErrorMsg.textContent = '';
        if (UI.devPasswordInput) UI.devPasswordInput.value = '';

        updateLiveEstimator();

    } catch (err) {
        console.warn("Dev decryption failed:", err);
        if (UI.devPasswordInput) {
            flashElementColor(UI.devPasswordInput, 'var(--error-color)');
            UI.devPasswordInput.focus();
        }
        if (UI.devErrorMsg) {
            UI.devErrorMsg.textContent = 'Incorrect password';
        }
    } finally {
        if (UI.devUnlockBtn) {
            UI.devUnlockBtn.disabled = false;
            UI.devUnlockBtn.textContent = 'Unlock';
        }
    }
}

// --- EVENT LISTENERS ---

UI.startBtn.addEventListener('click', initializeSession);
// × during a mock exam ends it and shows the results so far; otherwise back to settings
UI.closeSessionBtn.addEventListener('click', () => (AppState.exam ? finishSession() : resetToSettings()));

UI.submitBtn.addEventListener('click', () => {
    evaluateAnswer(UI.answerInput.value);
});

if (UI.skipBtn) {
    UI.skipBtn.addEventListener('click', (e) => {
        if (AppState.retypeQ) { if (e.detail > 0) skipRetype(); return; }
        skipCurrentQuestion();
    });
}

// Multiple-choice buttons (class questions): click, or press 1-4
if (UI.choiceBtnsContainer) {
    UI.choiceBtnsContainer.addEventListener('click', (e) => {
        const btn = e.target.closest('.choice-btn');
        if (!btn) return;
        const label = btn.querySelector('.choice-label');
        evaluateAnswer(label ? label.textContent : '');
    });
}
document.addEventListener('keydown', (e) => {
    if (AppState.pendingNext && (e.key === 'Enter' || e.key === ' ') && e.target !== UI.answerInput && !UI.studySection.classList.contains('hidden')) {
        e.preventDefault();
        evaluateAnswer('');
        return;
    }
    if (AppState.pendingNext) return;
    if (!UI.choiceBtnsContainer || UI.choiceBtnsContainer.classList.contains('hidden')) return;
    if (UI.studySection.classList.contains('hidden') || e.ctrlKey || e.metaKey || e.altKey) return;
    const n = parseInt(e.key, 10);
    const btns = UI.choiceBtnsContainer.querySelectorAll('.choice-btn');
    if (n >= 1 && n <= btns.length) { e.preventDefault(); btns[n - 1].click(); }
});

if (UI.kb1NoneBtn) UI.kb1NoneBtn.addEventListener('click', () => evaluateAnswer('なし'));

UI.groupChoiceBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
        evaluateAnswer(e.target.dataset.answer);
    });
});

UI.retakeBtn.addEventListener('click', retakeSession);

UI.sentenceSubsetStart.addEventListener('input', () => { saveSettings(); updateLiveEstimator(); });
UI.sentenceSubsetEnd.addEventListener('input', () => { saveSettings(); updateLiveEstimator(); });

if (UI.devSubsetStart) {
    UI.devSubsetStart.addEventListener('input', () => { saveSettings(); updateLiveEstimator(); });
}
if (UI.devSubsetEnd) {
    UI.devSubsetEnd.addEventListener('input', () => { saveSettings(); updateLiveEstimator(); });
}
if (UI.devSubsetSingle) {
    UI.devSubsetSingle.addEventListener('change', () => {
        if (UI.devSubsetTo) UI.devSubsetTo.classList.add('hidden');
        if (UI.devSubsetEnd) UI.devSubsetEnd.classList.add('hidden');
        saveSettings();
        updateLiveEstimator();
    });
}
if (UI.devSubsetRange) {
    UI.devSubsetRange.addEventListener('change', () => {
        if (UI.devSubsetTo) UI.devSubsetTo.classList.remove('hidden');
        if (UI.devSubsetEnd) UI.devSubsetEnd.classList.remove('hidden');
        saveSettings();
        updateLiveEstimator();
    });
}

UI.flashSpeedSlider.addEventListener('input', () => {
    UI.flashSpeedNumber.value = UI.flashSpeedSlider.value;
});

UI.flashSpeedNumber.addEventListener('input', () => {
    UI.flashSpeedSlider.value = UI.flashSpeedNumber.value;
});

UI.flashLengthSlider.addEventListener('input', () => {
    UI.flashLengthNumber.value = UI.flashLengthSlider.value;
});

UI.flashLengthNumber.addEventListener('input', () => {
    UI.flashLengthSlider.value = UI.flashLengthNumber.value;
});

// Toggle the Kanji Handwriting Keyboard Instructions
if (UI.kanjiInfoIcon) {
    UI.kanjiInfoIcon.addEventListener('click', () => {
        UI.kanjiTipBox.classList.toggle('hidden');
    });
}

UI.srsInitialDelay.addEventListener('input', saveSettings);
UI.srsFinalDelay.addEventListener('input', saveSettings);

UI.revealBtn.addEventListener('click', () => {
    // Prevent the reveal logic from firing if we are clicking "Back to Settings"
    if (UI.revealBtn.textContent === 'Back to Settings') return;

    if (isFlashMode() && UI.revealBtn.textContent === 'End Session') {
        finishSession();
        return;
    }

    if (isCourseCat() && !isReadingQuestion(AppState.studyQueue[0])) {
        if (AppState.isGrading || AppState.pendingNext || AppState.retypeQ || AppState.exam || AppState.studyQueue.length === 0) return;
        AppState.isGrading = true;
        gradeClassQuestion(AppState.studyQueue[0], null);
        return;
    }

    if (AppState.studyQueue.length > 0) {
        if (AppState.isGrading || AppState.pendingNext || AppState.retypeQ) return;
        if (!isReadingQuestion(AppState.studyQueue[0]) && !isCourseCat()) {
            AppState.isGrading = true;
            mainAnswered(AppState.studyQueue[0], false, isGroupMode() ? UI.groupBtnsContainer : UI.answerInput);
            return;
        }
        const isGroupActive = isGroupMode();
        const visualTarget = isGroupActive ? UI.groupBtnsContainer
            : (AppState.studyQueue[0].choices ? UI.choiceBtnsContainer : UI.answerInput);
        AppState.isGrading = true;
        handleIncorrectAnswer(AppState.studyQueue[0], visualTarget);
    }
});

UI.answerInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        if (e.isComposing || e.keyCode === 229) return;
        e.preventDefault();
        evaluateAnswer(UI.answerInput.value);
    }
});

UI.settingsSection.addEventListener('change', (e) => {
    if (e.target.type === 'checkbox' || e.target.type === 'radio') {
        // --- NEW: Kanji Options Mutual Exclusivity ---
        if (e.target.id === 'kanji-practice-toggle' && e.target.checked) {
            if (UI.kanjiRevealToggle) {
                UI.kanjiRevealToggle.checked = false;
            }
        }
        if (e.target.id === 'kanji-reveal-toggle' && e.target.checked) {
            if (UI.kanjiPracticeToggle) {
                UI.kanjiPracticeToggle.checked = false;
            }
        }
        // Handle Verb Study Mode Radios
        if (e.target.name === 'verb-study-mode') {
            AppState.currentStudyMode = e.target.value;
            updateModeUI();
        }
        // Nouns Study Mode (round 30): word → reading or meaning → word
        if (e.target.name === 'noun-study-mode') {
            AppState.currentStudyMode = e.target.value;
            updateModeUI();
        }

        // Handle 漢字基礎１ and Kanji Course Study Mode Radios
        if (e.target.name === 'kb1-mode' || e.target.name === 'course-mode') {
            AppState.currentStudyMode = e.target.value;
            updateModeUI();
        }

        // Handle Sentence Study Mode Radios
        if (e.target.name === 'sentence-study-mode') {
            AppState.currentStudyMode = e.target.value;
            updateModeUI();
        }

        // Handle Subset Mode Toggle (Single vs Range)
        if (e.target.name === 'subset-mode') {
            UI.sentenceSubsetEndWrapper.classList.toggle('hidden', e.target.value === 'single');
            saveSettings();
            updateLiveEstimator();
            return;
        }

        // Handle Dev Subset Mode Toggle (Single vs Range)
        if (e.target.name === 'dev-subset-mode') {
            const isSingle = e.target.value === 'single';
            if (UI.devSubsetTo) UI.devSubsetTo.classList.toggle('hidden', isSingle);
            if (UI.devSubsetEnd) UI.devSubsetEnd.classList.toggle('hidden', isSingle);
            saveSettings();
            updateLiveEstimator();
            return;
        }

        // Handle Conjugation Form Radios Exclusivity
        if (e.target.name === 'given-form' || e.target.name === 'target-form') {
            const givenRadio = UI.settingsSection.querySelector('input[name="given-form"]:checked');
            const targetRadio = UI.settingsSection.querySelector('input[name="target-form"]:checked');

            if (givenRadio && targetRadio && givenRadio.value === targetRadio.value) {
                // If they matched, we pick a different one for the group that was NOT just clicked
                const otherName = e.target.name === 'given-form' ? 'target-form' : 'given-form';
                const options = ['base', 'masu', 'te', 'ta', 'nai'];
                const currentIndex = options.indexOf(e.target.value);
                const nextIndex = (currentIndex + 1) % options.length;
                const nextValue = options[nextIndex];
                
                const nextRadio = UI.settingsSection.querySelector(`input[name="${otherName}"][value="${nextValue}"]`);
                if (nextRadio) nextRadio.checked = true;
            }
        }

        // Handle Known Word Toggles
        if (e.target.type === 'checkbox' && e.target.classList.contains('known-word-toggle')) {
            if (e.target.checked) {
                AppState.knownWords.add(e.target.value);
            } else {
                AppState.knownWords.delete(e.target.value);
            }
            saveKnownWords();
            updateLiveEstimator();
            return;
        }

        // Handle Mastered Subset Toggles
        if (e.target.type === 'checkbox' && e.target.classList.contains('mastered-subset-toggle')) {
            if (e.target.checked) {
                AppState.masteredSubsets.add(e.target.value);
            } else {
                AppState.masteredSubsets.delete(e.target.value);
            }
            saveMasteredSubsets();
            updateLiveEstimator();
            return;
        }

        // Handle Dev Mastered Subset Toggles
        if (e.target.type === 'checkbox' && e.target.classList.contains('dev-mastered-subset-toggle')) {
            if (e.target.checked) {
                AppState.devMasteredSubsets.add(e.target.value);
            } else {
                AppState.devMasteredSubsets.delete(e.target.value);
            }
            saveDevMasteredSubsets();
            updateLiveEstimator();
            return;
        }

        // Check if this change requires re-calculating subsets
        const isParentFilter = e.target.dataset.jlptTarget || 
                               e.target.dataset.groupTarget || 
                               e.target.dataset.adjGroup || 
                               e.target.dataset.nounGroup || 
                               e.target.name === 'verb-study-mode';

        if (isParentFilter) {
            renderSubsetCheckboxes();
        }
        // JLPT Level row: a ticked N3–N1 level loads its words; the master lists follow the ticked levels
        if (e.target.dataset.jlptTarget) {
            ensureVocabLevels();
            renderMasterLists();
        }

        if (e.target.id === 'furigana-show') applyFuriganaShow();

        // Always save state and update estimator for any other checkbox change (like subsets)
        saveSettings();
        updateLiveEstimator();
        updateModeUI();
    }
});

UI.tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        const tabKey = btn.dataset.tab.replace('tab-', '');
        const category = (tabKey === 'dev' || isCourseCat(tabKey) || tabKey === 'jlpt' || isVocabSizeCat(tabKey)) ? tabKey : tabKey.slice(0, -1);
        switchTab(category);
    });
});

if (UI.devUnlockBtn) {
    UI.devUnlockBtn.addEventListener('click', () => {
        decryptDevData(UI.devPasswordInput?.value || '');
    });
}

if (UI.devPasswordInput) {
    UI.devPasswordInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            decryptDevData(UI.devPasswordInput.value);
        }
    });
}

UI.bulkActionBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
        const targetGroup = e.target.dataset.targetGroup;
        const action = e.target.dataset.action;
        const isChecked = action === 'all';
        
        let targetCheckboxes;
        
        if (targetGroup === 'verb-groups') {
            targetCheckboxes = UI.groupCheckboxes;
        } else if (targetGroup === 'verb-forms') {
            targetCheckboxes = UI.formCheckboxes;
        } else if (targetGroup === 'noun-groups') {
            targetCheckboxes = document.querySelectorAll('[data-noun-group]');
        } else if (targetGroup === 'subsets') {
            // Re-query as these are dynamic
            targetCheckboxes = document.querySelectorAll('[data-subset-index]');
        } else if (targetGroup === 'kb1-steps') {
            targetCheckboxes = document.querySelectorAll('[data-kb1-step]');
        } else if (targetGroup === 'flash-subsets') {
            targetCheckboxes = document.querySelectorAll('[data-sentence-subset-index]');
        }
        
        if (targetCheckboxes) {
            targetCheckboxes.forEach(cb => {
                if (!cb.disabled) cb.checked = isChecked;
            });
        }
        
        if (targetGroup === 'verb-groups' || targetGroup === 'noun-groups') {
            renderSubsetCheckboxes();
        }
        
        saveSettings();
        updateLiveEstimator();
    });
});


// --- STUDY TIME (round 39, usage.js) ---
// The running study session as '<tab>:<mode>' (tab and mode ids only, never content), or null when nothing counts:
// the settings screens, a finished session, the Dev tab. Kanji Match is a separate page and never counts.
function usageMode() {
    const cat = AppState.currentCategory;
    if (cat === 'dev') return null;
    const endlessSec = document.getElementById('endless-section');
    if (endlessSec && !endlessSec.classList.contains('hidden')) {
        return window.Endless && window.Endless.active && window.Endless.active() ? cat + ':endless' : null;
    }
    if (isVocabSizeCat(cat)) {
        return !UI.tabVocabSize.classList.contains('hidden') && !UI.settingsSection.classList.contains('hidden') &&
            window.VocabTest && window.VocabTest.running && window.VocabTest.running() ? 'vocabsize:test' : null;
    }
    if (!UI.studySection.classList.contains('hidden') && !AppState.sessionOver) return cat + ':' + AppState.currentStudyMode;
    return null;
}
window.NLUsageMode = usageMode;
// Row labels for the study-time table: the tab bar's names and the mode radios' texts
function usageLabels() {
    const tabs = [];
    document.querySelectorAll('.tab-btn[data-tab]').forEach(b => {
        const t = b.dataset.tab.replace(/^tab-/, '');
        const id = ['verbs', 'adjectives', 'nouns', 'sentences'].includes(t) ? t.slice(0, -1) : t;
        if (id !== 'dev') tabs.push([id, b.textContent.replace(/\s+/g, ' ').trim()]);
    });
    const modes = {};
    const groups = { verb: 'verb-study-mode', adjective: null, noun: 'noun-study-mode', sentence: 'sentence-study-mode',
                     jlpt: null, course: 'course-mode', vocabsize: null, kb1: 'kb1-mode' };
    for (const [tab, name] of Object.entries(groups)) {
        if (tab === 'adjective') modes['adjective:translation'] = 'Forms';
        if (tab === 'jlpt' || tab === 'kb1') modes[tab + ':endless'] = 'Endless';
        if (tab === 'vocabsize') modes['vocabsize:test'] = 'Test';
        if (!name) continue;
        document.querySelectorAll(`input[name="${name}"]`).forEach(r => {
            if (r.value === 'kb1-endless') return;                  // counted as '<tab>:endless'
            const l = r.closest('label');
            const text = l ? l.textContent.replace(/\s+/g, ' ').trim() : '';
            if (text) modes[`${tab}:${r.value}`] = text;
        });
    }
    return { tabs, modes };
}

// --- INITIALIZATION ---

async function initApp() {
    // The Dev tab is an internal sandbox: shown only with ?dev=1 in the address
    try {
        if (new URLSearchParams(location.search).get('dev') === '1') {
            document.querySelector('.tab-btn[data-tab="tab-dev"]')?.classList.remove('hidden');
        }
    } catch (_) { /* no URL API: keep it hidden */ }
    try {
        const [respVocab, respSentences] = await Promise.all([
            fetch(`data.json?v=${VOCAB_V}`),
            fetch('sentence_data.json')
        ]);

        if (!respVocab.ok || !respSentences.ok) {
            throw new Error("Failed to fetch database files.");
        }

        AppState.omniDatabase = await respVocab.json();
        AppState.baseDatabase = AppState.omniDatabase;
        AppState.sentenceDatabase = await respSentences.json();

        // Group sentences by ID prefix (e.g., "1_1", "1_2" -> group "1")
        const groupsMap = {};
        AppState.sentenceDatabase.forEach(s => {
            const gid = s.id.split('_')[0];
            if (!groupsMap[gid]) groupsMap[gid] = [];
            groupsMap[gid].push(s);
        });
        // Apply seeded shuffle to the 330 groups
        AppState.sentenceGroups = seededShuffle(Object.values(groupsMap), 12345);

        // 1. Restore static setting states
        loadSettings();
        applyFuriganaShow();
        // 2. Generate subsets based on static settings & restore subset states
        renderSubsetCheckboxes();
        // 2.5 Render Sentence History
        renderSentenceHistory();
        renderDevSentenceHistory();
        // 3. Update estimator based on full loaded state
        updateLiveEstimator();
        // 3b. N3–N1 levels restored as ticked: load their words (the subsets, lists and estimate follow)
        ensureVocabLevels();
        // 4. Initialize WanaKana text conversion
        wanakana.bind(UI.answerInput, { IMEMode: true });
        // 5. Render the master exclusion lists
        renderMasterLists();
        // 6. Render the sentence subset exclusion list
        renderSentenceMasterList();
        // 7. 漢字基礎１ tab (unlock + settings)
        if (window.KB1) window.KB1.init({
            decryptEncFile, flashElementColor, updateLiveEstimator, renderMasterList, saveSettings,
            knownIds: () => Array.from(AppState.knownWords)
        });
        // 7b. Kanji Course tab (public; its data loads when the tab is shown)
        if (window.Course) window.Course.init({
            flashElementColor, updateLiveEstimator, renderMasterList, saveSettings,
            knownIds: () => Array.from(AppState.knownWords),
            savedSetting: key => { try { return JSON.parse(localStorage.getItem('japaneseStudyApp_Settings') || '{}')[key]; } catch (_) { return undefined; } }
        });
        // 8. Endless mode (class tab and JLPT tab): its own progress store, opened in the background
        if (window.Endless) window.Endless.init({ settingsSection: UI.settingsSection, updateLiveEstimator, flashElementColor,
                                                  furiganaShow, jlptKanjiCards });
        // 9. Study time and the Account panel (usage.js, round 39): uses Endless's sign-in
        if (window.NLUsage) window.NLUsage.init({ mode: usageMode, labels: usageLabels(), endless: window.Endless,
                                                  cloud: window.NLCloud, sync: window.SrsSync });
    } catch (error) {
        console.error('Failed to initialize application:', error);
    }
}

initApp();

// Offline support (PWA): the service worker caches the site so it also works without a connection.
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}

})();