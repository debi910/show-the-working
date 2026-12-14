// Differential test: our engine vs the independent calculator (eval/independent/results.json).
import { readFileSync, writeFileSync } from "node:fs";
import { audit, combineMultiple } from "../src/engine/engine";
import type { Case } from "./make_cases";

const cases: Case[] = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8"));
const ind: Record<string, { lo: number; hi: number; notes: string }> = JSON.parse(readFileSync(new URL("./independent/results.json", import.meta.url), "utf8"));
const rows = cases.map((c) => {
  const ours = c.multiple ? (() => { const m = combineMultiple(c.multiple!); return { lo: Math.floor(m.exact), hi: Math.ceil(m.exact) }; })() : audit(c.input!).range;
  const o = ind[c.id]!;
  const overlap = Math.max(ours.lo, o.lo) <= Math.min(ours.hi, o.hi);
  return { id: c.id, group: c.group, ours, indep: { lo: o.lo, hi: o.hi }, same: ours.lo === o.lo && ours.hi === o.hi, overlap, notes: o.notes };
});
const same = rows.filter((r) => r.same).length;
const overl = rows.filter((r) => r.overlap).length;
console.log(`identical ranges: ${same}/${rows.length}; overlapping: ${overl}/${rows.length}`);
for (const r of rows.filter((r) => !r.same)) console.log(r.id, r.group, "ours", r.ours, "indep", r.indep, "|", r.notes.slice(0, 160));
writeFileSync(new URL("./results/compare.json", import.meta.url), JSON.stringify({ same, overlap: overl, total: rows.length, rows }, null, 2) + "\n");
