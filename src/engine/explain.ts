// "Explain this figure": a board or certificate gives a percentage that is outside the legal range
// for the recorded findings. Which smallest set of changes to the findings would make that figure
// lawful? This is a search over findings, not a guess: every candidate is re-scored by the same engine.
//
// The answer is a list of hypotheses ("32% is reachable only if onset was recorded as congenital
// AND shoulder was graded mild"). It never says which hypothesis is true; that is a question for the board.

import { EXTRAS, LOWER_ROM_WEIGHT, SENSATION_DIGIT, UPPER_ROM_WEIGHT } from "./rules";
import { legalRange, type Extras, type LimbInput, type LowerInput, type Mrc, type RomFinding, type UpperInput } from "./engine";

export interface Edit {
  field: string; // one field changes at most once per hypothesis
  label: string;
  cost: number; // steps of change (one grade step, one MRC grade, 25 points of an activity, ...)
  apply: (x: LimbInput) => void;
}

export interface Hypothesis {
  edits: { field: string; label: string }[];
  cost: number;
  range: { lo: number; hi: number };
}

export interface Explanation {
  figure: number;
  original: { lo: number; hi: number };
  status: "inside" | "explained" | "not-found";
  hypotheses: Hypothesis[];
  searched: number; // findings sets scored
  maxEdits: number;
}

const GRADES = ["none", "mild", "moderate", "severe"] as const;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const romText = (f: RomFinding | undefined) => (!f ? "none" : "grade" in f ? f.grade : `${f.lossPct}% loss`);

function romEdits(rom: Partial<Record<string, RomFinding>>, joints: string[]): Edit[] {
  const out: Edit[] = [];
  for (const j of joints) {
    const f = rom[j];
    if (f && "lossPct" in f) {
      for (const d of [-20, -10, 10, 20]) {
        const v = Math.max(0, Math.min(100, f.lossPct + d));
        if (v === f.lossPct) continue;
        out.push({ field: `rom.${j}`, label: `${cap(j)} ROM: ${f.lossPct}% → ${v}% loss`, cost: Math.abs(d) / 10, apply: (x) => ((x.rom as Record<string, RomFinding>)[j] = { lossPct: v }) });
      }
      continue;
    }
    const cur = f ? GRADES.indexOf(f.grade) : 0;
    GRADES.forEach((g, i) => {
      if (i === cur) return;
      out.push({
        field: `rom.${j}`,
        label: `${cap(j)} ROM: ${romText(f)} → ${g}`,
        cost: Math.abs(i - cur),
        apply: (x) => {
          const r = x.rom as Record<string, RomFinding | undefined>;
          if (g === "none") delete r[j];
          else r[j] = { grade: g };
        },
      });
    });
  }
  return out;
}

function strengthEdits(strength: Partial<Record<string, Mrc[]>>, joints: string[]): Edit[] {
  const out: Edit[] = [];
  for (const j of joints) {
    const g = strength[j];
    const set = (v: Mrc[] | undefined) => (x: LimbInput) => {
      const s = x.strength as Record<string, Mrc[] | undefined>;
      if (v) s[j] = v;
      else delete s[j];
    };
    if (!g || g.length === 0) {
      out.push({ field: `mrc.${j}`, label: `${cap(j)} strength: normal → MRC 4`, cost: 1, apply: set([4]) });
      out.push({ field: `mrc.${j}`, label: `${cap(j)} strength: normal → MRC 3`, cost: 2, apply: set([3]) });
      continue;
    }
    for (const d of [-1, 1]) {
      const v = g.map((m) => Math.max(0, Math.min(5, m + d)) as Mrc);
      if (v.every((m, i) => m === g[i])) continue;
      const allNormal = v.every((m) => m === 5);
      out.push({ field: `mrc.${j}`, label: `${cap(j)} strength: MRC ${g.join(", ")} → ${allNormal ? "normal" : v.join(", ")}`, cost: 1, apply: set(allNormal ? undefined : v) });
    }
  }
  return out;
}

