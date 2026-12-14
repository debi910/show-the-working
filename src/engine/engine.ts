import {
  C,
  Cite,
  EXTRAS,
  GRADE_FRACTION,
  LOWER_ROM_WEIGHT,
  MRC_LOSS,
  PREHENSION,
  SENSATION_DIGIT,
  UPPER_ROM_WEIGHT,
} from "./rules";

// ---------- inputs ----------

export type Grade = keyof typeof GRADE_FRACTION;
/** A joint's ROM finding: either a severity grade (gives a legal range) or a measured % loss (exact). */
export type RomFinding = { grade: Grade } | { lossPct: number };
export type Mrc = 0 | 1 | 2 | 3 | 4 | 5;
export type SensationFinding = "intact" | "partial" | "complete" | { lossPct: number };

export interface Extras {
  deformity?: keyof typeof EXTRAS.deformity;
  pain?: keyof typeof EXTRAS.pain;
  sensationLoss?: "none" | "partial" | "complete";
  complications?: keyof typeof EXTRAS.complications;
}

export interface UpperInput {
  limb: "upper";
  rom: Partial<Record<keyof typeof UPPER_ROM_WEIGHT, RomFinding>>;
  /** MRC grades of the muscle groups around each joint (mean is taken per joint). */
  strength: Partial<Record<keyof typeof UPPER_ROM_WEIGHT, Mrc[]>>;
  /** % loss (0-100) in each of the ten coordinated activities of Form A. Missing = 0. */
  coordination: number[];
  prehension: {
    oppositionFingersLost: number; // 0-4
    lateralPinchLost: boolean;
    cylindricalLargeLost: boolean;
    cylindricalSmallLost: boolean;
    sphericalLargeLost: boolean;
    sphericalSmallLost: boolean;
    hookLost: boolean;
  };
  handSensation: Partial<Record<keyof typeof SENSATION_DIGIT, SensationFinding>>;
  gripLossPct: number;
  pinchLossPct: number;
  dominantSide: boolean;
  onset: "acquired" | "congenital";
  onlyLesserFingers: boolean; // condition involves only middle, ring or little finger
  shorteningInches: number;
  extras: Extras;
}

export interface LowerInput {
  limb: "lower";
  rom: Partial<Record<keyof typeof LOWER_ROM_WEIGHT, RomFinding>>;
  strength: Partial<Record<keyof typeof LOWER_ROM_WEIGHT, Mrc[]>>;
  /** % loss (0-100) in each of the ten stability activities of Form B. Missing = 0. */
  stability: number[];
  shorteningInches: number;
  extras: Extras;
}

export type LimbInput = UpperInput | LowerInput;

// ---------- evaluation machinery ----------

export type Pick = "lo" | "hi" | "mid";
export const LOWER_MERGE_OPTIONS = ["combine", "sum"] as const;
export type LowerMerge = (typeof LOWER_MERGE_OPTIONS)[number];

export interface Mode {
  pick: Pick;
  overrides?: Record<string, Pick>;
  lowerMerge?: LowerMerge;
}

export interface Discretion {
  id: string;
  label: string;
  lo: number;
  hi: number;
  cite: Cite;
}

export interface Step {
  id: string;
  label: string;
  value: number;
  formula: string;
  cite: Cite;
}

class Ctx {
  steps: Step[] = [];
  discretions: Discretion[] = [];
  constructor(public mode: Mode) {}
  choose(id: string, label: string, lo: number, hi: number, cite: Cite): number {
    if (hi < lo) [lo, hi] = [hi, lo];
    if (hi > lo) this.discretions.push({ id, label, lo, hi, cite });
    const p = this.mode.overrides?.[id] ?? this.mode.pick;
    return p === "lo" ? lo : p === "hi" ? hi : (lo + hi) / 2;
  }
  step(id: string, label: string, value: number, formula: string, cite: Cite): number {
    this.steps.push({ id, label, value, formula, cite });
    return value;
  }
}

/** Combining formula a + b(base - a)/base, folded over many values. It equals base*(1 - prod(1 - x/base)), so order does not matter. */
export function combine(values: number[], base: number): number {
  const vs = values.filter((v) => v > 0);
  return base * (1 - vs.reduce((acc, v) => acc * (1 - Math.min(v, base) / base), 1));
}

