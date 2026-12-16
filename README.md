# Show the Working

**Check the arithmetic behind an Indian locomotor disability percentage, under the rules notified on 18 Nov 2026. See the range the rules give, the one finding that decides the 40% line, and every step with its clause.**

Live: **https://debi910.github.io/show-the-working/** · Demo video (2:15): **https://youtu.be/kh0CPwVBfYM**

**Who it's for:** a person (or their lawyer or a disability rights group) holding a board's assessment sheet who wants to know whether the percentage follows from what the doctors recorded, and what to ask the board.

In India, a 40% disability figure decides reserved college seats and government posts. Boards can disagree a lot. In one 2026 case a student's arm was certified at 60% and later put at 32% by a second board; the court decided it on who may re-assess, not on the arithmetic, and both figures predate the new rules ([Calcutta HC, LiveLaw](https://www.livelaw.in/high-court/calcutta-high-court/neet-medical-board-cannot-reassess-disability-percentage-in-candidate-with-benchmark-disabilities-calcutta-high-court-551391)). The new rules ([Gazette S.O. 6289(E)](https://cdnbbsr.s3waas.gov.in/s3e58aea67b01fa747687f038dfde066f6/uploads/2026/12/20261201399308783.pdf), 18 Nov 2026) give the arithmetic. They also leave room: grade bands such as "moderate = up to 2/3", partial values, and one gap where the text never says how to merge two leg scores.

This tool does not guess a single number. It works out:

