// Writes eval/results/ground_truth.json: our engine's legal range for each case.
import { readFileSync, writeFileSync } from "node:fs";
import { audit, combineMultiple } from "../src/engine/engine";
import type { Case } from "./make_cases";

const cases: Case[] = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8"));
const out: Record<string, { lo: number; hi: number; mid: number; benchmark: string }> = {};
for (const c of cases) {
  if (c.multiple) {
    const m = combineMultiple(c.multiple);
    const lo = Math.floor(m.exact), hi = Math.ceil(m.exact);
    out[c.id] = { lo, hi, mid: m.whole, benchmark: lo >= 40 ? "always" : hi < 40 ? "never" : "depends" };
  } else {
    const a = audit(c.input!);
    out[c.id] = { lo: a.range.lo, hi: a.range.hi, mid: a.mid, benchmark: a.benchmark };
  }
}
writeFileSync(new URL("./results/ground_truth.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log("ground truth for", Object.keys(out).length, "cases");
