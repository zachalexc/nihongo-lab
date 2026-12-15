# JLPT word data (`jlpt_words.json`, `jlpt_beyond.json`)

Used by Endless mode's JLPT tab. Built by `build_jlpt_words.py` from frozen public sources (build `cdfd6a47`).

- `jlpt_words.json`: 6982 words with a kanji spelling from the JLPT N5–N1 lists (N5 503, N4 493, N3 1510, N2 1487, N1 2989).
- `jlpt_beyond.json`: 3620 common words beyond the JLPT lists (JMdict common, wordfreq Zipf ≥ 3.5).
- Row fields: t, r, alt, split, gloss, lv, zipf, common (spelling, reading, other accepted readings, furigana split, short gloss, level, Zipf × 100, JMdict common).

## Sources and licences
- **JMdict** (Electronic Dictionary Research and Development Group, EDRDG): readings, glosses, common markers. CC BY-SA 4.0.
- **JmdictFurigana** (github.com/Doublevil/JmdictFurigana): furigana splits. CC BY-SA 4.0.
- **KANJIDIC2** (EDRDG), via jamdict-data 1.5: kanji readings for the few splits JmdictFurigana lacks. CC BY-SA 4.0.
- **JLPT vocabulary lists** by Jonathan Waller, tanos.co.uk: the level of each word. CC BY.
- **wordfreq** 3.1.1 (Robyn Speer et al.): word frequency (Zipf), data CC BY-SA 4.0.

Exact versions and sha256 of every input are listed below.

## Changes
Derived and changed by `build_jlpt_words.py`: the list cells are cleaned (alternatives split, `する` dropped, kana-only rows
left out), joined to JMdict, some list errors corrected or dropped, rare or irregular spellings replaced by JMdict's preferred
spelling for the same reading, glosses shortened to the first sense, furigana and frequency added, words ordered by level and frequency.

## Licence of these files
Because they are derived from CC BY-SA 4.0 data, `jlpt_words.json` and `jlpt_beyond.json` are licensed **CC BY-SA 4.0**
(share-alike: adaptations must use the same licence, with the credits above). This applies to the data files only, not to the app code.

# Kanji cards (`kanji_info.json`)

Used by Verbs, Adjectives and Nouns: after an answer, each kanji of the answer's kanji spelling shows a card on hover
(meaning, kun'yomi, on'yomi and, when known, how it is read in that word). Built by `build_kanji_info.py` (build `aa4dd1e762`)
from public data only.

- `kanji`: one card per kanji used by a Verbs, Adjectives or Nouns word (1331 kanji): `[meaning, [on'yomi in hiragana], [kun'yomi such as た(べる)]]`.
- `split`: how each word is read kanji by kanji (2574 words, keyed by the word's kanji and kana): `[text, reading, on | kun | special | kana]`.

## Sources and licences
- **Kanji Course data** (`course/`, see `course/COURSE_DATA.md`): the card meaning (Kanji Match meanings) and the taught readings. CC BY-SA 4.0.
- **Kanji Match data** (`match/data/kanji_X.json`, see `match/DATA_LICENSE.md`): meanings of kanji outside the JLPT kanji lists. CC BY-SA 4.0.
- **KANJIDIC2** (EDRDG), via jamdict-data 1.5 (`jlpt_sources/kanjidic.json`, `kanjidic_meanings.json`): readings used to classify each word's readings, and fallback meanings and readings. CC BY-SA 4.0.
- **JmdictFurigana** (github.com/Doublevil/JmdictFurigana) on **JMdict** (EDRDG), through `jlpt_words.json` and `jlpt_beyond.json` (above): the furigana splits. CC BY-SA 4.0.

## Rules
- **Readings:** the Kanji Course's taught readings, plus every reading a Verbs, Adjectives or Nouns word uses (from its split,
  matched against KANJIDIC2, sound changes such as rendaku and small っ included).
