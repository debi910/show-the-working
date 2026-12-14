// Builds the held-out test set: 60 constructed cases (PROXY: made-up findings, real rules).
// Deterministic (seeded) so anyone can regenerate the same file:  npx tsx eval/make_cases.ts
import { writeFileSync } from "node:fs";
import type { Grade, LimbInput, LowerInput, Mrc, UpperInput } from "../src/engine/engine";
import { emptyLower, emptyUpper } from "../src/engine/engine";

let seed = 20261118;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const mrc = (): Mrc => pick([1, 2, 3, 3, 4, 4] as const);
const grades: Grade[] = ["mild", "moderate", "severe"];

export interface Case {
  id: string;
  group: "upper-measured" | "upper-graded" | "lower-measured" | "lower-graded" | "edge" | "multiple";
  input?: LimbInput;
  multiple?: number[];
  text: string;
}

function upper(measured: boolean): UpperInput {
  const x = emptyUpper();
  const joints = (["shoulder", "elbow", "wrist", "hand"] as const).filter(() => rnd() < 0.55);
  if (joints.length === 0) joints.push("elbow");
  for (const j of joints) {
    x.rom[j] = measured ? { lossPct: int(1, 9) * 10 } : { grade: pick(grades) };
    if (rnd() < 0.7) x.strength[j] = [mrc(), mrc()];
  }
  const nAct = int(0, 4);
  x.coordination = Array.from({ length: nAct }, () => pick([25, 50, 75, 100]));
  if (rnd() < 0.5) {
    x.prehension.oppositionFingersLost = int(0, 4);
    x.prehension.lateralPinchLost = rnd() < 0.4;
    x.prehension.cylindricalLargeLost = rnd() < 0.3;
    x.prehension.cylindricalSmallLost = rnd() < 0.3;
    x.prehension.sphericalLargeLost = rnd() < 0.3;
    x.prehension.sphericalSmallLost = rnd() < 0.3;
    x.prehension.hookLost = rnd() < 0.4;
  }
  if (rnd() < 0.4) x.handSensation = measured ? { thumb: { lossPct: 50 }, index: "complete" } : { thumb: "partial", middle: "complete" };
  x.gripLossPct = pick([0, 0, 20, 40, 60]);
  x.pinchLossPct = pick([0, 0, 20, 50]);
  x.dominantSide = rnd() < 0.6;
  x.onset = rnd() < 0.75 ? "acquired" : "congenital";
  if (rnd() < 0.3) x.extras.pain = pick(["mild", "moderate", "severe"] as const);
  if (rnd() < 0.2) x.extras.deformity = pick(["functional", "nonFunctional"] as const);
  if (!measured && rnd() < 0.2) x.extras.sensationLoss = "partial";
  return x;
}

function lower(measured: boolean): LowerInput {
  const x = emptyLower();
  const joints = (["hip", "knee", "ankle"] as const).filter(() => rnd() < 0.6);
  if (joints.length === 0) joints.push("knee");
  for (const j of joints) {
    x.rom[j] = measured ? { lossPct: int(1, 9) * 10 } : { grade: pick(grades) };
    if (rnd() < 0.7) x.strength[j] = [mrc(), mrc()];
  }
  x.stability = Array.from({ length: int(0, 5) }, () => pick([25, 50, 75, 100]));
  if (rnd() < 0.3) x.shorteningInches = pick([0.5, 1, 1.5, 2]);
  if (rnd() < 0.3) x.extras.pain = pick(["mild", "moderate", "severe"] as const);
  if (rnd() < 0.2) x.extras.complications = pick(["superficial", "deep"] as const);
  return x;
}

// ---------- plain-language findings (what a board report would say) ----------

const romText = (j: string, f: { grade: Grade } | { lossPct: number }) =>
  "lossPct" in f ? `${j} range of motion: ${f.lossPct}% loss (measured)` : `${j} range of motion: ${f.grade} involvement`;

