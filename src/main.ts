import "./style.css";
import { audit, combineMultiple, emptyLower, emptyUpper, type Audit, type LimbInput, type LowerInput, type Mrc, type RomFinding, type SensationFinding, type Step, type UpperInput } from "./engine/engine";
import { C, EXTRAS, LOWER_ROM_WEIGHT, SENSATION_DIGIT, SOURCE, UPPER_ROM_WEIGHT, type Cite } from "./engine/rules";
import { explainFigure as explainRaw } from "./engine/explain";
import { sampleArm, sampleLeg, sampleMultiple, sampleReportPair } from "./samples";
import { compareAssessments } from "./engine/compare";
import summary from "../eval/results/summary.json";

// AI explains, code computes: every number on this page comes from src/engine. Nothing here calls a model.

type Kind = "upper" | "lower" | "multiple" | "compare" | "other";
const state = {
  kind: "upper" as Kind,
  upper: sampleArm(),
  lower: sampleLeg(),
  multiple: sampleMultiple().join(", "),
  board: "60, 32",
  cmp: { side: "a" as "a" | "b", a: sampleReportPair()[0] as LimbInput, b: sampleReportPair()[1] as LimbInput },
};
// Share link: the findings live after the "#", which browsers never send to the server.
const encodeState = () => "#s=" + btoa(encodeURIComponent(JSON.stringify(state))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function loadFromLink() {
  const m = location.hash.match(/^#s=([A-Za-z0-9_-]+)$/);
  if (!m) return false;
  try {
    const saved = JSON.parse(decodeURIComponent(atob(m[1]!.replace(/-/g, "+").replace(/_/g, "/"))));
    if (saved && typeof saved === "object" && ["upper", "lower", "multiple", "compare", "other"].includes(saved.kind)) {
      Object.assign(state, saved);
      return true;
    }
  } catch {
    /* a broken link just opens the default sample */
  }
  return false;
}
let touched = loadFromLink(); // keep the address short until the person changes something

/** The findings the form is editing right now. */
const cur = (): LimbInput => (state.kind === "compare" ? state.cmp[state.cmp.side] : state.kind === "lower" ? state.lower : state.upper);

const app = document.querySelector<HTMLDivElement>("#app")!;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const fmt = (n: number) => (Math.round(n * 100) / 100).toString();
const pdf = (c: Cite) => `<a class="cite" href="${SOURCE.url}#page=${c.page}" target="_blank" rel="noopener" title="${esc(c.quote)}">p.${c.page} ${esc(c.clause)}</a>`;
const nums = (s: string) =>
  s
    .split(/[^0-9.]+/)
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isFinite(n));

// ---------- form ----------

function romRow(joint: string, f: RomFinding | undefined, w: number) {
  const mode = !f ? "none" : "grade" in f ? f.grade : "measured";
  const pct = f && "lossPct" in f ? f.lossPct : "";
  const opts = ["none", "mild", "moderate", "severe", "measured"].map((o) => `<option value="${o}" ${o === mode ? "selected" : ""}>${o === "measured" ? "measured % loss" : o}</option>`).join("");
  return `<tr><td>${joint} <span class="f">/${w}</span></td>
    <td><select data-k="rom.${joint}">${opts}</select></td>
    <td><input type="number" min="0" max="100" data-k="romPct.${joint}" value="${pct}" placeholder="%" ${mode === "measured" ? "" : "disabled"}></td>
    </tr>`;
}

function strengthRows(joints: string[], s: Partial<Record<string, Mrc[]>>) {
  return joints.map((j) => `<tr><td>${j}</td><td colspan="2"><input type="text" data-k="mrc.${j}" value="${(s[j] ?? []).join(", ")}" placeholder="MRC grades, e.g. 3, 4"></td></tr>`).join("");
}

function acts(key: string, v: number[]) {
  return `<div class="acts">${Array.from({ length: 10 }, (_, i) => `<input type="number" min="0" max="100" title="Activity ${i + 1}: % loss" placeholder="A${i + 1}" data-k="${key}.${i}" value="${v[i] ?? ""}">`).join("")}</div>`;
}

function sel(key: string, opts: readonly string[], cur: string | undefined) {
  return `<select data-k="${key}">${opts.map((o) => `<option ${o === (cur ?? "none") ? "selected" : ""}>${o}</option>`).join("")}</select>`;
}

function extrasBlock(x: LimbInput) {
  const e = x.extras;
  return `<h3>Extras (capped at 10) ${pdf(x.limb === "upper" ? C.upperExtras : C.lowerExtras)}</h3>
  <table class="form">
    <tr><td>Deformity</td><td>${sel("ex.deformity", Object.keys(EXTRAS.deformity), e.deformity)}</td></tr>
    <tr><td>Pain</td><td>${sel("ex.pain", Object.keys(EXTRAS.pain), e.pain)}</td></tr>
    <tr><td>Sensation loss</td><td>${sel("ex.sensationLoss", ["none", "partial", "complete"], e.sensationLoss)}</td></tr>
    <tr><td>Complications</td><td>${sel("ex.complications", Object.keys(EXTRAS.complications), e.complications)}</td></tr>
    <tr><td>Shortening (inches)</td><td><input type="number" step="0.25" min="0" data-k="short" value="${x.shorteningInches || ""}"></td></tr>
  </table>`;
}

function sensRow(d: string, f: SensationFinding | undefined) {
  const mode = !f ? "intact" : typeof f === "string" ? f : "measured";
  const pct = f && typeof f === "object" ? f.lossPct : "";
  return `<tr><td>${d}</td><td>${sel(`sens.${d}`, ["intact", "partial", "complete", "measured"], mode)}</td>
    <td><input type="number" min="0" max="100" data-k="sensPct.${d}" value="${pct}" placeholder="%" ${mode === "measured" ? "" : "disabled"}></td></tr>`;
}

function upperForm(x: UpperInput) {
  const p = x.prehension;
  const cb = (k: keyof typeof p, label: string) => `<label><input type="checkbox" data-k="pre.${k}" ${p[k] ? "checked" : ""}> ${label}</label>`;
  return `
  <h3>Arm: range of movement ${pdf(C.armRom)}</h3>
  <table class="form">${Object.entries(UPPER_ROM_WEIGHT).map(([j, w]) => romRow(j, x.rom[j as keyof typeof UPPER_ROM_WEIGHT], w)).join("")}</table>
  <h3>Arm: muscle strength ${pdf(C.armStrength)}</h3>
  <table class="form">${strengthRows(Object.keys(UPPER_ROM_WEIGHT), x.strength)}</table>
  <h3>Arm: coordination, % loss per activity (Form A) ${pdf(C.armCoord)}</h3>
  ${acts("coord", x.coordination)}
  <p class="hint">Ten activities of Appendix II Form A, 9% each. Leave blank for no loss.</p>
  <h3>Hand: prehension ${pdf(C.prehension)}</h3>
  <div class="row"><label>Fingers that cannot oppose <input style="width:60px" type="number" min="0" max="4" data-k="pre.oppositionFingersLost" value="${p.oppositionFingersLost}"></label></div>
  <div class="row">${cb("lateralPinchLost", "lateral pinch lost")} ${cb("hookLost", "hook grip lost")}</div>
  <div class="row">${cb("cylindricalLargeLost", "cylindrical large")} ${cb("cylindricalSmallLost", "cylindrical small")}</div>
  <div class="row">${cb("sphericalLargeLost", "spherical large")} ${cb("sphericalSmallLost", "spherical small")}</div>
  <h3>Hand: sensation ${pdf(C.handSensation)}</h3>
  <table class="form">${Object.keys(SENSATION_DIGIT).map((d) => sensRow(d, x.handSensation[d as keyof typeof SENSATION_DIGIT])).join("")}</table>
  <h3>Hand: strength ${pdf(C.handStrength)}</h3>
  <table class="form">
    <tr><td>Grip strength loss %</td><td><input type="number" min="0" max="100" data-k="grip" value="${x.gripLossPct || ""}"></td></tr>
    <tr><td>Pinch strength loss %</td><td><input type="number" min="0" max="100" data-k="pinch" value="${x.pinchLossPct || ""}"></td></tr>
  </table>
  <h3>Dominance ${pdf(C.dominance)}</h3>
  <div class="row"><label><input type="checkbox" data-k="dominant" ${x.dominantSide ? "checked" : ""}> dominant arm</label>
    <label>onset ${sel("onset", ["acquired", "congenital"], x.onset)}</label></div>
  <div class="row"><label><input type="checkbox" data-k="lesser" ${x.onlyLesserFingers ? "checked" : ""}> only middle, ring or little finger involved</label></div>
  ${extrasBlock(x)}`;
}

function lowerForm(x: LowerInput) {
  return `
  <h3>Mobility: range of movement ${pdf(C.lowerRom)}</h3>
  <table class="form">${Object.entries(LOWER_ROM_WEIGHT).map(([j, w]) => romRow(j, x.rom[j as keyof typeof LOWER_ROM_WEIGHT], w)).join("")}</table>
  <h3>Mobility: muscle strength ${pdf(C.lowerStrength)}</h3>
  <table class="form">${strengthRows(Object.keys(LOWER_ROM_WEIGHT), x.strength)}</table>
  <h3>Stability, % loss per activity (Form B) ${pdf(C.stability)}</h3>
  ${acts("stab", x.stability)}
  <p class="hint">Ten activities of Appendix II Form B, 9% each. Leave blank for no loss.</p>
  ${extrasBlock(x)}`;
}

function formHtml() {
  const kinds: [Kind, string][] = [
    ["upper", "Upper limb"],
    ["lower", "Lower limb"],
    ["multiple", "Multiple disabilities"],
    ["compare", "Compare two reports"],
    ["other", "Vision, hearing, other"],
  ];
  const head = `<div class="kinds">${kinds.map(([k, l]) => `<button data-kind="${k}" class="${state.kind === k ? "on" : ""}">${l}</button>`).join("")}</div>`;
  let body = "";
  if (state.kind === "upper") body = upperForm(state.upper);
  else if (state.kind === "lower") body = lowerForm(state.lower);
  else if (state.kind === "multiple")
    body = `<h3>Each disability's percentage</h3><input type="text" data-k="multi" value="${esc(state.multiple)}" placeholder="e.g. 40, 30">
      <p class="hint">Conditions under 25% are not counted. Combined with a + b(100 − a)/100.</p>`;
  else if (state.kind === "compare") {
    const c = state.cmp;
    const limb = c.a.limb;
    body = `<p class="hint">Enter what each board recorded for the same limb. The result splits the difference between the two percentages across the findings that changed.</p>
      <div class="kinds"><button data-cmplimb="upper" class="${limb === "upper" ? "on" : ""}">Arm</button><button data-cmplimb="lower" class="${limb === "lower" ? "on" : ""}">Leg</button></div>
      <div class="kinds tabs"><button data-side="a" class="${c.side === "a" ? "on" : ""}">Report 1 (first board)</button><button data-side="b" class="${c.side === "b" ? "on" : ""}">Report 2 (later board)</button></div>
      ${limb === "upper" ? upperForm(c[c.side] as UpperInput) : lowerForm(c[c.side] as LowerInput)}`;
  } else body = `<p class="hint">Not covered.</p>`;
  const board = state.kind === "upper" || state.kind === "lower" ? `<h3>Figures you were given (optional)</h3><input type="text" data-k="board" value="${esc(state.board)}" placeholder="e.g. 60, 32"><p class="hint">Certificate or board figures to check against the legal range.</p>` : "";
  return `<div class="card"><h2>Findings</h2>${head}${body}${board}</div>`;
}

// ---------- read form back into state ----------

function readField(el: HTMLInputElement | HTMLSelectElement) {
  const k = el.dataset.k!;
  const v = el.value;
  const n = Number(v);
  const num = v === "" || !Number.isFinite(n) ? 0 : Math.max(0, n);
  const checked = el instanceof HTMLInputElement && el.type === "checkbox" ? el.checked : false;
  if (k === "board") return void (state.board = v);
  if (k === "multi") return void (state.multiple = v);
  const x = cur();
  const [a, b] = k.split(".") as [string, string | undefined];
  const rom = x.rom as Record<string, RomFinding | undefined>;
  switch (a) {
    case "rom":
      if (v === "none") delete rom[b!];
      else if (v === "measured") rom[b!] = { lossPct: 0 };
      else rom[b!] = { grade: v as "mild" };
      return true; // needs form re-render to enable the % box
    case "romPct":
      rom[b!] = { lossPct: Math.min(100, num) };
      return;
    case "mrc": {
      const g = nums(v).filter((m) => Number.isInteger(m) && m <= 5) as Mrc[];
      const s = x.strength as Record<string, Mrc[] | undefined>;
      if (g.length) s[b!] = g;
      else delete s[b!];
      return;
    }
    case "coord":
    case "stab": {
      const arr = a === "coord" ? (x as UpperInput).coordination : (x as LowerInput).stability;
      arr[Number(b)] = Math.min(100, num);
      return;
    }
    case "ex":
      (x.extras as Record<string, string>)[b!] = v;
      return;
    case "short":
      x.shorteningInches = num;
      return;
  }
  const u = x as UpperInput;
  switch (a) {
    case "pre":
      if (b === "oppositionFingersLost") u.prehension.oppositionFingersLost = Math.min(4, Math.round(num));
      else (u.prehension as Record<string, boolean | number>)[b!] = checked;
      return;
    case "sens": {
      const hs = u.handSensation as Record<string, SensationFinding | undefined>;
      if (v === "intact") delete hs[b!];
      else if (v === "measured") hs[b!] = { lossPct: 0 };
      else hs[b!] = v as "partial";
      return true;
    }
    case "sensPct":
      (u.handSensation as Record<string, SensationFinding>)[b!] = { lossPct: Math.min(100, num) };
      return;
    case "grip":
      u.gripLossPct = Math.min(100, num);
      return;
    case "pinch":
      u.pinchLossPct = Math.min(100, num);
      return;
    case "dominant":
      u.dominantSide = checked;
      return;
    case "onset":
      u.onset = v as "acquired";
      return;
    case "lesser":
      u.onlyLesserFingers = checked;
      return;
  }
}

// ---------- result ----------

function barHtml(a: Audit, board: number[]) {
  const max = Math.max(100, ...board);
  const x = (v: number) => `${(Math.min(v, max) / max) * 100}%`;
  const ticks = [0, 20, 40, 60, 80, 100].map((t) => `<span class="tick" style="left:${x(t)}">${t}</span>`).join("");
  const marks = (a.boardCheck ?? []).map((b) => `<span class="board ${b.verdict === "inside" ? "" : "out"}" style="left:${x(b.figure)}" title="Figure given: ${b.figure}% (${b.verdict} the legal range)">${b.figure}</span>`).join("");
  return `<div class="bar" role="img" aria-label="Legal range ${a.range.lo} to ${a.range.hi} percent; 40 percent benchmark line">
    <div class="track"></div>
    <div class="band" style="left:${x(a.range.lo)};width:calc(${x(a.range.hi)} - ${x(a.range.lo)})"></div>
    <div class="mid" style="left:${x(a.mid)}" title="Middle reading ${a.mid}%"></div>
    <div class="cliff" style="left:${x(40)}"><span>40% benchmark</span></div>
    ${marks}${ticks}</div>`;
}

function verdictHtml(a: Audit) {
  const txt =
    a.benchmark === "always"
      ? "At or above 40% under every reading the rules allow."
      : a.benchmark === "never"
        ? "Below 40% under every reading the rules allow."
        : "The 40% benchmark depends on how the assessor reads the rules.";
  return `<p class="verdict ${a.benchmark}">Legal range <span class="num">${a.range.lo}–${a.range.hi}%</span></p>
    <p class="sub">${txt} Middle reading <b>${a.mid}%</b> (exact ${fmt(a.midExact)}). Low end ${fmt(a.loExact)}, high end ${fmt(a.hiExact)}; whole numbers per ${pdf(C.wholeNumber)}, which does not say round or truncate, so the range uses the wider of the two.</p>`;
}

const explainCache = new Map<string, ReturnType<typeof explainRaw>>();
function explainFigure(x: LimbInput, f: number) {
  const k = JSON.stringify(x) + "|" + f;
  if (!explainCache.has(k)) {
    if (explainCache.size > 50) explainCache.clear();
    explainCache.set(k, explainRaw(x, f));
  }
  return explainCache.get(k)!;
}

function boardHtml(a: Audit, x: LimbInput) {
  if (!a.boardCheck?.length) return "";
  return a.boardCheck
    .map((b) => {
      if (b.verdict === "inside") return `<ul class="deciding"><li><span class="nums">${b.figure}%</span> is inside the legal range for these findings.</li></ul>`;
      const e = explainFigure(x, b.figure);
      const head = `<p class="explain-head"><span class="nums">${b.figure}%</span> is ${b.verdict} the legal range (${a.range.lo}–${a.range.hi}%). It cannot come from these findings.</p>`;
      if (e.status !== "explained")
        return `<div class="explain">${head}<p class="hint">No combination of up to three changed findings makes ${b.figure}% lawful (searched ${e.searched.toLocaleString()} versions of the findings). The gap is too large to be a grading choice.</p></div>`;
      const items = e.hypotheses
        .map((h) => `<li><span class="nums">${h.range.lo}–${h.range.hi}%</span> if ${h.edits.map((d) => `<b>${esc(d.label)}</b>`).join(" and ")}</li>`)
        .join("");
      const one = e.hypotheses[0]!.edits.length === 1 && e.hypotheses.every((h) => h.edits.length === 1);
      return `<div class="explain">${head}
        <h3>What would make ${b.figure}% lawful</h3>
        <p class="hint">${one ? "Any one" : "The smallest set"} of these changes to the findings would put ${b.figure}% inside the legal range. We searched ${e.searched.toLocaleString()} versions of the findings and re-scored each with the same rules. These are possibilities to ask about, not what happened.</p>
        <ul class="deciding">${items}</ul></div>`;
    })
    .join("");
}

const QUESTION: [RegExp, (x: LimbInput) => string, (x: LimbInput) => Cite][] = [
  [/^rom\.(\w+)/, () => "What grade (mild, moderate or severe) or measured loss of movement was recorded for each joint, and how was it measured?", (x) => (x.limb === "upper" ? C.armRom : C.lowerRom)],
  [/^mrc\./, () => "What MRC grades were recorded for the muscle groups around each joint?", (x) => (x.limb === "upper" ? C.armStrength : C.lowerStrength)],
  [/^coordination/, () => "What percentage loss was recorded for each of the ten Form A activities?", () => C.armCoord],
  [/^stability/, () => "What percentage loss was recorded for each of the ten Form B activities?", () => C.stability],
  [/^onset/, () => "Was the condition recorded as congenital or acquired? The extra weightage for the dominant arm applies only to acquired conditions.", () => C.dominance],
  [/^dominant/, () => "Which arm was recorded as dominant, and how was that established?", () => C.dominance],
  [/^(grip|pinch)/, () => "What grip and pinch strength loss was recorded, and against what reference?", () => C.handStrength],
  [/^pre\./, () => "Which grips (opposition, lateral pinch, cylindrical, spherical, hook) were recorded as lost?", () => C.prehension],
  [/^sens\./, () => "What sensation was recorded for each finger (intact, partial with what %, or complete loss)?", () => C.handSensation],
  [/^ex\./, () => "What additional weightage (deformity, pain, sensation, complications) was given, and on what finding?", (x) => (x.limb === "upper" ? C.upperExtras : C.lowerExtras)],
  [/^short/, () => "What limb shortening was measured, and how was a part-inch counted?", (x) => (x.limb === "upper" ? C.upperShortening : C.lowerExtras)],
];

function questionsHtml(a: Audit, x: LimbInput) {
  const out = (a.boardCheck ?? []).filter((b) => b.verdict !== "inside");
  if (!out.length) return "";
  const fields = new Set<string>();
  for (const b of out) for (const h of explainFigure(x, b.figure).hypotheses) for (const d of h.edits) fields.add(d.field);
  const qs: string[] = [];
  const seen = new Set<string>();
  for (const f of fields)
    for (const [re, q, cite] of QUESTION)
      if (re.test(f)) {
        const text = q(x);
        if (!seen.has(text)) {
          seen.add(text);
          qs.push(`<li>${esc(text)} ${pdf(cite(x))}</li>`);
        }
        break;
      }
  qs.push(`<li>The rules require a whole number but do not say whether to round or truncate. Which was used? ${pdf(C.wholeNumber)}</li>`);
  if (x.limb === "lower") qs.push(`<li>The rules do not say how mobility and stability are merged for the leg. Which method was used? ${pdf(C.lowerMergeGap)}</li>`);
  qs.push(`<li>Please share the complete working sheet (each component, its value and the formula) behind the ${out.map((b) => b.figure + "%").join(" and ")} figure${out.length > 1 ? "s" : ""}.</li>`);
  return `<div class="questions"><h3>Questions to ask the board</h3>
    <p class="hint">Polite, specific requests for the working, built from the search above. They ask what was recorded; they do not claim anyone made a mistake.</p>
    <ol>${qs.join("")}</ol></div>`;
}

function decidingHtml(a: Audit) {
  if (!a.deciding.length) return `<p class="hint">No finding is open to reading: the rules fix every step for these inputs.</p>`;
  return `<ul class="deciding">${a.deciding
    .map(
      (d) =>
        `<li class="${d.crosses40 ? "cross" : ""}"><span class="nums">${d.lo}–${d.hi}%</span> ${esc(d.label)} ${pdf(d.cite)}${d.crosses40 ? " <b>· crosses 40%</b>" : ""}</li>`,
    )
    .join("")}</ul>
    <p class="hint">Each line moves one finding from its lowest to highest allowed reading, holding everything else at the middle.</p>`;
}

function sheetHtml(a: Audit) {
  const byId = (steps: Step[]) => new Map(steps.map((s) => [s.id, s]));
  const lo = byId(a.steps.lo);
  const hi = byId(a.steps.hi);
  const rows = a.steps.mid
    .map((s, i) => {
      const l = lo.get(s.id)?.value ?? s.value;
      const h = hi.get(s.id)?.value ?? s.value;
      const disc = Math.abs(h - l) > 1e-9;
      const last = i === a.steps.mid.length - 1;
      return `<tr class="${last ? "total" : ""}"><td>${esc(s.label)}<div class="f">${esc(s.formula)}</div></td>
        <td class="n ${disc ? "disc" : ""}">${fmt(l)}</td><td class="n">${fmt(s.value)}</td><td class="n ${disc ? "disc" : ""}">${fmt(h)}</td><td>${pdf(s.cite)}</td></tr>`;
    })
    .join("");
  return `<table class="sheet"><thead><tr><th>Step</th><th>Low</th><th>Mid</th><th>High</th><th>Rule</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="hint"><span class="disc">Amber</span> numbers are where the rules leave room (a grade band, a partial value, or a gap). The formula line shows the middle reading.</p>`;
}

type Overall = { answers: number; inRange: number; inRangePct: number; wrongSideOf40: number; benchmarkDecidableAnswers: number; meanPointsOutside: number; gaveARange: number; unparseable: number };
type Summary = { results?: Record<string, { model: string; baseline: string; overall: Overall }>; common?: { cases: number; results: Record<string, Overall> } };
function aiTable(rows: [string, string, Overall][]) {
  return `<table><thead><tr><th>Prompt</th><th>Answers</th><th>Inside legal range</th><th>Wrong side of 40%</th><th>Points outside (mean)</th><th>Gave a range</th></tr></thead><tbody>${rows
    .map(
      ([, b, o]) =>
        `<tr><td>${b === "B1" ? "Plain question" : "Rules pasted in"}</td><td class="n">${o.answers}</td><td class="n">${o.inRange} (${o.inRangePct}%)</td><td class="n">${o.wrongSideOf40}/${o.benchmarkDecidableAnswers}</td><td class="n">${o.meanPointsOutside}</td><td class="n">${o.gaveARange}</td></tr>`,
    )
    .join("")}</tbody></table>`;
}
function aiHtml() {
  const sm = summary as Summary;
  const res = sm.results ?? {};
  const keys = Object.keys(res);
  if (!keys.length)
    return `<div class="card ai noprint"><h2>Why not just ask an AI?</h2><p class="pending">Pending: the language-model baseline on the 60 test cases has not been run yet. No numbers are shown until it is.</p></div>`;
  const model = res[keys[0]!]!.model;
  const uneven = keys.some((k) => res[k]!.overall.answers !== sm.common?.cases);
  const fair = uneven && sm.common ? aiTable(keys.map((k) => [k, res[k]!.baseline, sm.common!.results[k]!])) : "";
  const all = aiTable(keys.map((k) => [k, res[k]!.baseline, res[k]!.overall]));
  return `<div class="card ai noprint"><h2>Why not just ask an AI?</h2>
    <p class="sub">We asked <b>${esc(model)}</b> (via Groq, temperature 0) to compute the same made-up test cases, once as a plain question and once with the Gazette rules pasted into the prompt. An answer counts as right if it falls inside this page's legal range.</p>
    ${fair ? `<h3>Same ${sm.common!.cases} cases for both prompts</h3>${fair}<h3>All answers so far</h3>` : ""}${all}
    <p class="hint">${uneven ? "The rules-pasted run stopped early at the free tier's rate limit, so compare the first table. " : ""}"Wrong side of 40%" counts only cases where the legal range sits wholly on one side of the line. One run per case. Raw answers: <code>eval/results/baseline_raw.jsonl</code>.</p></div>`;
}

const shareBtn = () => `<button id="share">Copy share link</button><span class="hint" id="sharemsg">The link carries these findings after the "#", which is never sent to any server. Anyone with the link can see them.</span>`;

function compareHtml() {
  const c = compareAssessments(state.cmp.a, state.cmp.b);
  if (!c.shares.length)
    return `<div class="card"><h2>Comparison</h2><p class="sub">The two reports record the same findings, so they give the same result (${c.a.whole}%).</p></div>`;
  const max = Math.max(...c.shares.map((s) => Math.abs(s.points)), Math.abs(c.rounding), 1);
  const bar = (v: number) => `<span class="sbar ${v < 0 ? "neg" : "pos"}" style="width:${(Math.abs(v) / max) * 100}%"></span>`;
  const sign = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v));
  const rows = c.shares
    .map((s) => `<tr><td>${esc(s.label)}<div class="f">${esc(s.from)} → ${esc(s.to)}</div></td><td class="n">${sign(s.points)}</td><td class="sb">${bar(s.points)}</td></tr>`)
    .join("");
  const round = Math.abs(c.rounding) >= 0.005 ? `<tr><td>Rounding each total to a whole number<div class="f">${fmt(c.a.exact)} → ${c.a.whole}, ${fmt(c.b.exact)} → ${c.b.whole}</div></td><td class="n">${sign(c.rounding)}</td><td class="sb">${bar(c.rounding)}</td></tr>` : "";
  const top = c.shares[0]!;
  return `<div class="card">
    <div class="printhead">Show the Working · comparison of two assessments · audit of arithmetic, not a certificate · ${esc(SOURCE.title)}</div>
    <h2>Comparison</h2>
    <p class="verdict"><span class="num">${c.a.whole}%</span> → <span class="num">${c.b.whole}%</span> <small>(${sign(c.gapWhole)} points)</small></p>
    <p class="sub">Middle readings of each report under the same rules. Legal range: report 1 ${c.a.range.lo}–${c.a.range.hi}%, report 2 ${c.b.range.lo}–${c.b.range.hi}%. ${
      c.rangesOverlap ? "The ranges overlap, so part of the gap could be reading choices alone." : "The ranges do not overlap: the gap comes from different findings, not from how the rules were read."
    }</p>
    <h3>Where the ${Math.abs(c.gapWhole)} points come from</h3>
    <table class="sheet shares"><thead><tr><th>Finding that changed</th><th>Points</th><th></th></tr></thead><tbody>${rows}${round}
      <tr class="total"><td>Total</td><td class="n">${sign(c.gapWhole)}</td><td></td></tr></tbody></table>
    <p class="hint">The biggest single cause is <b>${esc(top.label.toLowerCase())}</b> (${sign(top.points)} points). Each share is the finding's average effect over every order in which the changes could be made (Shapley values${c.exactShapley ? ", computed exactly" : ", estimated from 4,000 random orders"}), so shares add up to the gap and the combining formula's overlaps are split fairly. Every value is re-scored by the same engine as the rest of this page.</p>
    <div class="row noprint" style="margin-top:12px"><button class="primary" id="print">Print the comparison</button>${shareBtn()}</div>
  </div>`;
}