- **Range under the 2026 rules**: the lowest and highest whole-number result that the rules (as transcribed here) allow for the findings you enter.
- **Deciding findings**: which one reading moves the result across 40%.
- **The working**: every step at its low, middle and high reading, each linked to its Gazette page and clause.
- **Board check**: whether a figure you were given (for example 60 or 32) can come from those findings at all.
- **Body map**: a drawn figure of the limb being assessed. Each joint is coloured by the worst finding recorded there (movement or strength); tap one to jump to its fields. It reads the findings only and never computes a number.
- **Explain this figure**: if it can't, a search over the findings (up to three changes, every candidate re-scored by the same rules) finds the smallest changes that would bring that figure inside the range (guaranteed smallest up to two changes; a three-change search is a narrowed beam). Example: 32% on the sample arm is reachable only if onset was recorded as congenital, or the arm as non-dominant, or the shoulder graded mild, or its strength one MRC grade better.
- **Compare two reports**: enter what two boards recorded for the same limb. The gap between their percentages is split across the findings that changed, using Shapley values (each finding's average effect over every order the changes could be made in), so the shares add up exactly to the gap. The two numbers are the middle readings of each report's findings, not the figures the boards wrote. On the made-up pair, 58% → 28%: onset −10, shoulder strength −5.8, shoulder and elbow range −4.9 each, grip −2.5, coordination −1.5, rounding −0.5.
- **Share link**: the findings are packed into the part of the link after `#`, which browsers never send to a server, so an audit can be sent to a lawyer or parent.
- **Questions for the board**: a printable, clause-cited list of what to ask for, built from that search. Template text only; it asks what was recorded and accuses no one.

| Legal range and board figures | Explaining a figure | Phone |
|---|---|---|
| ![](docs/screenshots/01-arm-range.png) | ![](docs/screenshots/02-explain-figure.png) | ![](docs/screenshots/04-phone.png) |

| Comparing two boards | Body map (tap a joint) |
|---|---|
| ![](docs/screenshots/05-compare.png) | ![](docs/screenshots/06-body-map.png) |

Screenshots are taken by the browser test (`npm run e2e`) using the made-up sample.

It is an audit of arithmetic, not a certificate. It examines no one.

## Architecture

```
src/engine/rules.ts    every constant and citation, transcribed from Gazette pp.187–193
src/engine/engine.ts   pure functions: run(findings, reading) -> steps; audit() -> range, deciding findings, board check
src/engine/explain.ts  search: smallest changes to the findings that bring a given figure inside the range
src/engine/compare.ts  Shapley split of the gap between two reports across the findings that changed
src/main.ts            static page (vanilla TypeScript, no framework); all numbers come from the engine
eval/                  60 test cases, independent calculator, language-model baseline and scorer
data/                  hand transcription of the Gazette pages used
```

"AI explains, code computes": the page makes no model calls. A language model is used only in `eval/` as a baseline to compare against.

## Setup

```bash
git clone https://github.com/debi910/show-the-working && cd show-the-working
npm ci
npm test          # 27 unit tests (engine, figure explainer, report comparison)
npm run dev       # open the printed localhost URL
```

## Evaluation

| Check | What it does | Result |
|---|---|---|
| Unit tests | Hand-worked examples from the rules (combining formula, caps, shortening, onset, lower-limb gap); explainer hypotheses replayed from scratch; comparison shares add up to the gap and flip sign when the reports are swapped; sampled shares match exact ones | 27/27 pass |
| Browser test (`npm run e2e`, also runs in CI before every deploy) | Golden path, the 60/32 explanation, leg gap, 58% multiple, body map joint tap, two-board comparison, share link reopens the same result, "not covered", no sideways scroll at 390 px, no console errors | 17/17 pass |
| Independent calculator | A second implementation (`eval/independent/calc.py`) written from the transcription alone, run on the same 60 cases | v1: 22/60 identical ranges. v2 after fixing what the disagreements exposed: **27/60 identical, 60/60 overlapping**. The other 33 differ only because the second calculator rounds at every step, which the Gazette does not ask for (see CHANGELOG). |
| Language-model baseline: open model | Same cases sent to `openai/gpt-oss-120b` (open-weights) on Groq (temperature 0, one run), once as a plain question (B1) and once with the rules pasted in (B2); scored against the legal range | All **60 cases**, both prompts answered every one: plain question **11/60 inside the legal range (18%)**, wrong side of 40% in 13/57, on average 13.1 points outside; rules pasted in **39/60 (65%)**, wrong side of 40% in 2/57, 1.8 points outside. Even with the rules in front of it, the model missed the legal range in 21 of 60 cases. Debi ran both on their own key (B2 took two sittings because of the free-tier rate limit). |
| Language-model baseline: Claude Sonnet 5.5 (free-tier frontier model) | Same 60 cases and the same two prompts, all cases in one prompt per baseline, one run, through a Claude Code subagent (not the API, so temperature was not set). Scored with `node eval/score_sonnet.mjs` | Plain question **1/60 inside the legal range**, wrong side of 40% in **34/57** (it guessed low, 24.6 points outside on average). Rules pasted in **59/60**, wrong side 0/57, but a range on only 19 cases. A strong model gets it right only when someone hands it the exact Gazette pages. Gemini and GPT not tested. Raw answers in `eval/results/sonnet/`. |

Run the baseline yourself (free Groq key; keep it in your shell, never in the repo):

```bash
export GROQ_API_KEY=...            # your own key
npm run eval:baseline -- --baselines B1,B2   # picks a current Groq model; --list shows them
npm run eval:score                 # writes eval/results/summary.json, shown on the page
```

Other scripts: `npm run eval:cases` (regenerate the 60 cases, seed 20261118), `npm run eval:truth` (legal ranges), `npm run eval:compare` (independent calculator comparison).

## Real, proxy, mocked

| Part | Status |
|---|---|
| Rules arithmetic for upper and lower limb | **Real**: transcribed from the Gazette, pp.187–193, every step cited |
| Lower-limb mobility and stability merge | **Real gap**: the Gazette does not say; both readings (combining formula, simple sum capped at 90) are shown and the range covers both |
| Multiple-disability formula (≥25% counted, a + b(100−a)/100) | **Real formula**, cited from news reports ([Business Standard](https://www.business-standard.com/india-news/centre-notifies-revised-disability-assessment-norms-for-8-categories-126112000299_1.html)); the Gazette page is not yet pinned |
| Sample patients and the 60 test cases | **Proxy**: made up. No real person's findings are public |
| Form A/B activity names | **Missing**: labelled Activity 1–10 |
| Vision, hearing and other sections | **Not covered**: the page says so instead of guessing |

## Data sources and licences

| Source | Use | Licence |
|---|---|---|
| [Gazette of India S.O. 6289(E), 18 Nov 2026](https://cdnbbsr.s3waas.gov.in/s3e58aea67b01fa747687f038dfde066f6/uploads/2026/12/20261201399308783.pdf), listed on [DEPwD Documents](https://depwd.gov.in/en/documents/) | Rule constants, citations, transcription in `data/` | Government of India publication; no licence is stated on the document |
| [LiveLaw report, Calcutta HC](https://www.livelaw.in/high-court/calcutta-high-court/neet-medical-board-cannot-reassess-disability-percentage-in-candidate-with-benchmark-disabilities-calcutta-high-court-551391) | The 60% vs 32% example in the story text | Linked only, not copied |
| [Business Standard, 20 Nov 2026](https://www.business-standard.com/india-news/centre-notifies-revised-disability-assessment-norms-for-8-categories-126112000299_1.html) | Multiple-disability formula and example | Linked only, not copied |

Code: MIT.

## Credits and AI use

- **Team:** solo entry by debi910. Debi chose the problem, approved scope at each stage, ran the AI baseline on their own Groq key, and tested the app.
- **AI help:** research, code and tests were written with Claude (Anthropic) as an AI pair programmer, working from Debi's brief and decisions. `openai/gpt-oss-120b` on Groq and Claude Sonnet 5.5 are used only in `eval/` as baselines being compared against; the app itself makes no AI calls.
- **Open-source tools:** TypeScript, Vite, Vitest, tsx, puppeteer-core (browser test), GitHub Actions and Pages. Fonts: Inter and JetBrains Mono (SIL Open Font Licence, via Fontsource). Motion and interaction rules follow Emil Kowalski's public design guidance (github.com/emilkowalski/skills); no code was copied from it. No code was reused from earlier projects.
- **Demo video:** made with AI help. Narration is a synthetic voice (Kokoro-82M via kokoro-onnx, Apache 2.0), not a recording of Debi. Screen clips were captured from the real app with Playwright; the cards use real images of the Gazette (S.O. 6289(E)) and the LiveLaw headline as cited sources.
- **Data:** Government of India Gazette (see Data sources). The 60 test cases and samples are made up.

## Built during the event

All code was written during the Silicon Valley Buildathon (Nov 8 – Dec 15, 2026). See [CHANGELOG.md](CHANGELOG.md) for the dated log, including what the independent check changed.
