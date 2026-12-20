# Data and third-party files

The MIT License in `LICENSE` covers the Nihongo Lab source code. These files are
not covered by it and keep their own terms:

- `data.json`, `vocab/`, `jlpt_words.json`, `jlpt_beyond.json` and `kanji_info.json`
  (see `JLPT_DATA.md`), `course/` (see `course/COURSE_DATA.md`) and `match/data/`
  (see `match/DATA_LICENSE.md`): derived from JMdict and KANJIDIC2 (EDRDG) and the
  other sources listed in those files; licensed under the Creative Commons
  Attribution-ShareAlike 4.0 International licence (CC BY-SA 4.0).
- `vendor/`: third-party libraries under their own licences: WanaKana (MIT,
  `vendor/wanakana.LICENSE`) and the Firebase JavaScript SDK (Apache License 2.0,
  `vendor/firebase/13.4.0/LICENSE`).
- Stroke-order diagrams are loaded at run time from KanjiVG (Ulrich Apel,
  CC BY-SA 3.0); they are not part of this repository.
- `sentence_data.json` is not covered by the MIT License. See `DATA_NOTES.md`.
- `kb1.enc` and `sentences_dev.enc` are encrypted private material and are not
  licensed for reuse.
