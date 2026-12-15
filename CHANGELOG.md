# Changelog

All work was created during the Silicon Valley Buildathon submission period (Nov 8 – Dec 15, 2026). Times are IST and are the git commit times (work in each entry happened before its commit).

## 2026-12-14

- **22:05** (commit b92822e) First commit; idea locked at 20:11. Transcribed Gazette S.O. 6289(E) (18 Nov 2026), locomotor Section A, printed pp. 187–193 (`data/`).
- v1 rules engine (`src/engine/`): upper and lower extremity, every step cites a Gazette page and clause; legal range (low/high reading of every discretionary rule); deciding-finding search; 15 unit tests.
- **22:10** (commit 0f12d88) Held-out test set: 60 constructed cases (`eval/cases.json`, PROXY: made-up findings, real rules).
- Independent check: a separate calculator was written from the Gazette transcription alone, without access to this code (`eval/independent/`). First comparison: **22/60 identical ranges**, 60/60 overlapping.
- v2 after investigating every disagreement:
  - Removed a "take the higher of mobility and stability" reading for the lower limb. The Gazette never uses that method; every other merge in Section A uses the combining formula. It had wrongly widened 17 lower-limb ranges (e.g. C22: 30–56 became 46–56).
  - Part-inch shortening: changed the high reading from "count a part inch as a full inch" to pro rata, which is closer to the text (C45: 9–11 became 9–10).
  - Result: **27/60 identical**; the other 33 differ only because the independent calculator also rounds at every intermediate step. That convention is not in the Gazette, but in 2 cases (C23, C33) it moves the low end by 2 points, and in C33 it decides the 40% line. Documented as an open question rather than hidden.
- **22:11** (commit c7d01fc) Groq baseline runner (`eval/baseline.mjs`, B1 plain question, B2 with rules pasted) and scorer (`eval/score.mjs`). Not run yet; the page shows "pending" until it is.
- **22:15** (commit 520f669) Web page: findings form for upper limb, lower limb and multiple disabilities; legal-range bar with the 40% line and markers for figures you were given; deciding findings; working sheet with low/mid/high per step and a Gazette page link on each. Vision, hearing and other sections say "not covered" instead of guessing. Checked in headless Chrome: arm sample 37–48%, leg sample 30–50%, 40 + 30 = 58%, no console errors.
- **22:16** (commit c87c03c) README, MIT licence, GitHub Pages workflow (runs tests before deploying).
- **23:14** Live on GitHub Pages: https://debi910.github.io/show-the-working/ . Moved the "40% benchmark" label below the bar after seeing it overlap a 60% marker on the live page; README live link.
- **23:30** Baseline runner: the hard-coded Groq model (llama-3.3-70b-versatile) had been retired (404 model_not_found on first real run). The runner now asks Groq which models the key can use and picks one; `--list` prints them.
- **23:46** First real baseline run (openai/gpt-oss-120b): B1 finished 60/60; B2 stopped at C07 with Groq's "max completion tokens reached" error. The runner now sets max_completion_tokens 16384 (logged per row; B1 rows ran with Groq's default) and records a JSON failure as a no-answer instead of crashing. The scorer counts no-answers as unparseable.
## 2026-12-15

- **00:21** First baseline numbers (Debi ran them, commit 2523b1d). Scorer now also scores every prompt on only the cases all prompts answered, since B2 stopped at 30/60 on Groq's free-tier limit. Same 30 cases: plain question 2/30 inside the legal range, rules pasted in 19/30. The app panel shows the matched comparison first.
- **00:26** After a competitor review (Debi chose all four improvements): figure explainer (`src/engine/explain.ts`, search over up to three changed findings, every hypothesis re-scored), clause-cited questions for the board, browser test with screenshots (11 checks, runs in CI), pinned verdict bar on phones (the result was below a long form), and a "How we tested" section on the page.
- **08:51** Debi asked for more. Added "Compare two reports" (`src/engine/compare.ts`: Shapley split of the gap between two boards' percentages across the findings that changed; 6 tests) and a share link (findings after the #, never sent to a server). Browser test now 15 checks.


- **13:10** UI redesign after Debi said the page felt like "a pile of information at once". One verdict and one 0–100 gauge up top, everything else behind three tabs (Why / The working / Ask the board); form sections fold away with a one-line summary each; four picture cards for the four jobs instead of a row of plain buttons; at most three explanations per figure with the rest folded. New type (Inter, JetBrains Mono for numbers), calm neutral palette with one blue accent and red only for the 40% line and problems, inline icons. Motion follows Emil Kowalski's guidance: ease-out under 300 ms, count-up and entrance only when the view changes (never while typing), press feedback on buttons, reduced-motion respected. Fixed on the way: the phone verdict bar copied the number mid-count ("0–0%"). Browser test updated for the new layout, still 15/15; unit tests 26/26.
- **13:30** Debi finished the rules-pasted-in baseline (B2) on all 60 cases (commit f4cb752). Full numbers: plain question 11/60 inside the legal range, wrong side of 40% in 13/57; rules pasted in 39/60, wrong side 2/57. The page and README now use all 60 cases instead of the 30 both had answered.
- **14:30** Three independent reviews (software/AI, medical-legal, hackathon judge), requested by Debi. Changes made because of them:
  - Wording: "legal range" and "lawful" overclaimed. Now "range under the 2026 rules", "outside what these findings give"; "How we know it's right" is "How we tested"; "Above 40%" is "At or above 40%" (the benchmark is "not less than 40%"); footer says it is not an official calculator.
  - Story: the 60%/32% case is now framed as "boards disagree". Both figures predate the 18 Nov 2026 rules and the court ruled on who may re-assess, so the tool does not claim to audit them.
  - New "Before you start" box: the UDID card shows only the final %, how to get the assessment sheet, which assessments these rules cover, the section 59 appeal route.
  - Dominant-arm +10 needs "significant involvement" (p.190), a board judgement. The page now shows the range without it alongside. Ranges and test numbers unchanged.
  - Bug: the Shapley sampler (used when more than 12 findings differ) shuffled with a random sort comparator, which is biased. Replaced with Fisher-Yates; new test checks sampled shares against exact ones (unit tests 27).
  - Compare and explain now say what they compute: middle readings, smallest set guaranteed up to two changes.
- **14:05** Clickable body map (Debi chose a 2D map over a 3D model: lighter on phones, no model licence, done before the freeze). Joints of the limb being assessed are coloured by the worst finding recorded (movement or strength); tapping one opens and focuses that joint's field. Keyboard accessible, respects reduced motion, hidden when printing. Browser test 17 checks (two new: knee coloured moderate on the leg sample, tapping it focuses the knee field).
- **14:20** New icon (Debi asked): the old favicon was a serif % on cream. Now a small version of the page's own gauge (range band crossing the red 40% line) on the dark brand square, as SVG plus 32 px and 180 px PNGs for browsers and phone home screens. The header logo uses the same mark.
- **18:45** Demo video (about 2:15), made at Debi's request: real screen clips of the app with a visible cursor, animated cards for the hook, the AI baseline and the before/after of the redesign, a synthetic narration voice (disclosed in README credits), and a captions file.
- **19:20** Debi pointed out that gpt-oss-120b is an open model, not a frontier one. The page and README now say "an open AI model" and that Claude, Gemini and GPT were not tested and may do better.
