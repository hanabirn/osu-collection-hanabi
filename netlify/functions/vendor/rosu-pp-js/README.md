# rosu-pp-js built against rosu-pp `pp-update` (osu!'s 2026 pp changes)

rosu-pp has not released these changes yet (last release v4.0.1, 2026-04-12), so this is a build of
rosu-pp-js 4.0.1 against rosu-pp's `pp-update` branch, with a small patch that passes osu!'s new Reading
values through (difficulty `reading` / `readingDifficultNoteCount`, performance `ppReading`, strains `reading`).

- Built by the GitHub Actions workflow on the `ci/rosu-pp-update` branch of this repo (exact sources in ROSU_PP_SOURCE.txt).
- Checked 2026-12-20 against official pp on 302 players' top stable scores: osu! 76% exact (≤0.5%), 90% within 2%
  (was 23% within 2%); catch 100% within 0.5%; taiko and mania unchanged.
- Replace with the npm package again once rosu-pp / rosu-pp-js release the update.

rosu-pp and rosu-pp-js are MIT licensed by MaxOhn (LICENSE).
