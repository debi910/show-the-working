// Scores eval/results/baseline_raw.jsonl against eval/results/ground_truth.json
// and writes eval/results/summary.json (shown in the app).   node eval/score.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url);
const gt = JSON.parse(readFileSync(new URL("eval/results/ground_truth.json", root), "utf8"));
const cases = JSON.parse(readFileSync(new URL("eval/cases.json", root), "utf8"));
const groupOf = Object.fromEntries(cases.map((c) => [c.id, c.group]));
const rawFile = new URL("eval/results/baseline_raw.jsonl", root);
const rows = existsSync(rawFile) ? readFileSync(rawFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];

function score(list) {
  let n = 0, inRange = 0, wrongSide = 0, sideCases = 0, unparsed = 0, gaveRange = 0, err = 0;
  const misses = [];
  for (const r of list) {
    n++;
    const g = gt[r.id];
    const p = Number(r.parsed?.percent);
    if (!Number.isFinite(p)) { unparsed++; continue; }
    if (r.parsed?.range_low != null && r.parsed?.range_high != null && r.parsed.range_high > r.parsed.range_low) gaveRange++;
    const ok = p >= g.lo && p <= g.hi;
    if (ok) inRange++;
    else misses.push({ id: r.id, said: p, allowed: [g.lo, g.hi] });
    err += ok ? 0 : Math.min(Math.abs(p - g.lo), Math.abs(p - g.hi));
    if (g.benchmark !== "depends") {
      sideCases++;
      const truthAbove = g.benchmark === "always";
      if (truthAbove !== p >= 40) wrongSide++;
    }
  }
  return {
    answers: n,
    inRange,
    inRangePct: n ? Math.round((100 * inRange) / n) : 0,
    wrongSideOf40: wrongSide,
    benchmarkDecidableAnswers: sideCases,
    wrongSidePct: sideCases ? Math.round((100 * wrongSide) / sideCases) : 0,
    meanPointsOutside: n - unparsed ? +(err / (n - unparsed)).toFixed(1) : 0,
    gaveARange: gaveRange,
    unparseable: unparsed,
    misses,
  };
}

const keys = [...new Set(rows.map((r) => `${r.model}|${r.baseline}`))];
const summary = { generatedAt: new Date().toISOString(), cases: Object.keys(gt).length, groundTruth: "engine legal range (whole numbers)", results: {} };
for (const k of keys) {
  const [model, baseline] = k.split("|");
  const list = rows.filter((r) => r.model === model && r.baseline === baseline);
  const byGroup = {};
  for (const gname of [...new Set(Object.values(groupOf))]) byGroup[gname] = score(list.filter((r) => groupOf[r.id] === gname));
  summary.results[k] = { model, baseline, runs: Math.max(...list.map((r) => r.run)), overall: score(list), byGroup };
}
// Fair comparison: when one baseline has answered fewer cases (e.g. rate limits), also score every baseline on only the cases all of them answered.
const answered = keys.map((k) => new Set(rows.filter((r) => `${r.model}|${r.baseline}` === k).map((r) => r.id)));
const common = answered.length ? [...answered[0]].filter((id) => answered.every((s) => s.has(id))).sort() : [];
summary.common = { cases: common.length, ids: common, results: {} };
for (const k of keys) summary.common.results[k] = score(rows.filter((r) => `${r.model}|${r.baseline}` === k && common.includes(r.id)));
writeFileSync(new URL("eval/results/summary.json", root), JSON.stringify(summary, null, 2) + "\n");
for (const k of keys) {
  const o = summary.results[k].overall;
  console.log(`${k}: in legal range ${o.inRange}/${o.answers} (${o.inRangePct}%), wrong side of 40%: ${o.wrongSideOf40}/${o.benchmarkDecidableAnswers}, gave a range: ${o.gaveARange}, unparseable: ${o.unparseable}`);
}
if (common.length && keys.some((k) => summary.results[k].overall.answers !== common.length)) {
  console.log(`Same ${common.length} cases for every baseline:`);
  for (const k of keys) {
    const o = summary.common.results[k];
    console.log(`  ${k}: in legal range ${o.inRange}/${o.answers} (${o.inRangePct}%), wrong side of 40%: ${o.wrongSideOf40}/${o.benchmarkDecidableAnswers}, mean points outside ${o.meanPointsOutside}`);
  }
}