function resultHtml() {
  if (state.kind === "other")
    return `<div class="card"><div class="notcovered">This tool covers locomotor (arm and leg) disability only. Vision, hearing, intellectual, mental illness and other sections use different methods. We won't guess.</div></div>`;
  if (state.kind === "multiple") {
    const m = combineMultiple(nums(state.multiple).map((n) => Math.min(100, n)));
    const steps = m.counted.slice(1).reduce<{ a: number; lines: string[] }>(
      (acc, b) => {
        const next = acc.a + (b * (100 - acc.a)) / 100;
        acc.lines.push(`<tr><td>${fmt(acc.a)} + ${b} × (100 − ${fmt(acc.a)}) / 100</td><td class="n">${fmt(next)}</td></tr>`);
        acc.a = next;
        return acc;
      },
      { a: m.counted[0] ?? 0, lines: [] },
    );
    return `<div class="card"><h2>Combined</h2>
      <p class="verdict ${m.whole >= 40 ? "always" : "never"}">Combined <span class="num">${m.whole}%</span></p>
      <p class="sub">Counted: ${m.counted.join(", ") || "none"}${m.ignored.length ? `. Ignored (under 25%): ${m.ignored.join(", ")}` : ""}. Exact ${fmt(m.exact)}, capped at 100.</p>
      <table class="sheet"><thead><tr><th>Step</th><th>Value</th></tr></thead><tbody>${steps.lines.join("") || `<tr><td>Only one condition counts</td><td class="n">${fmt(m.exact)}</td></tr>`}</tbody></table>
      <p class="hint">Source: the 18 Nov 2026 rules' multiple-disability formula as reported by <a href="https://www.business-standard.com/india-news/centre-notifies-revised-disability-assessment-norms-for-8-categories-126112000299_1.html" target="_blank" rel="noopener">Business Standard</a> (example 40% + 30% = 58%). The Gazette page for this formula is not yet pinned here.</p></div>`;
  }
  if (state.kind === "compare") return compareHtml();
  const x = cur();
  const board = nums(state.board);
  const a = audit(x, board);
  const merge = a.lowerMergeReadings
    ? `<h3>The gap in the rules ${pdf(C.lowerMergeGap)}</h3><p class="hint">The rules score leg mobility and stability but never say how to merge them. Combining formula: ${a.lowerMergeReadings.combine.lo}–${a.lowerMergeReadings.combine.hi}%. Simple addition (capped at 90): ${a.lowerMergeReadings.sum.lo}–${a.lowerMergeReadings.sum.hi}%. The legal range covers both.</p>`
    : "";
  return `<div class="card">
    <div class="printhead">Show the Working · audit of arithmetic, not a certificate · ${esc(SOURCE.title)} · printed ${new Date().toLocaleDateString()}</div>
    <h2>Result</h2>${verdictHtml(a)}${barHtml(a, board)}${boardHtml(a, x)}
    <h3>What decides it</h3>${decidingHtml(a)}${merge}
    <h3>The working</h3>${sheetHtml(a)}${questionsHtml(a, x)}
    <div class="row noprint" style="margin-top:12px"><button class="primary" id="print">Print the working</button>${shareBtn()}</div>
  </div>${aiHtml()}`;
}