- **Splits:** from `jlpt_words.json`, then `jlpt_beyond.json`, then the same word without a trailing する. A split must spell
  the word's kanji and kana exactly. A part of several kanji (今日 = きょう) is a reading of the whole word. When a one-kanji part
  matches no reading of its kanji (父 = とう in お父さん), that word gets no split: its cards show without the "In this word" line.
  A conjugated form reuses its dictionary form's split when it starts with the same kanji and readings (食べます = 食/た + べます).
- **Kanji outside the JLPT kanji lists** (90, such as 嘘, 椅, 箸, 鍵): the meaning comes from the Kanji Match card
  (`kanji_X.json`), else the first two KANJIDIC2 meanings; the readings are the ones the words use, else the first two on'yomi and
  two kun'yomi in KANJIDIC2. A few meanings that read badly are replaced by hand (`MEANING_OVERRIDES` in the script, such as
  噌 "noisy; used in 味噌 (miso)").

## Licence of this file
Because it is derived from CC BY-SA 4.0 data, `kanji_info.json` is licensed **CC BY-SA 4.0** (share-alike: adaptations must use
the same licence, with the credits above). This applies to the data file only, not to the app code.

# Verbs, Adjectives and Nouns words (`data.json`, `vocab/`)

Used by the Verbs, Adjectives and Nouns tabs. Built by `build_main_vocab.py` (build `a3ab7eba6b`) from public data only.

- `data.json`: the N5 and N4 words (N5 113 / 85 / 422, N4 188 / 56 / 331 verbs / adjectives / nouns) and 89 extra words (below).
- `vocab/N3.json`, `vocab/N2.json`, `vocab/N1.json`: the most common words of each harder level, at most 210 per tab
  (N3 210 / 141 / 210; N2 210 / 141 / 210; N1 210 / 210 / 210).
- Row fields: id, jlptLevel, type, subType, isException, meaning, base (kana, romaji, kanji) and, for verbs and adjectives,
  forms (masu/te/ta/nai, or negative/past/pastNegative/te); alt lists other accepted readings.
- Sizes: `data.json` 393,542 B (62,571 B gzip), `vocab/N3.json` 227,354 B (37,059 B gzip), `vocab/N2.json` 230,497 B (38,322 B gzip), `vocab/N1.json` 272,733 B (44,107 B gzip).

## Sources and licences
- **JLPT vocabulary lists** by Jonathan Waller, tanos.co.uk: which words, and the level (the easiest level a word is listed at). CC BY.
  Their English column helps pick the dictionary sense, and it is the meaning shown for the list's する verbs ("to study").
- **JMdict** (EDRDG): spelling, reading, part of speech (which tab, verb or adjective class), the meaning (glosses of the chosen
  sense), "usually written in kana" and the common-word markers. CC BY-SA 4.0.
- **wordfreq** 3.1.1 (Robyn Speer et al.): word frequency (Zipf), for the order of the N3–N1 words. Data CC BY-SA 4.0.

Exact versions and sha256 of every input are listed below (`tanos.json`, `jmdict.json`, `jmdict_kana.json`, `zipf.json`, `zipf_kana.json`).

## Rules
- **Tab:** from the part of speech of the chosen sense: verbs, i-adjectives and na-adjectives, nouns (pronouns and numbers
  included). Adverbs, expressions, conjunctions, interjections, particles, affixes, counters and pre-noun adjectivals are left
  out. Nouns that can take する stay nouns; list rows marked する are verbs.
- **Meaning:** the JMdict sense whose glosses best match the list's English (its first item first), up to 3 glosses and
  60 characters; for the list's する verbs, the list's own English when it reads "to …". A few are set by hand
  (`main_overrides.json`, each with a reason).
- **One row per tab and dictionary entry:** the entry's other usual readings of the same spelling are accepted alternatives.
  A spelling that belongs to two entries (辛い からい / つらい) gives two rows, each with its own reading and meaning.
