// Scores the Claude Sonnet 5.5 answers in eval/results/sonnet/ against the same
// ground truth as score.mjs and writes eval/results/sonnet/summary.json.   node eval/score_sonnet.mjs
// How they were made: all 60 cases in one prompt (prompt_B1.txt / prompt_B2.txt), one run each,
// through a Claude Code subagent (model "sonnet"), not the API, so temperature was not set.
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const gt = JSON.parse(readFileSync(new URL("eval/results/ground_truth.json", root), "utf8"));
const out = { model: "Claude Sonnet 5.5", how: "one batched prompt per baseline, one run, via Claude Code subagent (temperature not set)", results: {} };
for (const b of ["B1", "B2"]) {
  const rows = readFileSync(new URL(`eval/results/sonnet/answers_${b}.jsonl`, root), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  let n = 0, inRange = 0, wrongSide = 0, sideCases = 0, err = 0, gaveRange = 0;
  const misses = [];
  for (const r of rows) {
    const g = gt[r.id];
    const p = Number(r.percent);
    n++;
    if (r.range_low != null && r.range_high != null && r.range_high > r.range_low) gaveRange++;
    const ok = p >= g.lo && p <= g.hi;
    if (ok) inRange++;
    else { misses.push({ id: r.id, said: p, allowed: [g.lo, g.hi] }); err += Math.min(Math.abs(p - g.lo), Math.abs(p - g.hi)); }
    if (g.benchmark !== "depends") { sideCases++; if ((g.benchmark === "always") !== p >= 40) wrongSide++; }
  }
  out.results[b] = { answers: n, inRange, inRangePct: Math.round((100 * inRange) / n), wrongSideOf40: wrongSide, benchmarkDecidableAnswers: sideCases, meanPointsOutside: +(err / n).toFixed(1), gaveARange: gaveRange, misses };
  console.log(`Sonnet ${b}: in range ${inRange}/${n}, wrong side of 40% ${wrongSide}/${sideCases}, mean points outside ${(err / n).toFixed(1)}, gave a range ${gaveRange}`);
}
writeFileSync(new URL("eval/results/sonnet/summary.json", root), JSON.stringify(out, null, 2) + "\n");