// ---------- page ----------

function shell() {
  app.innerHTML = `<div class="wrap">
  <header class="top">
    <div><h1>Show the Working<span class="pct">%</span></h1>
    <p class="tag">Check the arithmetic behind an Indian locomotor disability percentage, under the rules notified on 18 Nov 2026.</p></div>
    <div class="stamp">Audit of arithmetic<br>not a certificate</div>
  </header>
  <p class="story">A 40% figure decides reserved seats and posts. In 2026 one student's arm was certified at <b>60%</b> and then re-assessed at <b>32%</b> by an appellate board (<a href="https://www.livelaw.in/high-court/calcutta-high-court/neet-medical-board-cannot-reassess-disability-percentage-in-candidate-with-benchmark-disabilities-calcutta-high-court-551391" target="_blank" rel="noopener">Calcutta HC, reported by LiveLaw</a>). Enter the recorded findings and see the range of whole-number results the rules allow, which finding decides the 40% line, and every step with its clause.</p>
  <div class="samples noprint"><span class="lbl">Made-up samples</span>
    <button data-sample="arm">Arm, dominant side</button><button data-sample="leg">Knee and ankle</button><button data-sample="multi">Two conditions</button><button data-sample="pair">Two boards, same arm</button><button data-sample="clear">Clear</button></div>
  <div class="grid"><div class="formcol" id="form"></div><div id="result"></div></div>
  <section class="card tested noprint">
    <h2>How we tested it, and what testing changed</h2>
    <table class="sheet"><thead><tr><th>Check</th><th>Result</th><th>What it changed</th></tr></thead><tbody>
      <tr><td>A second calculator, written separately from the Gazette text alone, run on the same 60 made-up cases</td><td class="n">v1: 22/60 identical<br>v2: 27/60 identical<br>60/60 overlap</td><td>Found two mistakes in v1: a "take the higher of mobility and stability" reading the rules never use (it made 17 leg ranges too wide) and part-inch shortening. Both fixed. The 33 cases that still differ do so only because the second calculator rounds at every step, which the rules do not ask for.</td></tr>
      <tr><td>A general AI model asked the same cases (panel above)</td><td class="n">2/30 vs 19/30<br>inside the range (same 30 cases)</td><td>Why this page computes with code and uses no AI for numbers.</td></tr>
      <tr><td>Figure explainer: every suggested change is replayed from scratch and re-scored</td><td class="n">5 unit tests</td><td>Only changes that really make the figure lawful are shown.</td></tr>
      <tr><td>Report comparison: shares must add up to the gap and flip sign when the two reports are swapped</td><td class="n">6 unit tests</td><td>Checks the fairness properties the Shapley split promises.</td></tr>
      <tr><td>Browser test of the whole page, including phone width and reopening a share link</td><td class="n">15 checks</td><td>On a phone the result sat below a long form, so the verdict now stays pinned to the bottom of the screen. A label overlap seen on the live page was moved.</td></tr>
    </tbody></table>
    <p class="hint">Dated log of every change: <a href="https://github.com/debi910/show-the-working/blob/main/CHANGELOG.md" target="_blank" rel="noopener">CHANGELOG</a>. Code and test data: <a href="https://github.com/debi910/show-the-working" target="_blank" rel="noopener">GitHub</a>.</p>
  </section>
  <footer>
    <p><b>Source:</b> <a href="${SOURCE.url}" target="_blank" rel="noopener">${esc(SOURCE.title)}</a>, Annexure (Locomotor, Section A), printed pp.187–193 (listed on the <a href="${SOURCE.listing}" target="_blank" rel="noopener">DEPwD documents page</a>). Page links open the PDF at that page where the viewer supports it.</p>
    <table><tr><th>Part</th><th>Status</th></tr>
      <tr><td>Rules arithmetic (limbs)</td><td>Real: transcribed from the Gazette, every step cited</td></tr>
      <tr><td>Multiple-disability formula</td><td>Real formula, cited from news reports; Gazette page not yet pinned</td></tr>
      <tr><td>Sample patients and 60 test cases</td><td>Proxy: made up, not any real person</td></tr>
      <tr><td>Form A/B activity names</td><td>Not shown: labelled Activity 1–10</td></tr>
      <tr><td>Vision, hearing and other sections</td><td>Not covered</td></tr></table>
    <p>This page checks arithmetic only. It does not examine anyone, and it is not medical or legal advice. Nothing you type leaves your browser.</p>
  </footer></div><div id="mobilebar" class="noprint"></div>`;
}