- **Forms:** made by rule from the verb or adjective class (godan, ichidan, する, 来る, 行く, ある, いい and the other special
  classes). The rules reproduce the forms of the earlier hand-made file for every word the two share.
- **Kana or kanji:** the word is shown in kana when the list writes it in kana and JMdict marks it "usually written using kana",
  or by a hand override (such as 居る → いる).
- **N3–N1:** at most 210 words per tab and level, the most frequent first (wordfreq Zipf). N5 and N4 are complete.
- **Topic groups** of the N5–N4 nouns (people and family, food and drink, …) are Nihongo Lab's own grouping. N3–N1 nouns
  have no topic group.
- **Extra words, not from the JLPT lists** (89): the months (1月–12月), the days of the month (1日–31日), country and region
  names, and a few very common words the lists miss (such as 顔, 父, 母), chosen by rule (5: in the JMdict common words,
  Zipf ≥ 4.0) or by hand (1: おじいさん, whose list row is broken). They are made by rule (readings, with the irregular
  ones by hand) or taken from JMdict; a country name JMdict lacks in the frozen files keeps its English name as the meaning.

## Licence of these files
Because they are derived from CC BY-SA 4.0 data, `data.json` and `vocab/*.json` are licensed **CC BY-SA 4.0** (share-alike:
adaptations must use the same licence, with the credits above). This applies to the data files only, not to the app code.

# Vocab Size test (`vocab_test.json`)