const r2 = (x: number) => Math.round(x * 100) / 100;

function romValue(ctx: Ctx, joint: string, weight: number, f: RomFinding | undefined, cite: Cite): number {
  if (!f) return 0;
  if ("lossPct" in f) return (weight * clampPct(f.lossPct)) / 100;
  const [a, b] = GRADE_FRACTION[f.grade];
  return ctx.choose(`rom.${joint}`, `${cap(joint)} ROM graded "${f.grade}"`, weight * a, weight * b, cite);
}

function strengthValue(grades: Mrc[] | undefined): number {
  if (!grades || grades.length === 0) return 0;
  const mean = grades.reduce<number>((s, g) => s + MRC_LOSS[g]!, 0) / grades.length;
  return mean * 0.3;
}

function activitiesValue(losses: number[]): number {
  return losses.slice(0, 10).reduce((s, l) => s + (9 * clampPct(l)) / 100, 0);
}

function extrasValue(ctx: Ctx, e: Extras, upper: boolean, cite: Cite): number {
  let v = EXTRAS.deformity[e.deformity ?? "none"] + EXTRAS.pain[e.pain ?? "none"] + EXTRAS.complications[e.complications ?? "none"];
  const s = e.sensationLoss ?? "none";
  if (s === "complete") v += 9;
  if (s === "partial") {
    // Upper limb: "Partial Loss - up to 6%"; lower limb: "Partial Loss - 6%".
    v += upper ? ctx.choose("extras.sensation", 'Partial sensation loss ("up to 6%")', 0, 6, cite) : 6;
  }
  return Math.min(10, v);
}

function shorteningValue(ctx: Ctx, inches: number, upper: boolean, cite: Cite): number {
  // Upper: first 1" nil, each 1" beyond 2%. Lower: first 1/2" nil, every 1/2" beyond 4%.
  const unit = upper ? 1 : 0.5;
  const per = upper ? 2 : 4;
  const beyond = Math.max(0, inches - unit) / unit;
  // Whole units only (low) vs pro rata for a part unit (high): the Gazette does not say.
  const lo = Math.floor(beyond + 1e-9) * per;
  const hi = beyond * per;
  return ctx.choose("shortening", `Shortening of ${inches}" (part-units not defined)`, lo, hi, cite);
}