function renderForm() {
  document.getElementById("form")!.innerHTML = formHtml();
}
function renderResult() {
  document.getElementById("result")!.innerHTML = resultHtml();
  if (touched) history.replaceState(null, "", encodeState());
  // Phones: the result sits below a long form, so keep the verdict in view with a jump link.
  const v = document.querySelector("#result .verdict");
  const bar = document.getElementById("mobilebar")!;
  bar.innerHTML = v ? `<a href="#result">${v.innerHTML} <span>see the working ↓</span></a>` : "";
  bar.className = v ? (v.className.replace("verdict", "").trim() || "") : "hidden";
}

shell();
renderForm();
renderResult();

app.addEventListener("input", (ev) => {
  const el = ev.target as HTMLElement;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement) || !el.dataset.k) return;
  touched = true;
  const rerenderForm = readField(el);
  if (rerenderForm) renderForm();
  renderResult();
});
app.addEventListener("click", (ev) => {
  const t = (ev.target as HTMLElement).closest("button");
  if (!t) return;
  if (t.id === "print") return window.print();
  if (t.id !== "share") touched = true;
  if (t.id === "share") {
    const url = location.origin + location.pathname + encodeState();
    const msg = document.getElementById("sharemsg")!;
    navigator.clipboard?.writeText(url).then(
      () => (msg.textContent = "Link copied. It holds these findings; share it only with people you trust."),
      () => (msg.textContent = url),
    ) ?? (msg.textContent = url);
    return;
  }
  if (t.dataset.kind) state.kind = t.dataset.kind as Kind;
  if (t.dataset.side) state.cmp.side = t.dataset.side as "a" | "b";
  if (t.dataset.cmplimb && t.dataset.cmplimb !== state.cmp.a.limb)
    state.cmp = t.dataset.cmplimb === "upper" ? { side: "a", a: emptyUpper(), b: emptyUpper() } : { side: "a", a: emptyLower(), b: emptyLower() };
  const s = t.dataset.sample;
  if (s === "arm") Object.assign(state, { kind: "upper", upper: sampleArm(), board: "60, 32" });
  if (s === "leg") Object.assign(state, { kind: "lower", lower: sampleLeg(), board: "" });
  if (s === "multi") Object.assign(state, { kind: "multiple", multiple: sampleMultiple().join(", ") });
  if (s === "pair") {
    const [a, b] = sampleReportPair();
    Object.assign(state, { kind: "compare", cmp: { side: "a", a, b } });
  }
  if (s === "clear") Object.assign(state, { upper: emptyUpper(), lower: emptyLower(), multiple: "", board: "", cmp: { side: "a", a: emptyUpper(), b: emptyUpper() } });
  renderForm();
  renderResult();
});