Used by the Vocab Size tab: a 60-word test (6 words from each of 10 frequency bands; pick the meaning from four, or Don't know)
that estimates how many of the words in `jlpt_words.json` and `jlpt_beyond.json` you know. The words, readings, meanings and
frequencies come from those two files (above). Built by `build_vocab_test.py` (build `b7ccbdb1e4`) from public data only.

- `words`, `beyond`: one character per row of `jlpt_words.json` and `jlpt_beyond.json`, in file order: `n` noun, `v` verb,
  `a` adjective, `d` adverb, `x` not used (159 rows: grammar-like words such as particles, suffixes and counters,
  expression-only entries, proper nouns, rows with no meaning, repeated rows). 10,443 words are used.
- `words_v`, `beyond_v`: the versions of the two word files this was built for. If they differ, the app guesses the kind from
  the meaning instead.

## Sources and licences
- **JMdict** (EDRDG): the part of speech of each word's first sense. CC BY-SA 4.0.

## Licence of this file
Because it is derived from CC BY-SA 4.0 data, `vocab_test.json` is licensed **CC BY-SA 4.0** (share-alike: adaptations must use
the same licence, with the credits above). This applies to the data file only, not to the app code.

---
Source details (`jlpt_sources/SOURCES.md` at build time):

# jlpt_sources: frozen inputs for build_jlpt_words.py

Frozen 2026-11-25 by freeze_jlpt_sources.py (Python 3.10.12).

## Inputs
- Tanos JLPT list `n5.txt` (Jonathan Waller, tanos.co.uk, CC BY): sha256 8f60140057ca9d4d62812bfb20ce4632fc892f1d41233aa69666ef21fdf599d6
- Tanos JLPT list `n4.txt` (Jonathan Waller, tanos.co.uk, CC BY): sha256 cea1ceff587bfb5de253c5562adc35a5ab2b958714264d0d42be8fd6f5d1c504
- Tanos JLPT list `n3.txt` (Jonathan Waller, tanos.co.uk, CC BY): sha256 6d5e1bfa192889b878028523a2d5637e76684fa54d02ea06d38f6bdf6e041641
- Tanos JLPT list `n2.txt` (Jonathan Waller, tanos.co.uk, CC BY): sha256 42bad586a374df134600adf5dba5aa80533bffeee5da4f0d3939281800d608f0
- Tanos JLPT list `n1.txt` (Jonathan Waller, tanos.co.uk, CC BY): sha256 680ad318e6f89240a7fd52652b99674e5ee118d388da18106e88e3bf54785a56
- `JMdict_e.gz` (EDRDG, CC BY-SA 4.0), JMdict created 2026-09-17, 218786 entries: sha256 e40b35352337812b1f0e6ee9429b57591e5b141f5ad7a54ae3335024c33e916c
- `JmdictFurigana.json` (github.com/Doublevil/JmdictFurigana, latest release, CC BY-SA 4.0), 236694 entries: sha256 57c2afa7d153d42df97811d4a44865d10fb9104f6a7bacbbe32a0bf0c38e5abc
- KANJIDIC2 1.6 (April 2008) via jamdict-data 1.5 (`jamdict.db` sha256 871fb170e94088f1b6edbf7cf1646c1bf5dc487212846f42b1b6051024b3e7a0), EDRDG, CC BY-SA 4.0
- wordfreq (data CC BY-SA 4.0), Japanese via MeCab + ipadic: wordfreq 3.1.1, mecab-python3 1.0.12, ipadic 1.0.0, regex 2026.9.29, msgpack 1.2.4, langcodes 3.5.1, ftfy 6.3.1

## Outputs
- `tanos.json`: 8449 rows · `jmdict.json`: 52452 entries · `furigana.json`: 91895 splits · `kanjidic.json`: 4809 kanji · `zipf.json`: 86378 spellings + 48228 kana forms
- `tanos.json` sha256 88bf8673a5b35c9cbc8dad7a5aa59624c3a96169249c2f1e68e9a5781622c4df
- `jmdict.json` sha256 8877d425cb33b0b04a23e76f9ae7adb1ad972f91b5c2fb6a185786409394e14d
- `furigana.json` sha256 f1f3efded8ff5fbf91e4db077028eedc739818ed8b7009876c35d093fd99d312
- `kanjidic.json` sha256 685349dbb00ab303a7c95dfedda58897ccbeb15368bdba136923e72679be3585
- `zipf.json` sha256 052b6a34d1990e5266f4a5d8f438a020ca671bd51c2df30f156c6027e1d74001

## Added later
- `kanjidic_meanings.json` (2026-12-13, round 11; written by `freeze_kanjidic_meanings.py`, not by freeze_jlpt_sources.py): English meanings from the same KANJIDIC2 database (jamdict-data 1.5, `jamdict.db` sha256 871fb170e94088f1b6edbf7cf1646c1bf5dc487212846f42b1b6051024b3e7a0) for the kanji in `kanjidic.json`: 4763 kanji (of 4809; kanji with no English meaning are left out) · sha256 928d05a6f9fd1438ef6d45f1b2d27bc9363431f041d36f16e2bffac7fdf16bda
- `jmdict_kana.json` (2026-12-14, round 25; written by `freeze_jmdict_kana.py`): the kana-only JMdict entries (no kanji spelling) whose reading a Tanos cell names, from the same `JMdict_e.gz` (sha256 e40b35352337812b1f0e6ee9429b57591e5b141f5ad7a54ae3335024c33e916c, checked), in `jmdict.json`'s row shape: 927 entries · sha256 b5a6c380250976cfc22eab99af9dd2759fd1a02353dec919ce9b2d12e7fa953d
- `zipf_kana.json` (2026-12-14, round 25; written by `freeze_zipf_kana.py`, in a venv outside the project folders): wordfreq Zipf (2 decimals, `zipf_frequency(w, 'ja')`) of every reading in `jmdict_kana.json`, with the pinned versions above (wordfreq 3.1.1, mecab-python3 1.0.12, ipadic 1.0.0, regex 2026.9.29, msgpack 1.2.4, langcodes 3.5.1, ftfy 6.3.1): 1390 kana forms · sha256 6d5006dc3d66ab1b6fac0d55b3f15c8f5054bf1c1f0a549039a12bad893caff1