function evalUpper(ctx: Ctx, x: UpperInput): number {
  const romParts = (Object.keys(UPPER_ROM_WEIGHT) as (keyof typeof UPPER_ROM_WEIGHT)[]).map((j) =>
    romValue(ctx, j, UPPER_ROM_WEIGHT[j], x.rom[j], C.armRom),
  );
  const rom = ctx.step("arm.rom", "Arm: loss of range of motion", Math.min(90, sum(romParts)), "sum of joints (cap 90)", C.armRom);
  const str = ctx.step(
    "arm.strength",
    "Arm: loss of muscle strength",
    Math.min(90, sum((Object.keys(UPPER_ROM_WEIGHT) as (keyof typeof UPPER_ROM_WEIGHT)[]).map((j) => strengthValue(x.strength[j])))),
    "per joint: mean MRC loss% x 0.30, then added (cap 90)",
    C.armStrength,
  );
  const coord = ctx.step("arm.coord", "Arm: coordinated activities (Form A)", activitiesValue(x.coordination), "9% x loss in each of 10 activities", C.armCoord);
  const arm = ctx.step("arm", "Arm component", combine([rom, str, coord], 90), "a + b(90-a)/90 over ROM, strength, coordination", C.armCombine);

  const p = x.prehension;
  const preh = ctx.step(
    "hand.prehension",
    "Hand: loss of prehension",
    Math.min(4, Math.max(0, p.oppositionFingersLost)) * PREHENSION.oppositionPerFinger +
      (p.lateralPinchLost ? PREHENSION.lateralPinch : 0) +
      (p.cylindricalLargeLost ? PREHENSION.cylindricalLarge : 0) +
      (p.cylindricalSmallLost ? PREHENSION.cylindricalSmall : 0) +
      (p.sphericalLargeLost ? PREHENSION.sphericalLarge : 0) +
      (p.sphericalSmallLost ? PREHENSION.sphericalSmall : 0) +
      (p.hookLost ? PREHENSION.hook : 0),
    "opposition 2/finger + pinch 5 + cylindrical 3+3 + spherical 3+3 + hook 5",
    C.prehension,
  );
  const sens = ctx.step(
    "hand.sensation",
    "Hand: loss of sensation",
    sum(
      (Object.keys(SENSATION_DIGIT) as (keyof typeof SENSATION_DIGIT)[]).map((d) => {
        const f = x.handSensation[d] ?? "intact";
        const w = SENSATION_DIGIT[d];
        if (f === "intact") return 0;
        if (f === "complete") return w;
        if (f === "partial") return ctx.choose(`sens.${d}`, `${cap(d)} sensation "partial" (no % recorded)`, 0, w, C.handSensation);
        return (w * clampPct(f.lossPct)) / 100;
      }),
    ),
    "thumb 9, index 6, middle 5, ring 5, little 5 (partial by %)",
    C.handSensation,
  );
  const hstr = ctx.step("hand.strength", "Hand: loss of strength", (20 * clampPct(x.gripLossPct)) / 100 + (10 * clampPct(x.pinchLossPct)) / 100, "grip 20 x loss + pinch 10 x loss", C.handStrength);
  const hand = ctx.step("hand", "Hand component", Math.min(90, preh + sens + hstr), "prehension + sensation + strength", C.handCombine);

  const ext = ctx.step("extremity", "Upper extremity (arm combined with hand)", combine([arm, hand], 90), "a + b(90-a)/90", C.extremityCombine);
  const dom =
    x.dominantSide && x.onset === "acquired" && ext > 0 ? (x.onlyLesserFingers ? 5 : 10) : 0;
  ctx.step(
    "dominance",
    "Dominant-arm weightage",
    dom,
    x.dominantSide ? (x.onset === "acquired" ? (x.onlyLesserFingers ? "acquired, lesser fingers only: +5" : "acquired: +10") : "congenital: +0") : "non-dominant side: +0",
    C.dominance,
  );
  const sh = ctx.step("shortening", "Shortening", shorteningValue(ctx, x.shorteningInches, true, C.upperShortening), "first 1\" nil, each 1\" beyond: 2%", C.upperShortening);
  const ex = ctx.step("extras", "Additional weightage (capped at 10)", extrasValue(ctx, x.extras, true, C.upperExtras), "deformity + pain + sensation + complications, max 10", C.upperExtras);
  return ext + dom + sh + ex;
}

function evalLower(ctx: Ctx, x: LowerInput): number {
  const joints = Object.keys(LOWER_ROM_WEIGHT) as (keyof typeof LOWER_ROM_WEIGHT)[];
  const rom = ctx.step("leg.rom", "Leg: loss of range of motion", Math.min(90, sum(joints.map((j) => romValue(ctx, j, LOWER_ROM_WEIGHT[j], x.rom[j], C.lowerRom)))), "sum of joints (cap 90)", C.lowerRom);
  const str = ctx.step("leg.strength", "Leg: loss of muscle strength", Math.min(90, sum(joints.map((j) => strengthValue(x.strength[j])))), "per joint: mean MRC loss% x 0.30, then added (cap 90)", C.lowerStrength);
  const mob = ctx.step("mobility", "Mobility component", combine([rom, str], 90), "a + b(90-a)/90", C.mobilityCombine);
  const stab = ctx.step("stability", "Stability component (Form B)", activitiesValue(x.stability), "9% x loss in each of 10 activities", C.stability);
  const merge = ctx.mode.lowerMerge ?? "combine";
  // Reading A follows the combining formula used for every other merge in Section A; reading B adds them.
  const merged = merge === "combine" ? combine([mob, stab], 90) : Math.min(90, mob + stab);
  ctx.step(
    "leg",
    "Lower extremity (mobility merged with stability)",
    merged,
    merge === "combine" ? "reading A: a + b(90-a)/90" : "reading B: added, cap 90",
    C.lowerMergeGap,
  );
  const sh = ctx.step("shortening", "Shortening", shorteningValue(ctx, x.shorteningInches, false, C.lowerExtras), "first 1/2\" nil, every 1/2\" beyond: 4%", C.lowerExtras);
  const ex = ctx.step("extras", "Extra points (capped at 10, excl. shortening)", extrasValue(ctx, x.extras, false, C.lowerExtras), "deformity + pain + sensation + complications, max 10", C.lowerExtras);
  return merged + sh + ex;
}