export function describe(x: LimbInput): string {
  const L: string[] = [];
  if (x.limb === "upper") {
    L.push(`Upper limb, ${x.dominantSide ? "dominant (right) side" : "non-dominant side"}, condition ${x.onset}.`);
    for (const [j, f] of Object.entries(x.rom)) L.push(romText(j, f!));
    for (const [j, g] of Object.entries(x.strength)) L.push(`Muscle power around ${j} (MRC): ${g!.join(", ")}`);
    if (x.coordination.length) L.push(`Coordinated activities (Form A): loss of ${x.coordination.map((c) => c + "%").join(", ")} in ${x.coordination.length} of 10 activities; others normal.`);
    const p = x.prehension;
    const lost: string[] = [];
    if (p.oppositionFingersLost) lost.push(`opposition lost against ${p.oppositionFingersLost} finger(s)`);
    if (p.lateralPinchLost) lost.push("lateral pinch lost");
    if (p.cylindricalLargeLost) lost.push("cylindrical grasp (large) lost");
    if (p.cylindricalSmallLost) lost.push("cylindrical grasp (small) lost");
    if (p.sphericalLargeLost) lost.push("spherical grasp (large) lost");
    if (p.sphericalSmallLost) lost.push("spherical grasp (small) lost");
    if (p.hookLost) lost.push("hook grasp lost");
    L.push(`Prehension: ${lost.length ? lost.join("; ") : "normal"}.`);
    const s = Object.entries(x.handSensation).map(([d, f]) => `${d}: ${typeof f === "string" ? f + " loss" : (f as { lossPct: number }).lossPct + "% loss"}`);
    L.push(`Hand sensation: ${s.length ? s.join("; ") : "normal"}.`);
    L.push(`Grip strength loss ${x.gripLossPct}%, pinch strength loss ${x.pinchLossPct}%.`);
    if (x.onlyLesserFingers) L.push("Condition involves only middle/ring/little finger.");
  } else {
    L.push("Lower limb.");
    for (const [j, f] of Object.entries(x.rom)) L.push(romText(j, f!));
    for (const [j, g] of Object.entries(x.strength)) L.push(`Muscle power around ${j} (MRC): ${g!.join(", ")}`);
    L.push(x.stability.length ? `Stability activities (Form B): loss of ${x.stability.map((c) => c + "%").join(", ")} in ${x.stability.length} of 10 activities; others normal.` : "Stability activities (Form B): all normal.");
  }
  if (x.shorteningInches) L.push(`True shortening: ${x.shorteningInches} inch.`);
  const e = x.extras;
  const ex = [e.deformity && `deformity (${e.deformity})`, e.pain && `pain (${e.pain})`, e.sensationLoss && e.sensationLoss !== "none" && `loss of sensation (${e.sensationLoss})`, e.complications && `complications (${e.complications})`].filter(Boolean);
  L.push(`Accompanying factors (persistent despite treatment): ${ex.length ? ex.join(", ") : "none"}.`);
  return L.join("\n");
}

const cases: Case[] = [];
let n = 0;
const add = (group: Case["group"], input: LimbInput) => cases.push({ id: `C${String(++n).padStart(2, "0")}`, group, input, text: describe(input) });

for (let i = 0; i < 12; i++) add("upper-measured", upper(true));
for (let i = 0; i < 8; i++) add("upper-graded", upper(false));
for (let i = 0; i < 12; i++) add("lower-measured", lower(true));
for (let i = 0; i < 8; i++) add("lower-graded", lower(false));

// Edge cases: each targets one rule that is easy to get wrong.
{
  const a = emptyUpper(); // dominance applies only to acquired
  a.rom.elbow = { lossPct: 80 }; a.strength.elbow = [2, 2]; a.coordination = [100, 100, 50]; a.dominantSide = true; a.onset = "congenital";
  add("edge", a);
  const b = structuredClone(a); b.onset = "acquired"; add("edge", b);
  const c = emptyUpper(); // lesser fingers only: +5
  c.rom.hand = { lossPct: 30 }; c.prehension.oppositionFingersLost = 2; c.handSensation = { ring: "complete", little: "complete" }; c.dominantSide = true; c.onlyLesserFingers = true; add("edge", c);
  const d = emptyUpper(); // extras cap 10
  d.rom.shoulder = { lossPct: 60 }; d.extras = { pain: "severe", deformity: "nonFunctional", complications: "deep" }; add("edge", d);
  const e = emptyUpper(); // upper shortening 2.5 in
  e.rom.wrist = { lossPct: 70 }; e.shorteningInches = 2.5; add("edge", e);
  const f = emptyLower(); // lower shortening 1.5 in
  f.rom.hip = { lossPct: 50 }; f.shorteningInches = 1.5; add("edge", f);
  const g = emptyUpper(); // 100 cap
  g.rom = { shoulder: { lossPct: 100 }, elbow: { lossPct: 100 }, wrist: { lossPct: 100 }, hand: { lossPct: 100 } };
  g.strength = { shoulder: [0, 0], elbow: [0, 0] }; g.coordination = Array(10).fill(100); g.gripLossPct = 100; g.pinchLossPct = 100; g.dominantSide = true; g.extras = { pain: "severe" }; add("edge", g);
  const h = emptyLower(); // strength around a joint uses the MEAN of muscle groups
  h.strength.knee = [1, 5]; h.strength.hip = [3, 4, 5]; h.stability = [50]; add("edge", h);
  const i2 = emptyLower(); // lower partial sensation is a flat 6 (upper is "up to 6")
  i2.rom.ankle = { lossPct: 50 }; i2.extras = { sensationLoss: "partial" }; add("edge", i2);
  const j = emptyUpper(); // three-way arm combine order
  j.rom.shoulder = { lossPct: 90 }; j.strength.shoulder = [2]; j.coordination = [100, 100, 100, 100]; add("edge", j);
}

// Multiple disabilities (100-base formula, only conditions >= 25% count)
for (const m of [[40, 30], [60, 25], [50, 20], [45, 35, 30], [70, 40], [25, 25], [90, 50], [40, 24], [55, 45], [30, 30, 30]]) {
  cases.push({ id: `C${String(++n).padStart(2, "0")}`, group: "multiple", multiple: m, text: `Multiple disabilities. Individually assessed: ${m.map((v) => v + "%").join(", ")}.` });
}

writeFileSync(new URL("./cases.json", import.meta.url), JSON.stringify(cases, null, 2) + "\n");
console.log(`wrote ${cases.length} cases`);