function activityEdits(key: "coordination" | "stability", vals: number[], form: string): Edit[] {
  const out: Edit[] = [];
  const get = (x: LimbInput) => (key === "coordination" ? (x as UpperInput).coordination : (x as LowerInput).stability);
  for (let i = 0; i < 10; i++) {
    const v = vals[i] ?? 0;
    if (v === 0) continue;
    for (const d of [-25, 25]) {
      const nv = Math.max(0, Math.min(100, v + d));
      if (nv === v) continue;
      out.push({ field: `${key}.${i}`, label: `${form} activity ${i + 1}: ${v}% → ${nv}% loss`, cost: 1, apply: (x) => void (get(x)[i] = nv) });
    }
  }
  const free = Array.from({ length: 10 }, (_, i) => i).find((i) => !(vals[i] ?? 0));
  if (free !== undefined)
    for (const nv of [25, 50])
      out.push({ field: `${key}.${free}`, label: `${form}: one more activity at ${nv}% loss`, cost: nv / 25, apply: (x) => void (get(x)[free] = nv) });
  return out;
}

function levelEdits<K extends keyof Extras>(e: Extras, k: K, levels: readonly string[], name: string): Edit[] {
  const cur = levels.indexOf((e[k] as string | undefined) ?? "none");
  return [-1, 1]
    .map((d) => cur + d)
    .filter((i) => i >= 0 && i < levels.length)
    .map((i) => ({ field: `ex.${String(k)}`, label: `${name}: ${levels[cur]} → ${levels[i]}`, cost: 1, apply: (x: LimbInput) => void ((x.extras as Record<string, string>)[k as string] = levels[i]!) }));
}

function numberEdits(field: string, name: string, cur: number, steps: number[], unit: string, set: (x: LimbInput, v: number) => void, max = 100): Edit[] {
  return steps
    .map((d, n) => ({ d, n }))
    .map(({ d }) => ({ d, v: Math.max(0, Math.min(max, +(cur + d).toFixed(2))) }))
    .filter(({ v }) => v !== cur)
    .map(({ d, v }) => ({ field, label: `${name}: ${cur}${unit} → ${v}${unit}`, cost: Math.ceil(Math.abs(d) / Math.min(...steps.map(Math.abs))), apply: (x: LimbInput) => set(x, v) }));
}

export function candidateEdits(x: LimbInput): Edit[] {
  const e: Edit[] = [];
  const joints = Object.keys(x.limb === "upper" ? UPPER_ROM_WEIGHT : LOWER_ROM_WEIGHT);
  e.push(...romEdits(x.rom as Partial<Record<string, RomFinding>>, joints));
  e.push(...strengthEdits(x.strength as Partial<Record<string, Mrc[]>>, joints));
  e.push(...levelEdits(x.extras, "deformity", Object.keys(EXTRAS.deformity), "Deformity"));
  e.push(...levelEdits(x.extras, "pain", Object.keys(EXTRAS.pain), "Pain"));
  e.push(...levelEdits(x.extras, "sensationLoss", ["none", "partial", "complete"], "Sensation loss (extra)"));
  e.push(...levelEdits(x.extras, "complications", Object.keys(EXTRAS.complications), "Complications"));
  if (x.limb === "upper") {
    e.push(...activityEdits("coordination", x.coordination, "Form A"));
    e.push(...numberEdits("grip", "Grip strength loss", x.gripLossPct, [-20, -10, 10, 20], "%", (y, v) => ((y as UpperInput).gripLossPct = v)));
    e.push(...numberEdits("pinch", "Pinch strength loss", x.pinchLossPct, [-20, -10, 10, 20], "%", (y, v) => ((y as UpperInput).pinchLossPct = v)));
    e.push(...numberEdits("short", "Shortening", x.shorteningInches, [-1, 1], '"', (y, v) => (y.shorteningInches = v), 20));
    e.push({ field: "dominant", label: x.dominantSide ? "Side: dominant → non-dominant" : "Side: non-dominant → dominant", cost: 1, apply: (y) => void ((y as UpperInput).dominantSide = !x.dominantSide) });
    if (x.dominantSide) {
      const to = x.onset === "acquired" ? "congenital" : "acquired";
      e.push({ field: "onset", label: `Onset: ${x.onset} → ${to}`, cost: 1, apply: (y) => void ((y as UpperInput).onset = to) });
    }
    const p = x.prehension;
    e.push(...numberEdits("pre.opp", "Fingers that cannot oppose", p.oppositionFingersLost, [-1, 1], "", (y, v) => ((y as UpperInput).prehension.oppositionFingersLost = v), 4));
    const flags = { lateralPinchLost: "Lateral pinch", hookLost: "Hook grip", cylindricalLargeLost: "Cylindrical grip (large)", cylindricalSmallLost: "Cylindrical grip (small)", sphericalLargeLost: "Spherical grip (large)", sphericalSmallLost: "Spherical grip (small)" } as const;
    for (const [k, name] of Object.entries(flags) as [keyof typeof flags, string][])
      e.push({ field: `pre.${k}`, label: `${name}: ${p[k] ? "lost → kept" : "kept → lost"}`, cost: 1, apply: (y) => void ((y as UpperInput).prehension[k] = !p[k]) });
    const states = ["intact", "partial", "complete"] as const;
    for (const d of Object.keys(SENSATION_DIGIT) as (keyof typeof SENSATION_DIGIT)[]) {
      const f = x.handSensation[d] ?? "intact";
      if (typeof f !== "string") continue;
      const cur = states.indexOf(f);
      for (const i of [cur - 1, cur + 1].filter((i) => i >= 0 && i < states.length))
        e.push({
          field: `sens.${d}`,
          label: `${cap(d)} sensation: ${f} → ${states[i]}`,
          cost: 1,
          apply: (y) => {
            const hs = (y as UpperInput).handSensation;
            if (states[i] === "intact") delete hs[d];
            else hs[d] = states[i]!;
          },
        });
    }
  } else {
    e.push(...activityEdits("stability", x.stability, "Form B"));
    e.push(...numberEdits("short", "Shortening", x.shorteningInches, [-0.5, 0.5], '"', (y, v) => (y.shorteningInches = v), 20));
  }
  return e;
}

