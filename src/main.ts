import "./style.css";
import { audit, combineMultiple, emptyLower, emptyUpper, type Audit, type LimbInput, type LowerInput, type Mrc, type RomFinding, type SensationFinding, type Step, type UpperInput } from "./engine/engine";
import { C, EXTRAS, LOWER_ROM_WEIGHT, SENSATION_DIGIT, SOURCE, UPPER_ROM_WEIGHT, type Cite } from "./engine/rules";
import { sampleArm, sampleLeg, sampleMultiple } from "./samples";
import summary from "../eval/results/summary.json";

// AI explains, code computes: every number on this page comes from src/engine. Nothing here calls a model.

type Kind = "upper" | "lower" | "multiple" | "other";
const state = {
  kind: "upper" as Kind,
  upper: sampleArm(),
  lower: sampleLeg(),
  multiple: sampleMultiple().join(", "),
  board: "60, 32",
};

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
    ["other", "Vision, hearing, other"],
  ];
  const head = `<div class="kinds">${kinds.map(([k, l]) => `<button data-kind="${k}" class="${state.kind === k ? "on" : ""}">${l}</button>`).join("")}</div>`;
  let body = "";
  if (state.kind === "upper") body = upperForm(state.upper);
  else if (state.kind === "lower") body = lowerForm(state.lower);
  else if (state.kind === "multiple")
    body = `<h3>Each disability's percentage</h3><input type="text" data-k="multi" value="${esc(state.multiple)}" placeholder="e.g. 40, 30">
      <p class="hint">Conditions under 25% are not counted. Combined with a + b(100 − a)/100.</p>`;
  else body = `<p class="hint">Not covered.</p>`;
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
  const x = state.kind === "upper" ? state.upper : state.lower;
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
      const arr = a === "coord" ? state.upper.coordination : state.lower.stability;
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
  const u = state.upper;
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

function boardHtml(a: Audit) {
  if (!a.boardCheck?.length) return "";
  return `<ul class="deciding">${a.boardCheck
    .map((b) =>
      b.verdict === "inside"
        ? `<li><span class="nums">${b.figure}%</span> is inside the legal range for these findings.</li>`
        : `<li class="cross"><span class="nums">${b.figure}%</span> is ${b.verdict} the legal range (${a.range.lo}–${a.range.hi}%). If these findings are what was recorded, this figure cannot come from the rules' arithmetic alone. Ask which finding or reading produced it.</li>`,
    )
    .join("")}</ul>`;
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
  const x = state.kind === "upper" ? state.upper : state.lower;
  const board = nums(state.board);
  const a = audit(x, board);
  const merge = a.lowerMergeReadings
    ? `<h3>The gap in the rules ${pdf(C.lowerMergeGap)}</h3><p class="hint">The rules score leg mobility and stability but never say how to merge them. Combining formula: ${a.lowerMergeReadings.combine.lo}–${a.lowerMergeReadings.combine.hi}%. Simple addition (capped at 90): ${a.lowerMergeReadings.sum.lo}–${a.lowerMergeReadings.sum.hi}%. The legal range covers both.</p>`
    : "";
  return `<div class="card">
    <div class="printhead">Show the Working · audit of arithmetic, not a certificate · ${esc(SOURCE.title)} · printed ${new Date().toLocaleDateString()}</div>
    <h2>Result</h2>${verdictHtml(a)}${barHtml(a, board)}${boardHtml(a)}
    <h3>What decides it</h3>${decidingHtml(a)}${merge}
    <h3>The working</h3>${sheetHtml(a)}
    <div class="row noprint" style="margin-top:12px"><button class="primary" id="print">Print the working</button></div>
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
    <button data-sample="arm">Arm, dominant side</button><button data-sample="leg">Knee and ankle</button><button data-sample="multi">Two conditions</button><button data-sample="clear">Clear</button></div>
  <div class="grid"><div class="formcol" id="form"></div><div id="result"></div></div>
  <footer>
    <p><b>Source:</b> <a href="${SOURCE.url}" target="_blank" rel="noopener">${esc(SOURCE.title)}</a>, Annexure (Locomotor, Section A), printed pp.187–193 (listed on the <a href="${SOURCE.listing}" target="_blank" rel="noopener">DEPwD documents page</a>). Page links open the PDF at that page where the viewer supports it.</p>
    <table><tr><th>Part</th><th>Status</th></tr>
      <tr><td>Rules arithmetic (limbs)</td><td>Real: transcribed from the Gazette, every step cited</td></tr>
      <tr><td>Multiple-disability formula</td><td>Real formula, cited from news reports; Gazette page not yet pinned</td></tr>
      <tr><td>Sample patients and 60 test cases</td><td>Proxy: made up, not any real person</td></tr>
      <tr><td>Form A/B activity names</td><td>Not shown: labelled Activity 1–10</td></tr>
      <tr><td>Vision, hearing and other sections</td><td>Not covered</td></tr></table>
    <p>This page checks arithmetic only. It does not examine anyone, and it is not medical or legal advice. Nothing you type leaves your browser.</p>
  </footer></div>`;
}

function renderForm() {
  document.getElementById("form")!.innerHTML = formHtml();
}
function renderResult() {
  document.getElementById("result")!.innerHTML = resultHtml();
}

shell();
renderForm();
renderResult();

app.addEventListener("input", (ev) => {
  const el = ev.target as HTMLElement;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement) || !el.dataset.k) return;
  const rerenderForm = readField(el);
  if (rerenderForm) renderForm();
  renderResult();
});
app.addEventListener("click", (ev) => {
  const t = (ev.target as HTMLElement).closest("button");
  if (!t) return;
  if (t.id === "print") return window.print();
  if (t.dataset.kind) state.kind = t.dataset.kind as Kind;
  const s = t.dataset.sample;
  if (s === "arm") Object.assign(state, { kind: "upper", upper: sampleArm(), board: "60, 32" });
  if (s === "leg") Object.assign(state, { kind: "lower", lower: sampleLeg(), board: "" });
  if (s === "multi") Object.assign(state, { kind: "multiple", multiple: sampleMultiple().join(", ") });
  if (s === "clear") Object.assign(state, { upper: emptyUpper(), lower: emptyLower(), multiple: "", board: "" });
  renderForm();
  renderResult();
});
