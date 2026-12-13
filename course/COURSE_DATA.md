# Kanji Course data (`course/`)

The Kanji Course teaches the JLPT kanji level by level (N5 → N1) in **Units** of about 16 kanji, each
with example words, taught readings and special readings. The course files are built by a script
(`build_course_public.py`) **only from the public sources below and the documented rules on this page**.

## Sources and licences
| Data | Source | Licence |
|---|---|---|
| Kanji readings (on'yomi, kun'yomi), frequency rank, stroke count; meanings of kanji outside the course (N3 and harder) | **KANJIDIC2**, Electronic Dictionary Research and Development Group (EDRDG) | CC BY-SA 4.0 |
| Words, readings, glosses, parts of speech | **JMdict** (EDRDG) | CC BY-SA 4.0 |
| How a word's reading splits over its kanji | **JmdictFurigana** (Doublevil), via Nihongo Lab's `jlpt_words.json` and `jlpt_beyond.json` | CC BY-SA 4.0 |
| JLPT levels of words and kanji | Jonathan Waller, **tanos.co.uk** | CC BY |
| Word frequency | **wordfreq** (Robyn Speer et al.) | data CC BY-SA 4.0 |
| Kanji card meanings | Nihongo Lab **Kanji Match** data (`match/data/`, itself from KANJIDIC2 with hand corrections) | CC BY-SA 4.0 |

The files in `course/` (`meta.json`, `index.json`, `N5.json`, `N4.json`, …) are derived from these and
are shared under **CC BY-SA 4.0**. Credit: "Kanji Course data, Nihongo Lab, from KANJIDIC2 and JMdict
(EDRDG), JmdictFurigana, tanos.co.uk JLPT lists and wordfreq."

Stroke-order diagrams in the app come from **KanjiVG** (Ulrich Apel, CC BY-SA 3.0) and are not part of
these files.

## Rules
- **Kanji per level:** the JLPT kanji lists used by Kanji Match (N5 80, N4 170, N3 370, N2 380, N1 985).
- **Order within a level:** most useful first: the number of JLPT words at that level or easier that
  contain the kanji; ties by KANJIDIC frequency rank, then stroke count.
- **Pairing:** a later kanji of the same level moves forward into a Unit when a common word (frequency
  ≥ 4.0 on the wordfreq scale) is then fully readable from kanji already taught; at most 3 per Unit.
- **Units:** each level is cut into ⌈kanji ÷ 16⌉ Units of nearly equal size, numbered from 1 in each
  level ("N4 · Unit 3"). Unit numbers stay fixed across releases.
- **Kanji with no word:** a kanji that still has no word of its level (or easier) after all the word steps
  below leaves its Unit, because it would teach nothing. The other Units and their numbers don't change. If a
  word elsewhere in the course contains it, its hover card shows its dictionary meaning and readings.
  In N1 this is done **before** the Units are cut (repeated until no such kanji is left), so every N1 Unit
  is full and the Units stay nearly equal in size.
- **Words:** for each kanji, up to 5 JLPT words at its level or easier, preferring words whose other kanji
  are already taught, then the most frequent. A kanji with fewer than 3 gets common words from one level
  harder (frequency ≥ 3.5), then up to two levels harder (frequency ≥ 4.0). From N3 on, a kanji still
  under 3 then gets common words outside the JLPT lists (`jlpt_beyond.json`, frequency ≥ 4.0, or ≥ 3.5
  in N1 Units; it skips words of one kanji plus kana; shown as "Beyond JLPT"), fewest untaught kanji first. Each word is practised in one Unit only; kanji not yet
  taught show furigana.
- **Taught readings:** the KANJIDIC readings that the chosen words actually use (with sound changes such
  as がっ for がく and connecting forms such as いり for い(る)), so every taught reading has a word. A reading
  used at least 5 times across JLPT words gets one more word, at most one level harder than the kanji.
  Other readings are not asked; "none" is the answer when no kun'yomi (or on'yomi) is taught.
- **※ Special readings:** words read as a whole rather than kanji by kanji (今日 きょう, 大人 おとな, お父さん)
  are marked ※ and placed in the Unit of their last kanji. Their kanji are never given furigana.
- **Meanings:** kanji meanings from the Kanji Match cards; word meanings are short JMdict glosses. From
  N3 on, a word whose kanji outside the course has no Kanji Match card is kept when KANJIDIC2 gives that
  kanji an English meaning (its first two meanings are shown on the hover card).
- **Wrong options** in multiple choice come from other readings of the same kanji, small sound changes,
  and glosses of other words at the same level.
- **Overrides:** a short list of fixes (`course_overrides.json`: words left out, glosses), each with a
  one-line public reason.
- The build is deterministic: the same inputs give byte-identical files.

## Counts (this release)
| Level | Units | Kanji in Units | Words |
|---|---|---|---|
| N5 | 1–5 | 80 | 232 |
| N4 | 6–16 | 170 | 432 |
| N3 | 17–40 | 370 | 1,106 |
| N2 | 41–64 | 379 | 936 |
| N1 | 65–119 | 869 | 1,937 |
| **All** | **119** | **1,868** | **4,643** |

Kanji of the JLPT lists that are not in a Unit (no word of their level or easier): 1 in N2, 116 in N1.
