// Kanji Basic 1 + 2 (漢字基礎１・２, Steps 1–12) — selection and the class-only question types.
//
// The class data uses the app's own formats: `vocabulary` entries are data.json words
// (id, type, subType, meaning, base{kana, romaji, kanji}) and `sentences` are sentence_data.json
// sentences. Class-only information sits in an optional `kb1` field on each entry
// (steps, in_class/extra/special flags, on/kun, reading split, multiple-choice distractors).
//
// Modes that already exist in the app (translation, verb group, sentence reading, flash,
// listening) are built by app.js's shared builders from selectWords()/selectSentences().
// This file only builds what the app didn't have: reading from kanji (typed), multiple choice,
// and the kanji reading (音/訓) questions — plus one grade() used for every class question.
//
// The same engine also runs the public Kanji Course (a public bundle in the same shape). Course options,
// all defaulting to the class behaviour: an entry without kb1.in_class counts as in the course (inCourse),
// opts.floorStep (class 6: Basic 1 is always known), and a wording object for the few user-facing
// class strings (DEFAULT_WORDING).
// Pure functions (no DOM), so they also run in Node tests.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.KB1Core = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const NEW_MODES = ['kb1-reading-typed', 'kb1-reading-mc', 'kb1-meaning-mc', 'kb1-kanji',
                       'kb1-which-typed', 'kb1-which-mc', 'kb1-special-typed', 'kb1-special-mc', 'kb1-exam'];
    const SENTENCE_MODES = ['reading'];

    function shuffle(array, rng = Math.random) {
        const a = [...array];
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    const hasKatakana = s => /[ァ-ヶ]/.test(s);

    // ---- selection ------------------------------------------------------------------
    // opts: { steps: [1..6], includeExtra: bool, exclude: Set of learned word ids (optional) }

    // In the course: class bundles carry kb1.in_class; public bundles leave it out (= in the course).
    const inCourse = w => w.kb1.in_class !== false;
    const DEFAULT_WORDING = {
        notOnList: 'not on handouts',                     // reading example from outside the course lists
        noWord: 'no class word uses this reading',
        notIn: 'Not a class kanji',                       // hover card of a kanji outside the course
    };
    const wordingOf = w => Object.assign({}, DEFAULT_WORDING, w || {});

    function selectWords(data, opts) {
        const steps = new Set(opts.steps);
        const exclude = opts.exclude || new Set();
        return data.vocabulary.filter(w =>
            w.type !== 'kanji' &&
            (inCourse(w) || (opts.includeExtra && w.kb1.extra)) &&
            w.kb1.steps.some(s => steps.has(s)) &&
            !exclude.has(w.id));
    }

    function selectKanji(data, opts) {
        const steps = new Set(opts.steps);
        return data.vocabulary.filter(k => k.type === 'kanji' && k.kb1.steps.some(s => steps.has(s)));
    }

    // A sentence is in range when it practises a word from a selected Step and uses
    // no course kanji beyond the highest selected Step.
    function selectSentences(data, opts) {
        const steps = new Set(opts.steps);
        const maxStep = Math.max(0, ...opts.steps);
        return data.sentences.filter(s =>
            s.kb1.steps.some(st => steps.has(st)) && s.kb1.kanji_max_step <= maxStep);
    }

    // Class kanji for furigana and which-reading (the hover cards use every kanji entry): every Basic 1 kanji
    // (Steps 1–6) plus the Basic 2 kanji up to the highest selected Step. A Basic 2 kanji above it
    // counts as an outside kanji (it gets furigana and is never asked).
    const BASIC1_LAST_STEP = 6;
    // floorStep: the course kanji always counted as known (class: Basic 1 = 6; public course: 0).
    function classKanji(kanjiAll, steps, floorStep = BASIC1_LAST_STEP) {
        const limit = Math.max(floorStep, ...(steps || []));
        return new Map((kanjiAll || []).filter(k => k.kb1.steps[0] <= limit).map(k => [k.base.kanji, k]));
    }

    // The Step an entry is counted under (mock exam): the first of its Steps that is selected.
    function firstSelectedStep(x, steps) {
        return x.kb1.steps.find(st => steps.has(st));
    }

    // Steps whose data is generated from dictionaries, not from handouts (Basic 2, Steps 7–12).
    function generatedSteps(kanjiAll) {
        return new Set((kanjiAll || []).filter(k => k.kb1.generated).map(k => k.kb1.steps[0]));
    }

    // ---- class-only questions (they read the same data.json-format entries) ----------
    // Furigana over kanji that aren't class kanji (classKanji(): Basic 1 + Basic 2 up to the highest selected Step), so words with
    // outside kanji can still be read. Class kanji never get it, and neither do ※ parts (it would give the
    // whole-word reading away). 々 follows the kanji it repeats. classKanji null = no furigana
    // (the "Furigana over kanji that aren't class kanji" setting off: opts.furigana === false).
    const isKanjiChar = c => /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff々]/.test(c);
    function furiganaFor(c, reading, type, prev, classKanji) {
        if (!classKanji || (type !== 'on' && type !== 'kun') || !isKanjiChar(c)) return '';
        return classKanji.has(c === '々' ? prev : c) ? '' : reading;
    }
    function rubyChar(c, rt) {
        return rt ? `<ruby>${escapeHtml(c)}<rt>${escapeHtml(rt)}</rt></ruby>` : escapeHtml(c);
    }
    function wordRubyHtml(w, classKanji) {
        const parts = classKanji && w.kb1 && w.kb1.split && w.kb1.split.length ? w.kb1.split : null;
        if (!parts) return escapeHtml(w.base.kanji);
        let out = '', prev = '';
        for (const [text, reading, type] of parts) {
            const chars = Array.from(text);
            out += chars.length === 1 ? rubyChar(text, furiganaFor(text, reading, type, prev, classKanji)) : escapeHtml(text);
            for (const c of chars) if (isKanjiChar(c) && c !== '々') prev = c;
        }
        return out;
    }

    function wordPrompt(w, instruction, classKanji) {
        return `<div class="kb1-word" lang="ja">${wordRubyHtml(w, classKanji)}</div>` +
               `<div class="kb1-instruction">${instruction}</div>`;
    }

    function base(w, qtype) {
        return {
            kb1: true, qtype, wordId: w.id, formKey: 'base', step: 0,
            readText: w.base.kana,        // for speech
            kanjiText: '',                // the prompt shows the kanji: don't accept kanji as an answer
            revealText: w.base.kanji,     // shown with the answer after a miss
            revealMeaning: w.meaning,
            correctAnswerKana: w.base.kana,
            correctAnswerRomaji: '___NO_ROMAJI___',
            altReadings: (w.kb1 && w.kb1.alt_readings) || [],   // same spelling, other reading: accepted, never a choice
        };
    }

    const noAlt = (list, w) => (list || []).filter(x => !((w.kb1 && w.kb1.alt_readings) || []).includes(x));

    function readingTyped(w, classKanji) {
        return Object.assign(base(w, 'reading-typed'), {
            promptText: wordPrompt(w, hasKatakana(w.base.kana)
                ? 'Type the reading — hiragana, with katakana parts in katakana (Caps Lock)'
                : 'Type the reading in hiragana', classKanji),
            acceptAnswers: [...((w.kb1 && w.kb1.alt_readings) || [])],   // katakana must be typed as katakana: no folding
        });
    }

    function pickChoices(correct, pool, rng, n = 4) {
        const wrong = shuffle(pool.filter(x => x !== correct), rng).slice(0, n - 1);
        return shuffle([correct, ...wrong], rng);
    }

    function readingChoice(w, rng, classKanji) {
        return Object.assign(base(w, 'reading-mc'), {
            promptText: wordPrompt(w, 'Choose the reading', classKanji),
            choices: pickChoices(w.base.kana, noAlt(w.kb1.d_reading, w), rng),
            choicesLang: 'ja',
            correctAnswer: w.base.kana,
        });
    }

    function meaningChoice(w, rng) {
        return Object.assign(base(w, 'meaning-mc'), {
            promptText: wordPrompt(w, 'Choose the meaning'),
            choices: pickChoices(w.meaning, w.kb1.d_meaning, rng),
            choicesLang: 'en',
            correctAnswer: w.meaning,
        });
    }

    // ---- kanji readings (訓読み / 音読み): only the readings taught in class ---------------
    const KANA_SEP = /[\s・、,，\/／]+/;
    const NONE_LABEL = 'none (なし)';
    const NONE_INPUTS = new Set(['なし', 'none', 'ない', 'ナシ']);
    const toHira = s => String(s).replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
    const stripParens = s => s.replace(/[()（）]/g, '');

    // Kun'yomi that start the same (はな(す)・はな(し), お(きる)・お(こす)) are ONE answer, labelled
    // はな(す・し) / お(きる・こす): the kanji's reading is the part before the parenthesis, so the
    // start alone or any full form is right. ("Require okurigana" asks for every full form instead.)
    // [{label, forms, members, idx}] — idx = positions in kb1.kun_readings
    function kunGroups(k) {
        const groups = [];
        k.kb1.kun_readings.forEach((r, i) => {
            const g = groups.find(g => g.stem === r.stem);
            if (g) { g.items.push(r); g.idx.push(i); } else groups.push({ stem: r.stem, items: [r], idx: [i] });
        });
        return groups.map(g => {
            const oks = [...new Set(g.items.map(r => r.okurigana).filter(Boolean))];
            return {
                label: g.items.length === 1 ? g.items[0].text : (oks.length ? `${g.stem}(${oks.join('・')})` : g.stem),
                forms: [...new Set([g.stem, ...g.items.map(r => r.kana), ...g.items.flatMap(r => r.variants)])],
                members: g.items.map(r => r.text), idx: g.idx,
            };
        });
    }

    // Taught readings of one type: [{label, forms, members}] — label as written on the handout
    // (merged as above), forms = every accepted spelling (sound-change variants; kun with or
    // without okurigana), members = the handout readings behind the label (for multiple choice).
    function taught(k, kind) {
        if (kind === 'on') return k.kb1.on_readings.map(([main, variants]) => ({ label: main, forms: [main, ...variants], members: [main] }));
        return kunGroups(k);
    }

    // Kun'yomi first everywhere, each with a reminder of what it is
    const KIND_NAME = { on: "on'yomi", kun: "kun'yomi" };
    const KIND_JA = { on: '音読み', kun: '訓読み' };
    const KIND_HINT = { on: 'Chinese reading', kun: 'Japanese reading' };
    const KIND_FULL = { on: "on'yomi 音 (Chinese reading)", kun: "kun'yomi 訓 (Japanese reading)" };

    function kanjiPrompt(k, line) {
        return `<div class="kb1-word" lang="ja">${escapeHtml(k.base.kanji)}</div><div class="kb1-instruction">${line}</div>`;
    }

    function kanjiBase(k, qtype) {
        return {
            kb1: true, qtype, wordId: `${k.id}:${qtype}`, kanjiId: k.id, formKey: 'base', step: 0,
            kanjiText: '', readText: '', revealText: k.base.kanji, revealMeaning: k.meaning,
            correctAnswerRomaji: '___NO_ROMAJI___',
        };
    }

    // requireOkurigana (class setting): every kun'yomi is typed as its full word, one answer per handout
    // reading -- so お(きる)・お(こす) needs おきる おこす. Off: one answer per start, ending optional.
    function kanjiTyped(k, kind, requireOkurigana = false) {
        const strict = kind === 'kun' && requireOkurigana;
        const expected = strict
            ? k.kb1.kun_readings.map(r => ({ label: r.text, forms: [r.kana, ...r.variants], members: [r.text] }))
            : taught(k, kind);
        const n = expected.length;
        const how = n > 1 ? ` — ${n} ${KIND_NAME[kind]}, separated by a space or ・` : '';
        const okuri = strict ? ' — include okurigana' : ' — okurigana optional';
        return Object.assign(kanjiBase(k, `kanji-${kind}-typed`), {
            kind, expected,
            allowNone: kind === 'kun',      // always offered for kun, so it gives nothing away
            promptText: kanjiPrompt(k, `Write the ${KIND_NAME[kind]} (${KIND_JA[kind]} · ${KIND_HINT[kind]})${how}` +
                (kind === 'kun' ? okuri + ' — Enter blank if none' : '') + (kind === 'on' ? ' in hiragana' : '')),
            correctAnswerKana: n ? expected.map(e => e.label).join('・') : 'なし',
            readText: n ? expected[0].forms[0] : '',
        });
    }

    // Small sound changes for wrong options: voicing, long vowel, small っ
    const DAKU = { か: 'が', き: 'ぎ', く: 'ぐ', け: 'げ', こ: 'ご', さ: 'ざ', し: 'じ', す: 'ず', せ: 'ぜ', そ: 'ぞ', た: 'だ', ち: 'ぢ', つ: 'づ', て: 'で', と: 'ど', は: 'ば', ひ: 'び', ふ: 'ぶ', へ: 'べ', ほ: 'ぼ' };
    const UNDAKU = Object.fromEntries(Object.entries(DAKU).map(([a, b]) => [b, a]));
    function nearMisses(r) {
        const out = new Set();
        const head = r[0], rest = r.slice(1), core = stripParens(r);
        if (DAKU[head]) out.add(DAKU[head] + rest);
        if (UNDAKU[head]) out.add(UNDAKU[head] + rest);
        if (/[うい]$/.test(core) && core.length > 1 && !/[()（）]/.test(r)) out.add(r.slice(0, -1));
        else if (/[こそとのほもよょろごぞどぼ]$/.test(r)) out.add(r + 'う');
        if (/[くつち]$/.test(r)) out.add(r.slice(0, -1) + 'っ');
        out.delete(r);
        return [...out];
    }

    function kanjiChoice(k, kind, all, rng) {
        const mine = taught(k, kind);
        const other = taught(k, kind === 'on' ? 'kun' : 'on');
        const mineForms = new Set(mine.flatMap(e => e.forms.map(stripParens)));
        let correct, line;
        if (mine.length) {
            const pickFrom = mine.flatMap(e => e.members);     // one handout form: はな(す) or はな(し)
            correct = pickFrom[Math.floor(rng() * pickFrom.length)];
            line = pickFrom.length > 1 ? `Choose one of its ${KIND_NAME[kind]}` : `Choose its ${KIND_NAME[kind]}`;
        } else {
            correct = NONE_LABEL;
            line = `Choose its ${KIND_NAME[kind]}`;
        }
        const sameStep = all.filter(o => o.id !== k.id && o.kb1.steps[0] === k.kb1.steps[0]);
        const pool = [
            ...other.flatMap(e => e.members),                                  // the other reading type: the classic trap
            ...(mine.length ? nearMisses(correct) : []),
            ...shuffle(sameStep, rng).flatMap(o => taught(o, kind).flatMap(e => e.members)),
            ...(kind === 'kun' && mine.length ? [NONE_LABEL] : []),
        ];
        const seen = new Set([correct]);
        const wrong = [];
        for (const cand of pool) {
            if (wrong.length >= 3) break;
            if (seen.has(cand) || (cand !== NONE_LABEL && mineForms.has(stripParens(cand)))) continue;
            seen.add(cand); wrong.push(cand);
        }
        // keep the other-type trap, shuffle the rest in
        return Object.assign(kanjiBase(k, `kanji-${kind}-mc`), {
            kind,
            promptText: kanjiPrompt(k, `${line} (${KIND_JA[kind]} · ${KIND_HINT[kind]})`),
            choices: shuffle([correct, ...wrong], rng),
            choicesLang: 'ja',
            correctAnswer: correct,
            correctAnswerKana: correct,
        });
    }

    const ON_KUN_CHOICES = ["kun'yomi 訓 (Japanese)", "on'yomi 音 (Chinese)"];   // kun first: key 1 = kun
    // A kanji with no taught reading gets no on/kun question (null; round 12).
    const onKunOptions = k => [...taught(k, 'on').flatMap(e => e.members.map(m => ['on', m])), ...taught(k, 'kun').flatMap(e => e.members.map(m => ['kun', m]))];
    function kanjiOnOrKun(k, rng) {
        const options = onKunOptions(k);
        if (!options.length) return null;
        const [kind, label] = options[Math.floor(rng() * options.length)];
        return Object.assign(kanjiBase(k, 'kanji-onkun'), {
            kind, asked: label,
            promptText: kanjiPrompt(k, `Is <span class="kb1-inline" lang="ja">${escapeHtml(label)}</span> a kun'yomi (Japanese) or an on'yomi (Chinese) reading of this kanji?`),
            choices: [...ON_KUN_CHOICES],
            choicesFixedOrder: true,
            correctAnswer: kind === 'kun' ? ON_KUN_CHOICES[0] : ON_KUN_CHOICES[1],
            correctAnswerKana: label,
        });
    }

    const KANJI_TYPES = ['kun-typed', 'on-typed', 'kun-mc', 'on-mc', 'onkun'];

    function kanjiQuestions(kanjiList, types, rng = Math.random, requireOkurigana = false) {
        const out = [];
        for (const k of kanjiList) {
            for (const t of types) {
                if (t === 'on-typed') out.push(kanjiTyped(k, 'on'));
                if (t === 'kun-typed') out.push(kanjiTyped(k, 'kun', requireOkurigana));
                if (t === 'on-mc') out.push(kanjiChoice(k, 'on', kanjiList, rng));
                if (t === 'kun-mc') out.push(kanjiChoice(k, 'kun', kanjiList, rng));
                if (t === 'onkun') { const q = kanjiOnOrKun(k, rng); if (q) out.push(q); }
            }
        }
        return out;
    }

    // Everything taught for a kanji, shown after each answer.
    function kanjiInfoHtml(k) {
        const kun = taught(k, 'kun').map(e => e.label).join('・') || 'なし';
        const on = taught(k, 'on').map(e => e.label).join('・');
        const sp = (k.kb1.special_readings || []).map(x => `${x.reading}（${x.words.join('、')}）`).join('・');
        const ex = (k.kb1.examples || []).map(([w, r, , , inClass]) =>
            `${escapeHtml(w)}<span class="kb1-ex-r">（${escapeHtml(r)}）</span>` +
            (inClass === false ? '<span class="kb1-extra-tag">extra</span>' : '')).join('、');
        return `<div class="kb1-info" lang="ja"><b>${escapeHtml(k.base.kanji)}</b>　訓 <span class="kb1-kind">kun (Japanese)</span>: ${escapeHtml(kun)}` +
            `　／　音 <span class="kb1-kind">on (Chinese)</span>: ${escapeHtml(on)}` +
            (sp ? `　／　特別: ${escapeHtml(sp)}` : '') + `<br><span class="kb1-ex">${ex}</span>` +
            `<span class="kb1-meaning"> · ${escapeHtml(k.meaning)}</span></div>`;
    }

    // Example words for one kun answer: the words of all its handout readings, once each
    // (one per reading first), up to 3 -- e.g. お(きる・こす): 起きる · 起こす.
    function kunRowWords(k, groups, e, rxKun) {
        const lists = e.idx.map(i => rxKun[i] || []);
        const out = [], seen = new Set();
        for (let j = 0; out.length < 3 && lists.some(l => j < l.length); j++)
            for (const l of lists) if (j < l.length && out.length < 3 && !seen.has(l[j][0] + '|' + l[j][1])) { seen.add(l[j][0] + '|' + l[j][1]); out.push(l[j]); }
        return out;
    }

    // Kanji readings mode: every taught reading on its own line with class words that use it
    // (kanji highlighted, reading, meaning). Falls back to the short summary for older bundles.
    function kanjiReadingsHtml(k, wording) {
        const wd = wordingOf(wording);
        const rx = k.kb1.reading_examples;
        if (!rx) return kanjiInfoHtml(k);
        const ch = k.base.kanji;
        const hl = t => escapeHtml(t).split(escapeHtml(ch)).join(`<span class="kb1-hl">${escapeHtml(ch)}</span>`);
        const word = ([text, reading, , meaning, fromHandout, change]) =>
            `<span class="kb1-rw">${hl(text)}<span class="kb1-ex-r">（${escapeHtml(reading)}${meaning ? `, <span lang="en">${escapeHtml(meaning)}</span>` : ''}）</span>` +
            (change ? `<span class="kb1-rnote">${escapeHtml(change)}</span>` : '') +
            (fromHandout === false ? `<span class="kb1-own-tag" lang="en">${escapeHtml(wd.notOnList)}</span>` : '') +
            (fromHandout === 'dict' ? '<span class="kb1-own-tag" lang="en">dictionary</span>' : '') + '</span>';
        const row = (label, words) => `<div class="kb1-rrow"><span class="kb1-rlabel">${escapeHtml(label)}</span>` +
            `<span class="kb1-rwords">${words.length ? words.map(word).join('<span class="kb1-rsep"> · </span>')
                : `<span class="kb1-rnone" lang="en">${escapeHtml(wd.noWord)}</span>`}</span></div>`;
        const group = (kind, head) => {
            const t = taught(k, kind);
            const rows = t.length ? t.map((e, i) => row(e.label, kind === 'kun' ? kunRowWords(k, t, e, rx.kun || []) : (rx.on || [])[i] || [])).join('')
                : `<div class="kb1-rrow"><span class="kb1-rlabel">なし</span><span class="kb1-rwords"><span class="kb1-rnone" lang="en">none taught</span></span></div>`;
            return `<div class="kb1-rkind" lang="en">${head}</div>${rows}`;
        };
        const sp = (rx.special || []).length
            ? `<div class="kb1-rkind" lang="en">※ special readings (whole word)</div><div class="kb1-rrow"><span class="kb1-rlabel">※</span>` +
              `<span class="kb1-rwords">${rx.special.map(word).join('<span class="kb1-rsep"> · </span>')}</span></div>` : '';
        return `<div class="kb1-info kb1-rinfo" lang="ja"><div class="kb1-rhead"><b>${escapeHtml(ch)}</b>` +
            `<span class="kb1-meaning" lang="en">${escapeHtml(k.meaning)}</span></div>` +
            group('kun', "訓 kun'yomi (Japanese reading)") + group('on', "音 on'yomi (Chinese reading)") + sp + '</div>';
    }

    // Match typed readings to the expected ones (any order). Returns per-expected hits and stray tokens.
    function matchReadings(tokens, expected) {
        const norm = t => stripParens(toHira(t));
        const used = new Array(expected.length).fill(false);
        const stray = [];
        for (const t of tokens) {
            const hit = e => e.forms.some(f => stripParens(f) === norm(t));
            const i = expected.findIndex((e, j) => !used[j] && hit(e));
            if (i >= 0) used[i] = true;
            else if (!expected.some(hit)) stray.push(t);      // はなす はなし: both fill the one はな(す・し) slot
        }
        return { used, stray };
    }

    // ---- which reading is used: one kanji highlighted in a class word ---------------------
    // Uses the word's per-kanji reading split; parts marked 'special' (熟字訓) are never asked.
    function whichItems(words, kanjiByChar) {
        const items = [];
        for (const w of words) {
            const parts = w.kb1.split || [];
            if (w.base.kanji.length === 1) continue;     // "上 in 上" asks nothing new
            parts.forEach((part, i) => {
                const [text, reading, type] = part;
                if ((type === 'on' || type === 'kun') && text.length === 1 && kanjiByChar.has(text)) {
                    items.push({ word: w, index: i });
                }
            });
        }
        return items;
    }

    function highlightPart(w, index) {
        return w.kb1.split.map(([t], i) => i === index ? `<span class="kb1-hl">${escapeHtml(t)}</span>` : escapeHtml(t)).join('');
    }

    function whichQuestion(item, kanjiByChar, mc, rng) {
        const w = item.word, [ch, reading, type] = w.kb1.split[item.index];
        const k = kanjiByChar.get(ch);
        // what follows the kanji in kana (okurigana): いきる is accepted for 生 in 生きる
        let tail = '';
        for (let j = item.index + 1; j < w.kb1.split.length && w.kb1.split[j][2] === 'kana'; j++) tail += w.kb1.split[j][1];
        // the same spelling read another way (開く あく / ひらく): that part's other reading is accepted too
        const altPart = ((w.kb1.alt_parts || [])[item.index] || []).filter(a => a !== reading);
        const q = {
            kb1: true, qtype: mc ? 'which-mc' : 'which-typed', wordId: `${w.id}:${item.index}`, sourceWordId: w.id,
            kanjiId: k.id, formKey: 'base', step: 0, kanjiText: '', readText: w.base.kana,
            revealText: w.base.kanji, revealMeaning: w.meaning, correctAnswerRomaji: '___NO_ROMAJI___',
            correctAnswerKana: reading, partType: type, askedKanji: ch, steps: w.kb1.steps,
            acceptAnswers: [...(tail ? [reading + tail] : []), ...altPart.flatMap(a => tail ? [a, a + tail] : [a])],
            altReadings: w.kb1.alt_readings || [],
            promptText: `<div class="kb1-word" lang="ja">${highlightPart(w, item.index)}</div>` +
                `<div class="kb1-instruction">How is <span class="kb1-inline" lang="ja">${escapeHtml(ch)}</span> read in this word?` +
                (mc ? '' : ' Type it in hiragana') + '</div>',
        };
        if (mc) {
            // one spelling per reading, as it appears inside words (kun: the stem, not the dictionary form)
            const all = [...k.kb1.on_readings.flatMap(([m, v]) => [m, ...v]),
                         ...k.kb1.kun_readings.flatMap(r => [r.stem, ...r.variants])];
            // then near-miss sounds, then readings of other kanji from the same Step
            const sameStep = shuffle([...kanjiByChar.values()].filter(o => o !== k && o.kb1.steps[0] === k.kb1.steps[0]), rng)
                .flatMap(o => taught(o, type).map(e => stripParens(e.forms[0])));
            const pool = [...shuffle(all, rng), ...nearMisses(reading), ...sameStep];
            const wrong = [];
            for (const c of pool) {
                if (wrong.length >= 3) break;
                if (c && c !== reading && !wrong.includes(c) && c !== reading + tail && !altPart.includes(c)) wrong.push(c);
            }
            q.choices = shuffle([reading, ...wrong], rng);
            q.choicesLang = 'ja';
            q.correctAnswer = reading;
        }
        return q;
    }

    // ---- after an answer: each kanji of the word shows its readings on hover -------------
    // app.js swaps the word for this after every graded answer (word → reading, ※ special).
    // Each kanji: its meaning, taught kun'yomi then on'yomi (same labels as Kanji readings), and how
    // it is read in this word (from kb1.split). Class kanji = every kanji entry (all Steps, from app.js).
    // Kanji outside the class get their dictionary meaning and readings from opts.extra (bundle
    // kanjiExtra, KANJIDIC2), marked "not taught"; without opts.extra (Endless) only the in-word line.
    // 々 shows the kanji it repeats; ※ parts say the reading belongs to the whole word.
    function kanjiTipHtml(c, k, here, repeats, x, wording) {
        const row = (kind, head, hint) => {
            const labels = taught(k, kind).map(e => e.label).join('・') || 'なし';
            return `<span class="kt-row"><span class="kt-l">${head} <span class="kt-hint">(${hint})</span></span> ` +
                `<span class="kt-v" lang="ja">${escapeHtml(labels)}</span></span>`;
        };
        const head = `<span class="kt-head"><span class="kt-k" lang="ja">${escapeHtml(c)}</span>` +
            (repeats ? `<span class="kt-m">repeats <span lang="ja">${escapeHtml(repeats)}</span>${k ? ' · ' + escapeHtml(k.meaning) : x ? ' · ' + escapeHtml(x.meaning) : ''}</span>`
                : k ? `<span class="kt-m">${escapeHtml(k.meaning)}</span>` : x ? `<span class="kt-m">${escapeHtml(x.meaning)}</span>` : '') + '</span>';
        const sp = k && (k.kb1.special_readings || []).length
            ? `<span class="kt-row"><span class="kt-l">※ special</span> <span class="kt-v" lang="ja">${escapeHtml(k.kb1.special_readings.map(x => `${x.reading}（${x.words.join('、')}）`).join('・'))}</span></span>` : '';
        const dict = x ? [['音', x.on], ['訓', x.kun]].filter(([, r]) => r && r.length)
            .map(([h, r]) => `${h} <span lang="ja">${escapeHtml(r.join('・'))}</span>`).join(' · ') : '';
        const body = k ? row('kun', "訓 kun'yomi", 'Japanese reading') + row('on', "音 on'yomi", 'Chinese reading') + sp
            : x ? `<span class="kt-row kt-none">${escapeHtml(wordingOf(wording).notIn)}</span>` + (dict ? `<span class="kt-row kt-none">dictionary, not taught: ${dict}</span>` : '')
            : `<span class="kt-row kt-none">${wording ? escapeHtml(wordingOf(wording).notIn) : 'Not a class kanji — no class readings'}</span>`;   // the Endless call has no wording
        return `<span class="kb1-ktip" lang="en">${head}${body}<span class="kt-here">${here}</span></span>`;
    }

    // opts.furiKanji: the furigana class list (selected Steps; default kanjiByChar); opts.extra: Map of kanjiExtra.
    function wordHoverHtml(w, kanjiByChar, furigana = true, opts = {}) {
        const furiKanji = opts.furiKanji || kanjiByChar, extra = opts.extra || null;
        const parts = (w.kb1 && w.kb1.split && w.kb1.split.length) ? w.kb1.split : [[w.base.kanji, w.base.kana, 'special']];
        const ja = t => `<span lang="ja">${escapeHtml(t)}</span>`;
        let out = '', prev = '';
        for (const [text, reading, type] of parts) {
            const chars = Array.from(text);
            if (type === 'kana' || !chars.some(isKanjiChar)) { out += escapeHtml(text); continue; }
            for (const c of chars) {
                if (!isKanjiChar(c)) { out += escapeHtml(c); continue; }
                const repeats = c === '々' ? prev : '';
                const k = kanjiByChar.get(repeats || c) || null;
                const x = !k && extra ? extra.get(repeats || c) || null : null;
                let here;
                if (type === 'special' && chars.length > 1)
                    here = `In this word: part of ※ ${ja(text)} = ${ja(reading)}, a special reading of the whole word`;
                else if (type === 'special')
                    here = `In this word: ${ja(c)} = ${ja(reading)}, ※ a special reading`;
                else
                    here = `In this word: ${ja(c)} = ${ja(reading)} (${KIND_NAME[type] || type})`;
                const rt = furigana && chars.length === 1 ? furiganaFor(c, reading, type, prev, furiKanji) : '';   // same furigana as the prompt
                out += `<span class="kb1-kh">${rubyChar(c, rt)}${kanjiTipHtml(c, k, here, repeats, x, opts.wording)}</span>`;
                if (c !== '々') prev = c;
            }
        }
        return out;
    }

    // ---- ※ special readings (熟字訓 and irregular words) ---------------------------------
    function specialWords(data, opts) {
        const steps = new Set(opts.steps);
        return data.vocabulary.filter(w => w.type !== 'kanji' && w.kb1.special &&
            w.kb1.steps.some(s => steps.has(s)) && !(opts.exclude && opts.exclude.has(w.id)));
    }

    function specialQuestion(w, mc, rng, classKanji) {
        const extraTag = inCourse(w) ? '' : ' <span class="kb1-extra-tag">extra</span>';
        if (!mc) {
            const q = readingTyped(w, classKanji);
            q.qtype = 'special-typed';
            q.promptText = q.promptText.replace('</div><div class="kb1-instruction">', `${extraTag}</div><div class="kb1-instruction">※ special reading — `);
            return q;
        }
        const regular = noAlt(w.kb1.d_regular, w).filter(x => x !== w.base.kana);
        const others = noAlt(w.kb1.d_reading, w).filter(x => x !== w.base.kana && !regular.includes(x));
        const wrong = [...shuffle(regular, rng).slice(0, 2), ...shuffle(others, rng)].slice(0, 3);
        return Object.assign(base(w, 'special-mc'), {
            promptText: wordPrompt(w, '※ special reading — choose the reading', classKanji).replace('</div><div', `${extraTag}</div><div`),
            choices: shuffle([w.base.kana, ...wrong], rng), choicesLang: 'ja', correctAnswer: w.base.kana,
        });
    }

    // ---- mock exam ------------------------------------------------------------------
    const EXAM_TYPES = {
        'w-typed':  "Word → reading (type)",
        'w-mc':     "Word → reading (choose)",
        'w-meaning':"Word → meaning",
        'k-typed':  "Kun'yomi / on'yomi (type)",
        'k-mc':     "Kun'yomi / on'yomi (choose)",
        'k-onkun':  "Kun'yomi or on'yomi?",
        'which':    "Which reading is used",
        'special':  "※ Special readings",
    };

    // Questions spread over the chosen Steps in proportion to their handout words; the type of
    // each question is picked at random from the chosen types that have something left to ask.
    // Each word / kanji is filed under the first of its Steps that is selected (走者, Steps 5 + 8,
    // with only Step 8 selected counts for Step 8); an entry with no selected Step is not asked.
    function buildExam(src, opts, rng = Math.random) {
        const count = Math.max(1, opts.examCount || 50);
        const types = (opts.examTypes && opts.examTypes.length) ? opts.examTypes : Object.keys(EXAM_TYPES);
        const kanjiByChar = classKanji(src.kanjiAll, opts.steps, opts.floorStep);
        const furiKanji = opts.furigana === false ? null : kanjiByChar;
        const selected = new Set(opts.steps);
        const generated = generatedSteps(src.kanjiAll);
        const stepOf = x => firstSelectedStep(x, selected);
        const share = {};
        for (const w of src.words) if (inCourse(w)) share[stepOf(w)] = (share[stepOf(w)] || 0) + 1;
        const steps = opts.steps.filter(st => share[st]);
        const total = steps.reduce((a, st) => a + share[st], 0);
        // largest-remainder allocation of `count` over the Steps
        const exact = steps.map(st => count * share[st] / total);
        const alloc = exact.map(Math.floor);
        let left = count - alloc.reduce((a, b) => a + b, 0);
        exact.map((x, i) => [x - alloc[i], i]).sort((a, b) => b[0] - a[0]).slice(0, left).forEach(([, i]) => alloc[i]++);

        const out = [];
        steps.forEach((st, si) => {
            const pools = {
                'w-typed': shuffle(src.words.filter(w => stepOf(w) === st), rng),
                'w-mc': shuffle(src.words.filter(w => stepOf(w) === st), rng),
                'w-meaning': shuffle(src.words.filter(w => stepOf(w) === st), rng),
                'k-typed': shuffle((src.kanji || []).filter(k => stepOf(k) === st).flatMap(k => [[k, 'kun'], [k, 'on']]), rng),
                'k-mc': shuffle((src.kanji || []).filter(k => stepOf(k) === st).flatMap(k => [[k, 'kun'], [k, 'on']]), rng),
                'k-onkun': shuffle((src.kanji || []).filter(k => stepOf(k) === st), rng),
                'which': shuffle(whichItems(src.words.filter(w => stepOf(w) === st), kanjiByChar), rng),
                'special': shuffle((src.special || []).filter(w => stepOf(w) === st && (inCourse(w) || opts.includeExtra)), rng),
            };
            const usedWords = new Set();
            for (let n = 0; n < alloc[si]; n++) {
                const open = types.filter(t => pools[t] && pools[t].length);
                if (!open.length) break;
                const t = open[Math.floor(rng() * open.length)];
                let q = null;
                while (pools[t].length && !q) {
                    const it = pools[t].pop();
                    const key = t.startsWith('k-') ? (Array.isArray(it) ? it[0].id + it[1] : it.id) + t
                        : t === 'which' ? it.word.id : it.id;
                    if (usedWords.has(key)) continue;
                    usedWords.add(key);
                    if (t === 'w-typed') q = readingTyped(it, furiKanji);
                    else if (t === 'w-mc') q = readingChoice(it, rng, furiKanji);
                    else if (t === 'w-meaning') q = meaningChoice(it, rng);
                    else if (t === 'k-typed') q = kanjiTyped(it[0], it[1], !!opts.requireOkurigana);
                    else if (t === 'k-mc') q = kanjiChoice(it[0], it[1], src.kanji, rng);
                    else if (t === 'k-onkun') q = kanjiOnOrKun(it, rng);
                    else if (t === 'which') q = whichQuestion(it, kanjiByChar, rng() < 0.5, rng);
                    else if (t === 'special') q = specialQuestion(it, rng() < 0.5, rng, furiKanji);
                }
                if (q) { q.examType = t; q.examStep = st; q.examGenerated = generated.has(st); out.push(q); }
            }
        });
        return shuffle(out, rng);
    }

    // Results: overall, by Step (Steps 7–12 marked "generated"), by type, and every miss.
    function examResultsHtml(records, lookupKanji) {
        const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
        const right = records.filter(r => r.correct).length;
        const group = key => {
            const m = new Map();
            for (const r of records) {
                const k = key(r); const g = m.get(k) || [0, 0];
                g[0] += r.correct ? 1 : 0; g[1]++; m.set(k, g);
            }
            return [...m.entries()];
        };
        const row = (label, [a, b]) => `<tr><td>${label}</td><td>${a} / ${b}</td><td>${pct(a, b)}%</td></tr>`;
        const genStep = new Set(records.filter(r => r.q.examGenerated).map(r => r.q.examStep));
        const bySteps = group(r => r.q.examStep).sort((a, b) => a[0] - b[0])
            .map(([k, g]) => row(`Step ${k}` + (genStep.has(k) ? ' <span class="kb1-extra-tag">generated</span>' : ''), g)).join('');
        const byTypes = group(r => r.q.examType).map(([k, g]) => row(escapeHtml(EXAM_TYPES[k] || k), g)).join('');
        const misses = records.filter(r => !r.correct).map(r => {
            const q = r.q;
            const isKanji = q.qtype.startsWith('kanji-');
            const k = isKanji && lookupKanji ? lookupKanji(q.kanjiId) : null;
            const what = q.qtype.startsWith('which') ? `${escapeHtml(q.askedKanji)} in ${escapeHtml(q.revealText)}` : escapeHtml(q.revealText);
            const correct = q.qtype === 'kanji-onkun' ? `${escapeHtml(q.asked)} = ${escapeHtml(KIND_FULL[q.kind])}` : escapeHtml(q.correctAnswer || q.correctAnswerKana);
            const detail = k ? `訓 kun (Japanese): ${escapeHtml(taught(k, 'kun').map(e => e.label).join('・') || 'なし')} ／ 音 on (Chinese): ${escapeHtml(taught(k, 'on').map(e => e.label).join('・'))}`
                : `${escapeHtml(q.readText || '')} · ${escapeHtml(q.revealMeaning || '')}`;
            return `<tr><td lang="ja">${what}</td><td>${escapeHtml(EXAM_TYPES[q.examType] || '')}</td>` +
                `<td lang="ja">${r.answer == null || r.answer === '' ? '<i>skipped</i>' : escapeHtml(r.answer)}</td>` +
                `<td lang="ja">${correct}</td><td lang="ja">${detail}</td></tr>`;
        }).join('');
        return `<div class="kb1-results">
            <div class="kb1-score">${right} / ${records.length} <span>(${pct(right, records.length)}%)</span></div>
            <div class="kb1-results-tables">
              <table><thead><tr><th>Step</th><th>Score</th><th></th></tr></thead><tbody>${bySteps}</tbody></table>
              <table><thead><tr><th>Question type</th><th>Score</th><th></th></tr></thead><tbody>${byTypes}</tbody></table>
            </div>
            ${misses ? `<h4>Misses</h4><div class="kb1-misses"><table><thead><tr><th>Question</th><th>Type</th><th>Your answer</th><th>Correct</th><th>Reading · meaning</th></tr></thead><tbody>${misses}</tbody></table></div>` : '<p>No misses — well done!</p>'}
        </div>`;
    }

    // "also read …": the other reading(s) of the same spelling (開く あく / ひらく)
    const alsoRead = q => (q.altReadings && q.altReadings.length)
        ? ` <span class="kb1-also" lang="en">(also read <span lang="ja">${escapeHtml(q.altReadings.join('・'))}</span>)</span>` : '';

    // ---- grading: one function for every class question -----------------------------
    // Returns { correct, html } — html is the feedback shown until the user presses Next.
    function grade(q, input, lookupKanji, wording) {
        const given = input == null ? null : String(input).trim();
        const ok = (c, html) => ({ correct: c, html });
        const mark = c => c ? '<span class="kb1-ok">✓</span>' : '<span class="kb1-ng">✗</span>';

        if (q.qtype && q.qtype.startsWith('kanji-')) {
            const k = lookupKanji ? lookupKanji(q.kanjiId) : null;
            const info = (k ? kanjiReadingsHtml(k, wording) : '');
            if (q.choices) {
                const c = given === q.correctAnswer;
                const line = q.qtype === 'kanji-onkun'
                    ? `${escapeHtml(q.asked)} is ${q.kind === 'on' ? 'an' : 'a'} ${escapeHtml(KIND_FULL[q.kind])}`
                    : `Answer: ${escapeHtml(q.correctAnswer)}`;
                return ok(c, `<div class="kb1-answer">${mark(c)} ${line}</div>${info}`);
            }
            // typed: the answer box is hidden on the feedback screen, so repeat what was typed
            const exp = q.expected;
            const yours = given ? `<div class="kb1-yours"><span lang="en">Your answer:</span> <span lang="ja">${escapeHtml(given)}</span></div>` : '';
            const okT = (c, html) => ok(c, yours + html);
            if (given === null) return okT(false, `<div class="kb1-answer">${mark(false)} ${escapeHtml(q.correctAnswerKana)}</div>${info}`);
            const tokens = given.replace(/[()（）]/g, m => m === '（' ? '(' : m === '）' ? ')' : m).split(KANA_SEP).filter(Boolean);
            if (!exp.length) {
                const c = tokens.every(t => NONE_INPUTS.has(t.toLowerCase()));   // blank Enter = none
                return okT(c, `<div class="kb1-answer">${mark(c)} No ${KIND_NAME[q.kind]} was taught for this kanji (なし)</div>${info}`);
            }
            // なし/ない mean "none" only when they match no expected form (内 ナイ, 無 な(い); round 12)
            if (tokens.some(t => NONE_INPUTS.has(t.toLowerCase()) && matchReadings([t], exp).stray.length)) {
                return okT(false, `<div class="kb1-answer">${mark(false)} ${escapeHtml(q.correctAnswerKana)}</div>${info}`);
            }
            const { used, stray } = matchReadings(tokens, exp);
            const c = used.every(Boolean) && stray.length === 0;
            const parts = exp.map((e, i) => `${mark(used[i])} ${escapeHtml(e.label)}`).join('　');
            const extra = stray.length ? `　${mark(false)} <s>${escapeHtml(stray.join('・'))}</s>` : '';
            return okT(c, `<div class="kb1-answer">${parts}${extra}</div>${info}`);
        }

        // which reading: typed or chosen; feedback = the word + the kanji's taught readings
        if (q.qtype && q.qtype.startsWith('which-')) {
            const c = given !== null && (q.choices ? given === q.correctAnswer
                : (toHira(given) === q.correctAnswerKana || (q.acceptAnswers || []).includes(toHira(given))));
            const k = lookupKanji ? lookupKanji(q.kanjiId) : null;
            return ok(c, `<div class="kb1-answer">${mark(c)} <span lang="ja">${escapeHtml(q.correctAnswerKana)}</span> ` +
                `(${escapeHtml(KIND_FULL[q.partType])}) — <span lang="ja">${escapeHtml(q.revealText)}</span> = ` +
                `<span lang="ja">${escapeHtml(q.readText)}</span>${alsoRead(q)} · ${escapeHtml(q.revealMeaning)}</div>` + (k ? kanjiInfoHtml(k) : ''));
        }

        // words: choices, or typed reading / meaning -> word
        let c;
        if (given === null) c = false;
        else if (q.choices) c = given === q.correctAnswer;
        else {
            const low = given.toLowerCase();
            c = given === q.correctAnswerKana || (q.acceptAnswers || []).includes(given) ||
                (q.correctAnswerRomaji && low === q.correctAnswerRomaji.toLowerCase()) ||
                (!!q.kanjiText && given === q.kanjiText);
        }
        const word = q.revealText || q.kanjiText || '';
        const html = `<div class="kb1-answer">${mark(c)} <span lang="ja">${escapeHtml(word)}</span>` +
            (word ? ' = ' : '') + `<span lang="ja">${escapeHtml(q.correctAnswerKana)}</span>` + alsoRead(q) +
            (q.revealMeaning ? ` · ${escapeHtml(q.revealMeaning)}` : '') + '</div>';
        return ok(c, html);
    }

    const KB1ClassKanji = (src, opts) => classKanji(src.kanjiAll, opts.steps, opts.floorStep);

    // Questions for the class-only modes, from the same entries.
    // src: { words, kanji } from selectWords()/selectKanji(); opts.kanjiTypes for the kanji mode.
    function buildQueue(src, mode, opts = {}, rng = Math.random) {
        const words = src.words || [];
        const classKanji = src.kanjiAll && opts.furigana !== false ? KB1ClassKanji(src, opts) : null;   // for furigana
        if (mode === 'kb1-reading-typed') return words.map(w => readingTyped(w, classKanji));
        if (mode === 'kb1-reading-mc') return words.map(w => readingChoice(w, rng, classKanji));
        if (mode === 'kb1-meaning-mc') return words.map(w => meaningChoice(w, rng));
        if (mode === 'kb1-kanji') return kanjiQuestions(src.kanji || [], opts.kanjiTypes || KANJI_TYPES, rng, !!opts.requireOkurigana);
        if (mode === 'kb1-which-typed' || mode === 'kb1-which-mc') {
            const byChar = KB1ClassKanji(src, opts);
            return whichItems(words, byChar).map(it => whichQuestion(it, byChar, mode === 'kb1-which-mc', rng));
        }
        if (mode === 'kb1-special-typed') return (src.special || []).map(w => specialQuestion(w, false, rng, classKanji));
        if (mode === 'kb1-special-mc') return (src.special || []).map(w => specialQuestion(w, true, rng, classKanji));
        if (mode === 'kb1-exam') return buildExam(src, opts, rng);
        return [];
    }

    // Number of cards a session would have.
    function estimate(data, opts, mode) {
        if (!opts.steps.length) return 0;
        if (SENTENCE_MODES.includes(mode)) return selectSentences(data, opts).length;
        if (mode === 'kb1-kanji') {
            const ks = selectKanji(data, opts), types = opts.kanjiTypes || KANJI_TYPES;
            // no on/kun question for a kanji with no taught reading (round 12)
            return ks.length * types.length - (types.includes('onkun') ? ks.filter(k => !onKunOptions(k).length).length : 0);
        }
        if (mode === 'kb1-which-typed' || mode === 'kb1-which-mc') {
            const byChar = classKanji(data.vocabulary.filter(k => k.type === 'kanji'), opts.steps, opts.floorStep);
            return whichItems(selectWords(data, opts), byChar).length;
        }
        if (mode === 'kb1-special-typed' || mode === 'kb1-special-mc') return specialWords(data, opts).length;
        if (mode === 'kb1-exam') return opts.examCount || 50;
        return selectWords(data, opts).length;
    }

    function checkTyped(q, input) { return grade(q, input).correct; }

    return { NEW_MODES, SENTENCE_MODES, KANJI_TYPES, NONE_LABEL, shuffle, escapeHtml, hasKatakana,
             selectWords, selectSentences, selectKanji, readingTyped, readingChoice, meaningChoice,
             kanjiTyped, kanjiChoice, kanjiOnOrKun, kanjiQuestions, kanjiInfoHtml, kanjiReadingsHtml, taught,
             whichItems, whichQuestion, wordHoverHtml, wordRubyHtml, specialWords, specialQuestion, EXAM_TYPES, buildExam, examResultsHtml,
             grade, buildQueue, estimate, checkTyped, classKanji, firstSelectedStep, generatedSteps, BASIC1_LAST_STEP,
             inCourse, DEFAULT_WORDING, kanjiTipHtml };
});