export interface Run {
  exact: number; // before rounding, after 100 cap
  steps: Step[];
  discretions: Discretion[];
}

export function run(x: LimbInput, mode: Mode): Run {
  const ctx = new Ctx(mode);
  const raw = x.limb === "upper" ? evalUpper(ctx, x) : evalLower(ctx, x);
  const exact = Math.min(100, raw);
  ctx.step("total", "Total (cap 100)", exact, "sum of the above, capped at 100", C.extremityCap);
  return { exact, steps: ctx.steps.map((s) => ({ ...s, value: r2(s.value) })), discretions: ctx.discretions };
}

// ---------- audit ----------

export interface DecidingFinding {
  id: string;
  label: string;
  /** Totals (whole numbers) with this one finding at its low and high reading, all else at mid. */
  lo: number;
  hi: number;
  crosses40: boolean;
  cite: Cite;
}

export interface Audit {
  /** Lowest and highest whole-number result the rules allow for these findings. */
  range: { lo: number; hi: number };
  /** Our middle reading, rounded half up. */
  mid: number;
  midExact: number;
  loExact: number;
  hiExact: number;
  steps: { mid: Step[]; lo: Step[]; hi: Step[] };
  discretions: Discretion[];
  deciding: DecidingFinding[];
  benchmark: "always" | "never" | "depends";
  lowerMergeReadings?: Record<LowerMerge, { lo: number; hi: number }>;
  boardCheck?: { figure: number; verdict: "inside" | "below" | "above" }[];
}

const roundHalfUp = (x: number) => Math.floor(x + 0.5 + 1e-9);

/** Just the legal range (cheap: 2 or 4 runs). Used by the figure explainer's search. */
export function legalRange(x: LimbInput): { lo: number; hi: number } {
  const merges: LowerMerge[] = x.limb === "lower" ? [...LOWER_MERGE_OPTIONS] : ["combine"];
  let lo = Infinity;
  let hi = -Infinity;
  for (const m of merges) {
    lo = Math.min(lo, run(x, { pick: "lo", lowerMerge: m }).exact);
    hi = Math.max(hi, run(x, { pick: "hi", lowerMerge: m }).exact);
  }
  return { lo: Math.floor(lo + 1e-9), hi: Math.ceil(hi - 1e-9) };
}

