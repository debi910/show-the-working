// Compare two assessments of the same limb (e.g. the first board said 60%, the appeal board 32%).
// Which recorded findings differ, and how much of the gap does each one cause?
//
// The gap is split with Shapley values: each finding's share is its average effect over every order
// in which the differing findings could be switched from report 1 to report 2. Shares add up exactly
// to the gap and do not depend on the order we look at them. Interactions (the combining formula is
// not additive) are shared out fairly instead of being credited to whichever finding comes first.

import { legalRange, run, type LimbInput } from "./engine";

export interface Share {
  field: string;
  label: string;
  from: string;
  to: string;
  points: number; // Shapley share of the gap, in percentage points (exact, before rounding)
}

export interface Comparison {
  a: { exact: number; whole: number; range: { lo: number; hi: number } };
  b: { exact: number; whole: number; range: { lo: number; hi: number } };
  gapExact: number;
  gapWhole: number;
  shares: Share[]; // sorted by size of effect
  rounding: number; // part of the whole-number gap that comes only from rounding each total
  exactShapley: boolean; // false if too many fields differ and the shares were estimated by sampling
  rangesOverlap: boolean;
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const roundHalfUp = (x: number) => Math.floor(x + 0.5 + 1e-9);
const r2 = (x: number) => Math.round(x * 100) / 100;

type Field = { key: string; label: string; get: (x: LimbInput) => unknown; set: (x: LimbInput, v: unknown) => void; show: (v: unknown) => string };

const path = (key: string, label: string, show: (v: unknown) => string = (v) => (v === undefined ? "—" : JSON.stringify(v))): Field => {
  const parts = key.split(".");
  return {
    key,
    label,
    show,
    get: (x) => parts.reduce<unknown>((o, p) => (o as Record<string, unknown> | undefined)?.[p], x),
    set: (x, v) => {
      let o = x as unknown as Record<string, unknown>;
      for (const p of parts.slice(0, -1)) o = (o[p] ??= {}) as Record<string, unknown>;
      const last = parts[parts.length - 1]!;
      if (v === undefined) delete o[last];
      else o[last] = clone(v);
    },
  };
};

const rom = (v: unknown) => (!v ? "none" : "grade" in (v as object) ? (v as { grade: string }).grade : `${(v as { lossPct: number }).lossPct}% loss`);
const mrc = (v: unknown) => (!v || !(v as number[]).length ? "normal" : `MRC ${(v as number[]).join(", ")}`);
const acts = (v: unknown) => {
  const a = ((v as number[]) ?? []).map((n) => n || 0);
  const used = a.filter((n) => n > 0);
  return used.length ? used.map((n) => `${n}%`).join(", ") : "no loss";
};
const pct = (v: unknown) => `${(v as number) || 0}%`;
const plain = (v: unknown) => (v === undefined || v === "" ? "none" : String(v));
const yes = (v: unknown) => (v ? "yes" : "no");

function fields(limb: "upper" | "lower"): Field[] {
  const extras = ["deformity", "pain", "sensationLoss", "complications"].map((k) => path(`extras.${k}`, `Extra: ${k === "sensationLoss" ? "sensation loss" : k}`, plain));
  if (limb === "lower")
    return [
      ...["hip", "knee", "ankle"].map((j) => path(`rom.${j}`, `${j[0]!.toUpperCase()}${j.slice(1)} range of movement`, rom)),
      ...["hip", "knee", "ankle"].map((j) => path(`strength.${j}`, `${j[0]!.toUpperCase()}${j.slice(1)} muscle strength`, mrc)),
      path("stability", "Stability (Form B activities)", acts),
      path("shorteningInches", "Shortening", (v) => `${(v as number) || 0}"`),
      ...extras,
    ];
  return [
    ...["shoulder", "elbow", "wrist", "hand"].map((j) => path(`rom.${j}`, `${j[0]!.toUpperCase()}${j.slice(1)} range of movement`, rom)),
    ...["shoulder", "elbow", "wrist", "hand"].map((j) => path(`strength.${j}`, `${j[0]!.toUpperCase()}${j.slice(1)} muscle strength`, mrc)),
    path("coordination", "Coordination (Form A activities)", acts),
    path("prehension", "Grips lost (prehension)", (v) => {
      const p = v as Record<string, number | boolean>;
      const lost = Object.entries(p).filter(([k, x]) => k !== "oppositionFingersLost" && x).map(([k]) => k.replace(/Lost$/, ""));
      const opp = (p.oppositionFingersLost as number) || 0;
      return [opp ? `${opp} finger(s) cannot oppose` : "", ...lost].filter(Boolean).join(", ") || "none";
    }),
    path("handSensation", "Finger sensation", (v) => {
      const e = Object.entries((v as Record<string, unknown>) ?? {});
      return e.length ? e.map(([d, f]) => `${d} ${typeof f === "string" ? f : `${(f as { lossPct: number }).lossPct}%`}`).join(", ") : "intact";
    }),
    path("gripLossPct", "Grip strength loss", pct),
    path("pinchLossPct", "Pinch strength loss", pct),
    path("dominantSide", "Dominant arm", yes),
    path("onset", "Onset", plain),
    path("onlyLesserFingers", "Only middle, ring or little finger", yes),
    path("shorteningInches", "Shortening", (v) => `${(v as number) || 0}"`),
    ...extras,
  ];
}

const norm = (v: unknown) => JSON.stringify(v ?? null, (_k, x) => (x === 0 || x === false || x === "none" || (Array.isArray(x) && x.every((n) => !n)) ? null : x));

/** Middle reading, exact (the same value the audit's "middle reading" uses before rounding). */
const mid = (x: LimbInput) => run(x, { pick: "mid", lowerMerge: "combine" }).exact;

// exactUpTo: largest number of differing findings solved exactly; above it, random orders are sampled.
export function compareAssessments(a: LimbInput, b: LimbInput, samples = 4000, exactUpTo = 12): Comparison {
  if (a.limb !== b.limb) throw new Error("Both reports must be for the same kind of limb.");
  const diff = fields(a.limb).filter((f) => norm(f.get(a)) !== norm(f.get(b)));
  const n = diff.length;
  const cache = new Map<number, number>();
  const value = (mask: number) => {
    if (!cache.has(mask)) {
      const y = clone(a);
      diff.forEach((f, i) => mask & (1 << i) && f.set(y, f.get(b)));
      cache.set(mask, mid(y));
    }
    return cache.get(mask)!;
  };

  const share = new Array<number>(n).fill(0);
  const exact = n <= exactUpTo;
  if (exact) {
    // Shapley: phi_i = sum over subsets S without i of |S|!(n-|S|-1)!/n! * (v(S+i) - v(S))
    const fact = [1];
    for (let k = 1; k <= n; k++) fact[k] = fact[k - 1]! * k;
    for (let mask = 0; mask < 1 << n; mask++) {
      const s = popcount(mask);
      for (let i = 0; i < n; i++) {
        if (mask & (1 << i)) continue;
        share[i]! += ((fact[s]! * fact[n - s - 1]!) / fact[n]!) * (value(mask | (1 << i)) - value(mask));
      }
    }
  } else {
    // Many differing findings: average marginal effects over random orders (seeded, repeatable).
    let seed = 20261118;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    for (let t = 0; t < samples; t++) {
      // Fisher-Yates: every order equally likely (sorting with a random comparator is biased)
      const order = [...Array(n).keys()];
      for (let k = n - 1; k > 0; k--) {
        const j = Math.floor(rnd() * (k + 1));
        [order[k], order[j]] = [order[j]!, order[k]!];
      }
      let mask = 0;
      for (const i of order) {
        const before = value(mask);
        mask |= 1 << i;
        share[i]! += (value(mask) - before) / samples;
      }
    }
  }

  const ea = mid(a);
  const eb = mid(b);
  const wa = roundHalfUp(Math.min(100, ea));
  const wb = roundHalfUp(Math.min(100, eb));
  const ra = legalRange(a);
  const rb = legalRange(b);
  return {
    a: { exact: r2(ea), whole: wa, range: ra },
    b: { exact: r2(eb), whole: wb, range: rb },
    gapExact: r2(eb - ea),
    gapWhole: wb - wa,
    shares: diff
      .map((f, i) => ({ field: f.key, label: f.label, from: f.show(f.get(a)), to: f.show(f.get(b)), points: r2(share[i]!) }))
      .sort((p, q) => Math.abs(q.points) - Math.abs(p.points)),
    rounding: r2(wb - wa - (eb - ea)),
    exactShapley: exact,
    rangesOverlap: ra.lo <= rb.hi && rb.lo <= ra.hi,
  };
}

function popcount(m: number) {
  let c = 0;
  for (; m; m &= m - 1) c++;
  return c;
}