const dist = (r: { lo: number; hi: number }, f: number) => (f < r.lo ? r.lo - f : f > r.hi ? f - r.hi : 0);

/**
 * Breadth-first over 1 and 2 changes (every pair), then a beam of the closest 2-change states for a
 * 3rd change. Returns every hypothesis of the lowest total cost found (up to `limit`).
 */
export function explainFigure(x: LimbInput, figure: number, limit = 5): Explanation {
  const original = legalRange(x);
  const base = { figure, original, searched: 1, maxEdits: 3 };
  if (dist(original, figure) === 0) return { ...base, status: "inside", hypotheses: [] };

  const edits = candidateEdits(x);
  const found: Hypothesis[] = [];
  let searched = 1;
  const score = (chosen: Edit[]) => {
    const y = clone(x);
    for (const ed of chosen) ed.apply(y);
    searched++;
    return legalRange(y);
  };
  const record = (chosen: Edit[], range: { lo: number; hi: number }) =>
    found.push({ edits: chosen.map((c) => ({ field: c.field, label: c.label })), cost: chosen.reduce((s, c) => s + c.cost, 0), range });

  type State = { chosen: Edit[]; d: number };
  let frontier: State[] = [];
  for (const ed of edits) {
    const r = score([ed]);
    const d = dist(r, figure);
    if (d === 0) record([ed], r);
    frontier.push({ chosen: [ed], d });
  }
  const pairs: State[] = [];
  for (let i = 0; i < edits.length; i++)
    for (let j = i + 1; j < edits.length; j++) {
      if (edits[i]!.field === edits[j]!.field) continue;
      const chosen = [edits[i]!, edits[j]!];
      const r = score(chosen);
      const d = dist(r, figure);
      if (d === 0) record(chosen, r);
      else pairs.push({ chosen, d });
    }
  if (!found.length) {
    frontier = pairs.sort((a, b) => a.d - b.d).slice(0, 40);
    const seen = new Set<string>();
    for (const s of frontier)
      for (const ed of edits) {
        if (s.chosen.some((c) => c.field === ed.field)) continue;
        const chosen = [...s.chosen, ed];
        const key = chosen.map((c) => c.label).sort().join("|");
        if (seen.has(key)) continue;
        seen.add(key);
        const r = score(chosen);
        if (dist(r, figure) === 0) record(chosen, r);
      }
  }
  if (!found.length) return { ...base, searched, status: "not-found", hypotheses: [] };
  // Lowest total change first; among equals, fewer separate findings; then the tighter range.
  found.sort((a, b) => a.cost - b.cost || a.edits.length - b.edits.length || a.range.hi - a.range.lo - (b.range.hi - b.range.lo));
  const best = found[0]!.cost;
  const keep = found.filter((h) => h.cost <= best).slice(0, limit);
  return { ...base, searched, status: "explained", hypotheses: keep };
}