export function audit(x: LimbInput, boardFigures: number[] = []): Audit {
  const merges: LowerMerge[] = x.limb === "lower" ? [...LOWER_MERGE_OPTIONS] : ["combine"];
  let loRun: Run | undefined;
  let hiRun: Run | undefined;
  const readings = {} as Record<LowerMerge, { lo: number; hi: number }>;
  for (const m of merges) {
    const l = run(x, { pick: "lo", lowerMerge: m });
    const h = run(x, { pick: "hi", lowerMerge: m });
    readings[m] = { lo: Math.floor(l.exact + 1e-9), hi: Math.ceil(h.exact - 1e-9) };
    if (!loRun || l.exact < loRun.exact) loRun = l;
    if (!hiRun || h.exact > hiRun.exact) hiRun = h;
  }
  const midRun = run(x, { pick: "mid", lowerMerge: "combine" });
  // Whole-number rule (1.1(g)) does not say round vs truncate, so the range uses floor of the low end and ceil of the high end.
  const range = { lo: Math.floor(loRun!.exact + 1e-9), hi: Math.ceil(hiRun!.exact - 1e-9) };

  const deciding: DecidingFinding[] = [];
  for (const d of midRun.discretions) {
    const lo = roundHalfUp(run(x, { pick: "mid", overrides: { [d.id]: "lo" }, lowerMerge: "combine" }).exact);
    const hi = roundHalfUp(run(x, { pick: "mid", overrides: { [d.id]: "hi" }, lowerMerge: "combine" }).exact);
    deciding.push({ id: d.id, label: d.label, lo, hi, crosses40: lo < 40 && hi >= 40, cite: d.cite });
  }
  if (x.limb === "upper") {
    const flipped: UpperInput = { ...x, onset: x.onset === "acquired" ? "congenital" : "acquired" };
    const a = roundHalfUp(run(x, { pick: "mid" }).exact);
    const b = roundHalfUp(run(flipped, { pick: "mid" }).exact);
    if (x.dominantSide && a !== b) {
      deciding.push({
        id: "onset",
        label: `Onset recorded as "${x.onset}" (flip to "${flipped.onset}")`,
        lo: Math.min(a, b),
        hi: Math.max(a, b),
        crosses40: Math.min(a, b) < 40 && Math.max(a, b) >= 40,
        cite: C.dominance,
      });
    }
  } else {
    const vals = LOWER_MERGE_OPTIONS.map((m) => roundHalfUp(run(x, { pick: "mid", lowerMerge: m }).exact));
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    if (hi > lo) deciding.push({ id: "lowerMerge", label: "How mobility and stability are merged (Gazette is silent)", lo, hi, crosses40: lo < 40 && hi >= 40, cite: C.lowerMergeGap });
  }
  deciding.sort((p, q) => Number(q.crosses40) - Number(p.crosses40) || q.hi - q.lo - (p.hi - p.lo));

  return {
    range,
    mid: roundHalfUp(midRun.exact),
    midExact: r2(midRun.exact),
    loExact: r2(loRun!.exact),
    hiExact: r2(hiRun!.exact),
    steps: { mid: midRun.steps, lo: loRun!.steps, hi: hiRun!.steps },
    discretions: midRun.discretions,
    deciding,
    benchmark: range.lo >= 40 ? "always" : range.hi < 40 ? "never" : "depends",
    lowerMergeReadings: x.limb === "lower" ? readings : undefined,
    boardCheck: boardFigures.map((f) => ({ figure: f, verdict: f < range.lo ? "below" : f > range.hi ? "above" : "inside" })),
  };
}

// ---------- multiple disabilities ----------

/**
 * Multiple disabilities: only conditions of 25% or more count; higher and lower combined with
 * a + b(100 - a)/100, capped at 100. Example reported for the 18 Nov 2026 rules: 40% + 30% = 58%.
 * Source: Gazette S.O. 6289(E) section "Multiple Disorder" (page reference to be pinned),
 * as reported by Business Standard, 20 Nov 2026.
 */
export function combineMultiple(percentages: number[]): { counted: number[]; ignored: number[]; exact: number; whole: number } {
  const counted = percentages.filter((p) => p >= 25).sort((a, b) => b - a);
  const ignored = percentages.filter((p) => p < 25);
  const exact = Math.min(100, combine(counted, 100));
  return { counted, ignored, exact: r2(exact), whole: roundHalfUp(exact) };
}

// ---------- helpers ----------

function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}
function clampPct(x: number): number {
  return Math.max(0, Math.min(100, Number.isFinite(x) ? x : 0));
}
function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const emptyUpper = (): UpperInput => ({
  limb: "upper",
  rom: {},
  strength: {},
  coordination: [],
  prehension: {
    oppositionFingersLost: 0,
    lateralPinchLost: false,
    cylindricalLargeLost: false,
    cylindricalSmallLost: false,
    sphericalLargeLost: false,
    sphericalSmallLost: false,
    hookLost: false,
  },
  handSensation: {},
  gripLossPct: 0,
  pinchLossPct: 0,
  dominantSide: false,
  onset: "acquired",
  onlyLesserFingers: false,
  shorteningInches: 0,
  extras: {},
});

export const emptyLower = (): LowerInput => ({ limb: "lower", rom: {}, strength: {}, stability: [], shorteningInches: 0, extras: {} });
