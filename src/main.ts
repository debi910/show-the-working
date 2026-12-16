import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./style.css";
import { audit, combineMultiple, emptyLower, emptyUpper, type Audit, type LimbInput, type LowerInput, type Mrc, type RomFinding, type SensationFinding, type UpperInput } from "./engine/engine";
import { C, EXTRAS, LOWER_ROM_WEIGHT, SENSATION_DIGIT, SOURCE, UPPER_ROM_WEIGHT, type Cite } from "./engine/rules";
import { explainFigure as explainRaw } from "./engine/explain";
import { compareAssessments } from "./engine/compare";
import { bodyMapHtml, updateBodyMap } from "./bodymap";
import { sampleArm, sampleLeg, sampleMultiple, sampleReportPair } from "./samples";
import summary from "../eval/results/summary.json";
import sonnet from "../eval/results/sonnet/summary.json";

// AI explains, code computes: every number on this page comes from src/engine. Nothing here calls a model.

type Kind = "upper" | "lower" | "multiple" | "compare" | "other";
type Tab = "why" | "working" | "ask";
const state = {
  kind: "upper" as Kind,
  upper: sampleArm(),
  lower: sampleLeg(),
  multiple: sampleMultiple().join(", "),
  board: "60, 32",
  cmp: { side: "a" as "a" | "b", a: sampleReportPair()[0] as LimbInput, b: sampleReportPair()[1] as LimbInput },
  tab: "why" as Tab,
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
    /* a broken link just opens the default example */
  }
  return false;
}
let touched = loadFromLink(); // keep the address short until the person changes something

/** The findings the form is editing right now. */
const cur = (): LimbInput => (state.kind === "compare" ? state.cmp[state.cmp.side] : state.kind === "lower" ? state.lower : state.upper);

const app = document.querySelector<HTMLDivElement>("#app")!;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const fmt = (n: number) => (Math.round(n * 100) / 100).toString();
const pdf = (c: Cite) => `<a class="cite" href="${SOURCE.url}#page=${c.page}" target="_blank" rel="noopener" title="${esc(c.quote)}">p.${c.page}&nbsp;${esc(c.clause)}</a>`;
const nums = (s: string) =>
  s
    .split(/[^0-9.]+/)
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isFinite(n));
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- icons (24px line icons, drawn for this page) ----------

const ico = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  arm: ico('<circle cx="7" cy="5" r="2"/><path d="M7 7v6.5a2 2 0 0 0 2 2h6"/><path d="M15 13.5l3 2-3 2"/><path d="M7 21v-4"/>'),
  leg: ico('<circle cx="12" cy="4" r="2"/><path d="M12 6v7l-2 7.5"/><path d="M10 20.5h4"/><path d="M12 13l2.5 3"/>'),
  compare: ico('<rect x="3.5" y="4" width="7" height="13" rx="1.5"/><rect x="13.5" y="7" width="7" height="13" rx="1.5"/><path d="M6 8h2M6 11h2M16 11h2M16 14h2"/>'),
  combine: ico('<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/>'),
  check: ico('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  flag: ico('<path d="M6 21V4"/><path d="M6 4h11l-2 4 2 4H6"/>'),
  print: ico('<path d="M7 9V3h10v6"/><rect x="4" y="9" width="16" height="8" rx="1.5"/><path d="M7 14h10v7H7z"/>'),
  link: ico('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  info: ico('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
};

// ---------- form ----------

const open = new Set<string>(["fig", "rom"]); // which form sections are expanded

function section(id: string, title: string, sum: string, body: string, cite?: Cite) {
  return `<details class="sec" data-sec="${id}" ${open.has(id) ? "open" : ""}>
    <summary><span class="sec-title">${title}</span><span class="sec-sum" data-sum="${id}">${esc(sum)}</span><span class="chev" aria-hidden="true"></span></summary>
    <div class="sec-body">${body}${cite ? `<p class="src">Rule: ${pdf(cite)}</p>` : ""}</div>
  </details>`;
}

function seg(key: string, opts: readonly string[], cur: string, labels: Record<string, string> = {}) {
  return `<select data-k="${key}">${opts.map((o) => `<option value="${o}" ${o === cur ? "selected" : ""}>${labels[o] ?? o}</option>`).join("")}</select>`;
}

function romRows(joints: Record<string, number>, rom: Partial<Record<string, RomFinding>>) {
  return Object.entries(joints)
    .map(([j, w]) => {
      const f = rom[j];
      const mode = !f ? "none" : "grade" in f ? f.grade : "measured";
      const pct = f && "lossPct" in f ? f.lossPct : "";
      return `<div class="field"><label>${j}<span class="w">up to ${w}%</span></label>
        <div class="pair">${seg(`rom.${j}`, ["none", "mild", "moderate", "severe", "measured"], mode, { measured: "measured %" })}
        <input type="number" min="0" max="100" data-k="romPct.${j}" value="${pct}" placeholder="%" aria-label="${j} measured loss %" ${mode === "measured" ? "" : "hidden"}></div></div>`;
    })
    .join("");
}

function strengthRows(joints: string[], s: Partial<Record<string, Mrc[]>>) {
  return joints.map((j) => `<div class="field"><label>${j}</label><input type="text" inputmode="numeric" data-k="mrc.${j}" value="${(s[j] ?? []).join(", ")}" placeholder="normal"></div>`).join("");
}

function acts(key: string, v: number[]) {
  return `<div class="acts">${Array.from({ length: 10 }, (_, i) => `<label class="act"><span>${i + 1}</span><input type="number" min="0" max="100" step="25" aria-label="Activity ${i + 1}: % loss" placeholder="0" data-k="${key}.${i}" value="${v[i] || ""}"></label>`).join("")}</div>`;
}

function extrasBody(x: LimbInput) {
  const e = x.extras;
  return `<div class="field"><label>Deformity</label>${seg("ex.deformity", Object.keys(EXTRAS.deformity), e.deformity ?? "none", { nonFunctional: "non-functional" })}</div>
    <div class="field"><label>Pain</label>${seg("ex.pain", Object.keys(EXTRAS.pain), e.pain ?? "none")}</div>
    <div class="field"><label>Sensation loss</label>${seg("ex.sensationLoss", ["none", "partial", "complete"], e.sensationLoss ?? "none")}</div>
    <div class="field"><label>Complications</label>${seg("ex.complications", Object.keys(EXTRAS.complications), e.complications ?? "none")}</div>
    <div class="field"><label>Shortening<span class="w">inches</span></label><input type="number" step="0.25" min="0" data-k="short" value="${x.shorteningInches || ""}" placeholder="0"></div>`;
}

function handBody(x: UpperInput) {
  const p = x.prehension;
  const chip = (k: keyof typeof p, label: string) => `<label class="chip"><input type="checkbox" data-k="pre.${k}" ${p[k] ? "checked" : ""}><span>${label}</span></label>`;
  const sens = Object.keys(SENSATION_DIGIT)
    .map((d) => {
      const f = x.handSensation[d as keyof typeof SENSATION_DIGIT];
      const mode = !f ? "intact" : typeof f === "string" ? f : "measured";
      const pct = f && typeof f === "object" ? f.lossPct : "";
      return `<div class="field"><label>${d}</label><div class="pair">${seg(`sens.${d}`, ["intact", "partial", "complete", "measured"], mode, { measured: "measured %" })}
        <input type="number" min="0" max="100" data-k="sensPct.${d}" value="${pct}" placeholder="%" aria-label="${d} sensation loss %" ${mode === "measured" ? "" : "hidden"}></div></div>`;
    })
    .join("");
  return `<p class="sub-h">Grips lost ${pdf(C.prehension)}</p>
    <div class="field"><label>Fingers that cannot oppose</label><input type="number" min="0" max="4" data-k="pre.oppositionFingersLost" value="${p.oppositionFingersLost || ""}" placeholder="0"></div>
    <div class="chips">${chip("lateralPinchLost", "Lateral pinch")}${chip("hookLost", "Hook")}${chip("cylindricalLargeLost", "Cylinder, large")}${chip("cylindricalSmallLost", "Cylinder, small")}${chip("sphericalLargeLost", "Sphere, large")}${chip("sphericalSmallLost", "Sphere, small")}</div>
    <p class="sub-h">Feeling in each finger ${pdf(C.handSensation)}</p>${sens}
    <p class="sub-h">Strength ${pdf(C.handStrength)}</p>
    <div class="field"><label>Grip loss<span class="w">%</span></label><input type="number" min="0" max="100" data-k="grip" value="${x.gripLossPct || ""}" placeholder="0"></div>
    <div class="field"><label>Pinch loss<span class="w">%</span></label><input type="number" min="0" max="100" data-k="pinch" value="${x.pinchLossPct || ""}" placeholder="0"></div>`;
}

function sums(x: LimbInput): Record<string, string> {
  const romS = Object.entries(x.rom)
    .map(([j, f]) => `${j} ${f && "grade" in f ? f.grade : `${(f as { lossPct: number }).lossPct}%`}`)
    .join(" · ");
  const strS = Object.entries(x.strength)
    .filter(([, g]) => g && g.length)
    .map(([j, g]) => `${j} ${g!.join(",")}`)
    .join(" · ");
  const actsV = (x.limb === "upper" ? x.coordination : x.stability).filter((n) => n > 0).length;
  const ex = Object.values(x.extras).filter((v) => v && v !== "none").length + (x.shorteningInches ? 1 : 0);
  const s: Record<string, string> = {
    fig: nums(state.board).length ? nums(state.board).map((n) => `${n}%`).join(", ") : "none",
    rom: romS || "no loss",
    str: strS ? `MRC ${strS}` : "normal",
    acts: actsV ? `${actsV} of 10 with loss` : "no loss",
    ex: ex ? `${ex} recorded` : "none",
  };
  if (x.limb === "upper") {
    const p = x.prehension;
    const grips = Object.entries(p).filter(([k, v]) => k !== "oppositionFingersLost" && v).length + (p.oppositionFingersLost ? 1 : 0);
    const sens = Object.keys(x.handSensation).length;
    const parts = [grips ? `${grips} grip finding${grips > 1 ? "s" : ""}` : "", sens ? `${sens} finger${sens > 1 ? "s" : ""} with sensation loss` : "", x.gripLossPct ? `grip −${x.gripLossPct}%` : "", x.pinchLossPct ? `pinch −${x.pinchLossPct}%` : ""].filter(Boolean);
    s.hand = parts.join(" · ") || "normal";
    s.dom = `${x.dominantSide ? "dominant" : "non-dominant"} · ${x.onset}`;
  }
  return s;
}

function limbForm(x: LimbInput, withFigures: boolean) {
  const s = sums(x);
  const fig = bodyMapHtml(x) + (withFigures
    ? section("fig", "Figure you were given", s.fig!, `<div class="field wide"><label>Certificate or board %<span class="w">optional, e.g. 60, 32</span></label><input type="text" inputmode="numeric" data-k="board" value="${esc(state.board)}" placeholder="e.g. 60, 32"></div><p class="hint">We check whether these figures can come from the findings below.</p>`)
    : "");
  if (x.limb === "lower")
    return (
      fig +
      section("rom", "Range of movement", s.rom!, romRows(LOWER_ROM_WEIGHT, x.rom as Partial<Record<string, RomFinding>>), C.lowerRom) +
      section("str", "Muscle strength", s.str!, `<p class="hint">MRC grade 0–5 for each muscle group, comma separated. Blank means normal.</p>${strengthRows(Object.keys(LOWER_ROM_WEIGHT), x.strength)}`, C.lowerStrength) +
      section("acts", "Stability activities", s.acts!, `<p class="hint">% loss in each of the ten Form B activities (9% each).</p>${acts("stab", x.stability)}`, C.stability) +
      section("ex", "Extras and shortening", s.ex!, extrasBody(x), C.lowerExtras)
    );
  return (
    fig +
    section("rom", "Range of movement", s.rom!, romRows(UPPER_ROM_WEIGHT, x.rom as Partial<Record<string, RomFinding>>), C.armRom) +
    section("str", "Muscle strength", s.str!, `<p class="hint">MRC grade 0–5 for each muscle group, comma separated. Blank means normal.</p>${strengthRows(Object.keys(UPPER_ROM_WEIGHT), x.strength)}`, C.armStrength) +
    section("acts", "Coordination activities", s.acts!, `<p class="hint">% loss in each of the ten Form A activities (9% each).</p>${acts("coord", x.coordination)}`, C.armCoord) +
    section("hand", "Hand", s.hand!, handBody(x)) +
    section(
      "dom",
      "Dominant arm and onset",
      s.dom!,
      `<label class="switch"><input type="checkbox" data-k="dominant" ${x.dominantSide ? "checked" : ""}><span>This is the dominant arm</span></label>
       <div class="field"><label>Onset</label>${seg("onset", ["acquired", "congenital"], x.onset)}</div>
       <label class="switch"><input type="checkbox" data-k="lesser" ${x.onlyLesserFingers ? "checked" : ""}><span>Only the middle, ring or little finger</span></label>`,
      C.dominance,
    ) +
    section("ex", "Extras and shortening", s.ex!, extrasBody(x), C.upperExtras)
  );
}

function formHtml() {
  let body = "";
  let title = "What the doctors recorded";
  if (state.kind === "upper" || state.kind === "lower") body = limbForm(cur(), true);
  else if (state.kind === "multiple") {
    title = "Each condition's percentage";
    body = `<div class="field wide"><label>Percentages<span class="w">comma separated</span></label><input type="text" inputmode="numeric" data-k="multi" value="${esc(state.multiple)}" placeholder="e.g. 40, 30"></div>
      <p class="hint">Conditions under 25% are not counted. The rest are combined so that the total never passes 100%.</p>`;
  } else if (state.kind === "compare") {
    const c = state.cmp;
    title = "Two reports of the same limb";
    body = `<div class="segment" role="tablist">
        <button data-side="a" role="tab" aria-selected="${c.side === "a"}">Report 1<small>first board</small></button>
        <button data-side="b" role="tab" aria-selected="${c.side === "b"}">Report 2<small>later board</small></button>
      </div>
      <div class="limbswitch">Limb: <button data-cmplimb="upper" class="link ${c.a.limb === "upper" ? "on" : ""}">Arm</button> / <button data-cmplimb="lower" class="link ${c.a.limb === "lower" ? "on" : ""}">Leg</button></div>
      ${limbForm(c[c.side], false)}`;
  } else {
    title = "Not covered";
    body = `<p class="hint">Vision, hearing, intellectual, mental illness and the other sections use different methods. This tool covers arms and legs only.</p>`;
  }
  return `<div class="panel form">
    <div class="panel-head"><h2>${title}</h2>${state.kind === "other" ? "" : `<button class="link" data-sample="clear">Start blank</button>`}</div>
    ${body}
  </div>`;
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
      return true; // re-render to show or hide the % box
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

// ---------- explanations ----------

const explainCache = new Map<string, ReturnType<typeof explainRaw>>();
function explainFigure(x: LimbInput, f: number) {
  const k = JSON.stringify(x) + "|" + f;
  if (!explainCache.has(k)) {
    if (explainCache.size > 50) explainCache.clear();
    explainCache.set(k, explainRaw(x, f));
  }
  return explainCache.get(k)!;
}

const QUESTION: [RegExp, (x: LimbInput) => string, (x: LimbInput) => Cite][] = [
  [/^rom\./, () => "What grade (mild, moderate or severe) or measured loss of movement was recorded for each joint, and how was it measured?", (x) => (x.limb === "upper" ? C.armRom : C.lowerRom)],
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

function questions(a: Audit, x: LimbInput) {
  const out = (a.boardCheck ?? []).filter((b) => b.verdict !== "inside");
  const fields = new Set<string>();
  for (const b of out) for (const h of explainFigure(x, b.figure).hypotheses) for (const d of h.edits) fields.add(d.field);
  for (const d of a.deciding.slice(0, 3)) fields.add(d.id === "onset" ? "onset" : d.id.startsWith("rom.") ? "rom." : d.id.startsWith("sens.") ? "sens." : d.id.startsWith("extras") ? "ex." : d.id);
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
  qs.push(`<li>Please share the complete working sheet (each component, its value and the formula)${out.length ? ` behind the ${out.map((b) => b.figure + "%").join(" and ")} figure${out.length > 1 ? "s" : ""}` : ""}.</li>`);
  return `<h3>Questions to ask the board</h3>
    <p class="hint">Specific, polite requests for the working. They ask what was recorded; they don't claim anyone made a mistake.</p>
    <ol class="qs">${qs.join("")}</ol>
    <div class="actions noprint"><button class="btn primary" id="print">${ICON.print}Print the working</button><button class="btn" id="share">${ICON.link}Copy share link</button></div>
    <p class="hint" id="sharemsg">The link holds these findings after the "#", which is never sent to any server.</p>`;
}

// ---------- result: one limb ----------

const VERDICT = {
  always: { pill: "At or above 40% under every reading", cls: "ok" },
  never: { pill: "Below 40% under every reading", cls: "bad" },
  depends: { pill: "Could fall either side of 40%", cls: "warn" },
} as const;

function gaugeHtml(a: Audit) {
  const p = (v: number) => Math.max(0, Math.min(v, 100));
  const marks = (a.boardCheck ?? [])
    .map((b) => `<span class="g-mark ${b.verdict === "inside" ? "in" : "out"}" style="--x:${p(b.figure)}%" title="Figure given: ${b.figure}%">${b.figure}</span>`)
    .join("");
  return `<div class="gauge" role="img" aria-label="Range under the 2026 rules ${a.range.lo} to ${a.range.hi} percent, 40 percent line">
    <div class="g-track"></div>
    <div class="g-band" style="--l:${p(a.range.lo)}%;--w:${Math.max(0.6, p(a.range.hi) - p(a.range.lo))}%"></div>
    <div class="g-mid" style="--x:${p(a.mid)}%" title="Middle reading ${a.mid}%"></div>
    <div class="g-line" style="--x:40%"><span>40%</span></div>
    ${marks}
    <div class="g-ticks"><span>0</span><span>50</span><span>100</span></div>
  </div>`;
}

function whyPanel(a: Audit, x: LimbInput) {
  const outs = (a.boardCheck ?? []).filter((b) => b.verdict !== "inside");
  const ins = (a.boardCheck ?? []).filter((b) => b.verdict === "inside");
  const figs = [
    ...ins.map((b) => `<div class="note ok">${ICON.check}<p><b>${b.figure}%</b> is possible from these findings.</p></div>`),
    ...outs.map((b) => {
      const e = explainFigure(x, b.figure);
      const head = `<b>${b.figure}%</b> is outside what these findings give under the 2026 rules.`;
      if (e.status !== "explained") return `<div class="note bad explain">${ICON.flag}<div><p>${head} No change of up to three findings brings it inside (${e.searched.toLocaleString()} versions checked).</p></div></div>`;
      const li = (h: (typeof e.hypotheses)[number]) => `<li><span class="num">${h.range.lo}–${h.range.hi}%</span><span>if ${h.edits.map((d) => `<b>${esc(d.label)}</b>`).join(" and ")}</span></li>`;
      const rest = e.hypotheses.slice(3);
      const items = e.hypotheses.slice(0, 3).map(li).join("") + (rest.length ? `<li class="more"><details><summary>${rest.length} more</summary><ul class="hyp">${rest.map(li).join("")}</ul></details></li>` : "");
      const one = e.hypotheses.every((h) => h.edits.length === 1);
      return `<div class="note bad explain">${ICON.flag}<div><p>${head} ${one ? "Any one" : "The smallest set"} of these changes would bring ${b.figure}% inside:</p><ul class="hyp">${items}</ul>
        <p class="fine">Found by re-scoring ${e.searched.toLocaleString()} versions of the findings. Possibilities to ask about, not what happened. Onset and side are facts on the record, not grading choices; check them first.</p></div></div>`;
    }),
  ].join("");
  const dec = a.deciding.length
    ? `<h3>What moves the number</h3><ul class="moves">${a.deciding
        .slice(0, 4)
        .map((d) => `<li class="${d.crosses40 ? "cross" : ""}"><span class="lbl">${esc(d.label)}</span><span class="rng"><span class="num">${d.lo}–${d.hi}%</span>${d.crosses40 ? `<span class="tag">crosses 40%</span>` : ""}</span></li>`)
        .join("")}</ul><p class="fine">Each line moves one finding across the readings the rules allow, holding the rest in the middle.</p>`
    : `<p class="hint">Every step is fixed by the rules for these findings.</p>`;
  const merge = a.lowerMergeReadings
    ? `<div class="note warn">${ICON.info}<p>The rules never say how to merge leg mobility and stability. Combining formula: ${a.lowerMergeReadings.combine.lo}–${a.lowerMergeReadings.combine.hi}%. Simple addition: ${a.lowerMergeReadings.sum.lo}–${a.lowerMergeReadings.sum.hi}%. The range covers both. ${pdf(C.lowerMergeGap)}</p></div>`
    : "";
  let domNote = "";
  if (x.limb === "upper" && x.dominantSide && x.onset === "acquired") {
    const w = audit({ ...x, dominantSide: false });
    if (w.range.lo !== a.range.lo || w.range.hi !== a.range.hi)
      domNote = `<div class="note warn">${ICON.info}<p>The dominant-arm weightage is for "significant involvement" of that arm, which is the board's judgement. This range includes it. Without it: ${w.range.lo}–${w.range.hi}%. ${pdf(C.dominance)}</p></div>`;
  }
  return figs + dec + merge + domNote;
}

function workingPanel(a: Audit) {
  const lo = new Map(a.steps.lo.map((s) => [s.id, s]));
  const hi = new Map(a.steps.hi.map((s) => [s.id, s]));
  const rows = a.steps.mid
    .map((s, i) => {
      const l = lo.get(s.id)?.value ?? s.value;
      const h = hi.get(s.id)?.value ?? s.value;
      const room = Math.abs(h - l) > 1e-9;
      const last = i === a.steps.mid.length - 1;
      return `<tr class="${last ? "total" : ""} ${room ? "room" : ""}"><td>${esc(s.label)}<div class="fine mono">${esc(s.formula)}</div></td>
        <td class="n">${room ? `${fmt(l)}<span class="dash">–</span>${fmt(h)}` : fmt(s.value)}</td><td class="c">${pdf(s.cite)}</td></tr>`;
    })
    .join("");
  return `<table class="sheet"><thead><tr><th>Step</th><th class="n">Points</th><th class="c">Rule</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="fine"><span class="swatch"></span>Highlighted rows are where the rules leave room (a grade band, a part value, or a gap). Results must be whole numbers ${pdf(C.wholeNumber)}, but the rules don't say round or truncate, so the range allows both.</p>`;
}

function limbResult(x: LimbInput) {
  const a = audit(x, nums(state.board));
  const v = VERDICT[a.benchmark];
  const top = a.deciding.find((d) => d.crosses40);
  const tabs: [Tab, string, string][] = [
    ["why", "Why", whyPanel(a, x)],
    ["working", "The working", workingPanel(a)],
    ["ask", "Ask the board", questions(a, x)],
  ];
  return `<div class="panel result">
    <div class="printhead">Show the Working · audit of arithmetic, not a certificate · ${esc(SOURCE.title)}</div>
    <p class="eyebrow">Range under the 2026 rules</p>
    <p class="verdict ${v.cls}"><span class="big"><span data-count="${a.range.lo}">${a.range.lo}</span>–<span data-count="${a.range.hi}">${a.range.hi}</span></span><span class="pct">%</span></p>
    <span class="pill ${v.cls}">${v.pill}</span>
    ${gaugeHtml(a)}
    ${top ? `<div class="insight">${ICON.flag}<p>One finding decides the 40% line. <b>${esc(top.label)}</b>: depending on it, the middle reading is anywhere from ${top.lo}% to ${top.hi}%.</p></div>` : `<p class="hint">Middle reading ${a.mid}%.</p>`}
    <div class="tabs" role="tablist" style="--i:${tabs.findIndex((t) => t[0] === state.tab)}">
      ${tabs.map(([id, label]) => `<button role="tab" data-tab="${id}" aria-selected="${state.tab === id}">${label}</button>`).join("")}<span class="tab-ind" aria-hidden="true"></span>
    </div>
    ${tabs.map(([id, , html]) => `<div class="tabpanel" data-panel="${id}" ${state.tab === id ? "" : "hidden"}>${html}</div>`).join("")}
  </div>`;
}

// ---------- result: compare, multiple ----------

function compareResult() {
  const c = compareAssessments(state.cmp.a, state.cmp.b);
  if (!c.shares.length) return `<div class="panel result"><p class="eyebrow">Two reports, same limb</p><p class="verdict"><span class="big">${c.a.whole}</span><span class="pct">%</span></p><p class="hint">Both reports record the same findings.</p></div>`;
  const max = Math.max(...c.shares.map((s) => Math.abs(s.points)), Math.abs(c.rounding), 1);
  const sign = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v));
  const row = (label: string, sub: string, pts: number) =>
    `<li><div class="sh-l"><span>${esc(label)}</span><small>${esc(sub)}</small></div><div class="sh-b"><span class="bar ${pts < 0 ? "neg" : "pos"}" style="--s:${Math.abs(pts) / max}"></span></div><span class="num">${sign(pts)}</span></li>`;
  const rows = c.shares.map((s) => row(s.label, `${s.from} → ${s.to}`, s.points)).join("") + (Math.abs(c.rounding) >= 0.005 ? row("Rounding to whole numbers", `${fmt(c.a.exact)} → ${c.a.whole}, ${fmt(c.b.exact)} → ${c.b.whole}`, c.rounding) : "");
  const top = c.shares[0]!;
  return `<div class="panel result">
    <div class="printhead">Show the Working · comparison of two assessments · audit of arithmetic, not a certificate</div>
    <p class="eyebrow">Two reports, same limb</p>
    <p class="verdict"><span class="big"><span data-count="${c.a.whole}">${c.a.whole}</span>%</span><span class="arrow">→</span><span class="big"><span data-count="${c.b.whole}">${c.b.whole}</span>%</span></p>
    <span class="pill ${c.rangesOverlap ? "warn" : "bad"}">${Math.abs(c.gapWhole)} points apart · ${c.rangesOverlap ? "ranges overlap" : "different findings, not different readings"}</span>
    <div class="insight">${ICON.flag}<p>The biggest single cause is <b>${esc(top.label.toLowerCase())}</b> (${sign(top.points)} points).</p></div>
    <h3>Where the ${Math.abs(c.gapWhole)} points come from</h3>
    <ul class="shares">${rows}</ul>
    <details class="more"><summary>How the gap is split</summary><p class="fine">Each share is the finding's average effect over every order in which the changes could be made (Shapley values${c.exactShapley ? ", computed exactly" : ", estimated from 4,000 random orders"}). Shares add up to the gap, and overlaps from the combining formula are split fairly. The two big numbers are the middle readings of each report's findings, not the figures the boards wrote. Ranges under the rules: report 1 ${c.a.range.lo}–${c.a.range.hi}%, report 2 ${c.b.range.lo}–${c.b.range.hi}%.</p></details>
    <div class="actions noprint"><button class="btn primary" id="print">${ICON.print}Print</button><button class="btn" id="share">${ICON.link}Copy share link</button></div>
    <p class="hint" id="sharemsg"></p>
  </div>`;
}

function multipleResult() {
  const m = combineMultiple(nums(state.multiple).map((n) => Math.min(100, n)));
  let acc = m.counted[0] ?? 0;
  const steps = m.counted
    .slice(1)
    .map((b) => {
      const next = acc + (b * (100 - acc)) / 100;
      const line = `<li><span class="mono">${fmt(acc)} + ${b} × (100 − ${fmt(acc)}) / 100</span><span class="num">${fmt(next)}</span></li>`;
      acc = next;
      return line;
    })
    .join("");
  return `<div class="panel result">
    <p class="eyebrow">Combined percentage</p>
    <p class="verdict ${m.whole >= 40 ? "ok" : "bad"}"><span class="big"><span data-count="${m.whole}">${m.whole}</span></span><span class="pct">%</span></p>
    <span class="pill ${m.whole >= 40 ? "ok" : "bad"}">${m.whole >= 40 ? "At or above 40%" : "Below 40%"}</span>
    <p class="hint">Counted: ${m.counted.join(", ") || "none"}${m.ignored.length ? ` · not counted (under 25%): ${m.ignored.join(", ")}` : ""}</p>
    ${steps ? `<ul class="steps">${steps}</ul>` : ""}
    <p class="fine">Formula as reported by <a href="https://www.business-standard.com/india-news/centre-notifies-revised-disability-assessment-norms-for-8-categories-126112000299_1.html" target="_blank" rel="noopener">Business Standard</a> (40% + 30% = 58%). The Gazette page is not yet pinned here.</p>
  </div>`;
}

function resultHtml() {
  if (state.kind === "other")
    return `<div class="panel result"><p class="eyebrow">Not covered</p><p class="lead-s">This tool covers arm and leg (locomotor) disability only. Vision, hearing and the other sections use different methods. We won't guess.</p></div>`;
  if (state.kind === "multiple") return multipleResult();
  if (state.kind === "compare") return compareResult();
  return limbResult(cur());
}

// ---------- evidence ----------

type Overall = { answers: number; inRange: number; inRangePct: number; wrongSideOf40: number; benchmarkDecidableAnswers: number; meanPointsOutside: number; gaveARange: number };
type Summary = { results?: Record<string, { model: string; baseline: string; overall: Overall }>; common?: { cases: number; results: Record<string, Overall> } };

function evidenceHtml() {
  const sm = summary as Summary;
  const keys = Object.keys(sm.results ?? {});
  const model = keys.length ? sm.results![keys[0]!]!.model : "";
  const pick = (b: string) => {
    const k = keys.find((k) => sm.results![k]!.baseline === b);
    if (!k) return undefined;
    return sm.common?.cases && sm.common.results[k] ? sm.common.results[k] : sm.results![k]!.overall;
  };
  const b1 = pick("B1");
  const b2 = pick("B2");
  const sn = (sonnet as unknown as { results: Record<"B1" | "B2", Overall> }).results;
  const bar = (label: string, o: Overall | undefined) =>
    o ? `<div class="ai-row"><span class="ai-l">${label}</span><span class="ai-t"><span class="ai-f" style="--s:${o.inRange / o.answers}"></span></span><span class="num">${o.inRange}/${o.answers}</span></div>` : "";
  const ai = b1
    ? `<div class="ev-card wide">
        <p class="eyebrow">Why not just ask an AI?</p>
        <h3>How often an open AI model's answer landed inside the range</h3>
        ${bar("Asked plainly", b1)}${bar("With the rules pasted in", b2)}
        <p class="fine">${esc(model)} via Groq, temperature 0, same made-up cases${sm.common?.cases ? (sm.common.cases === b1.answers ? ` (all ${sm.common.cases})` : ` (the ${sm.common.cases} cases both prompts answered)`) : ""}. Asked plainly, it put the person on the wrong side of 40% in ${b1.wrongSideOf40} of ${b1.benchmarkDecidableAnswers} cases. Raw answers are in <code>eval/results/</code>.</p>
      </div>
      <div class="ev-card wide">
        <p class="eyebrow">And a frontier model?</p>
        <h3>Claude Sonnet 5.5, the free-tier model, on the same 60 cases</h3>
        ${bar("Asked plainly", sn.B1)}${bar("With the rules pasted in", sn.B2)}
        <p class="fine">Asked plainly, it guessed low and put the person on the wrong side of 40% in ${sn.B1.wrongSideOf40} of ${sn.B1.benchmarkDecidableAnswers} cases. Given the seven Gazette pages, it was right in ${sn.B2.inRange} of ${sn.B2.answers}, but gave a range for only ${sn.B2.gaveARange} and no "what would change it". So a strong model can do the arithmetic if someone hands it the exact rules; most people won't. One run, all cases in one prompt, temperature not set. Gemini and GPT were not tested. Answers in <code>eval/results/sonnet/</code>.</p>
      </div>`
    : `<div class="ev-card wide"><p class="eyebrow">Why not just ask an AI?</p><p class="hint">Baseline not run yet.</p></div>`;
  return `<section class="evidence" id="evidence">
    <div class="wrap">
      <h2 class="sec-h">How we tested</h2>
      <div class="ev-grid">
        ${ai}
        <div class="ev-card"><span class="stat">2 bugs</span><p>found by a second calculator, written separately from the rules text, and then fixed. The two now agree or overlap on all 60 test cases.</p></div>
        <div class="ev-card"><span class="stat">27 + 17</span><p>unit tests and browser checks run before every deploy, including the phone layout and share links.</p></div>
        <div class="ev-card"><span class="stat">pp. 187–193</span><p>Every step links to its page and clause in the Gazette of 18 Nov 2026.</p></div>
      </div>
      <details class="more"><summary>What testing changed</summary>
        <ul class="log">
          <li>The second calculator exposed a leg reading the rules never use (it made 17 ranges too wide) and a part-inch shortening rule. Both fixed.</li>
          <li>The first AI model we tried had been retired, and the next one ran out of tokens on long prompts. The test script now picks a current model and records failures instead of crashing.</li>
          <li>On a phone the result sat below a long form, so the verdict now stays pinned to the bottom of the screen.</li>
          <li>A label overlapped a marker on the live page, so it was moved.</li>
        </ul>
        <p class="fine">Dated log: <a href="https://github.com/debi910/show-the-working/blob/main/CHANGELOG.md" target="_blank" rel="noopener">CHANGELOG</a>.</p>
      </details>
    </div>
  </section>`;
}

// ---------- page ----------

const MODES: [Kind, string, string, string][] = [
  ["upper", "Check an arm", "Range, reasons, questions", ICON.arm],
  ["lower", "Check a leg", "Includes the gap in the rules", ICON.leg],
  ["compare", "Compare two reports", "Where the difference comes from", ICON.compare],
  ["multiple", "Combine conditions", "More than one disability", ICON.combine],
];

function shell() {
  app.innerHTML = `
  <header class="nav"><div class="wrap nav-in">
    <a class="brand" href="./"><img class="logo-img" src="./favicon.svg" width="26" height="26" alt="" aria-hidden="true">Show the Working</a>
    <nav><a href="#tool">Tool</a><a href="#evidence">Evidence</a><a href="https://github.com/debi910/show-the-working" target="_blank" rel="noopener">GitHub</a></nav>
  </div></header>
  <section class="hero"><div class="wrap">
    <p class="eyebrow">India · disability assessment rules of 18 Nov 2026</p>
    <h1>See the maths behind a disability percentage.</h1>
    <p class="lede">40% decides reserved college seats and jobs. Boards disagree: one student's arm was certified at 60%, then put at 32% by a second board (<a href="https://www.livelaw.in/high-court/calcutta-high-court/neet-medical-board-cannot-reassess-disability-percentage-in-candidate-with-benchmark-disabilities-calcutta-high-court-551391" target="_blank" rel="noopener">LiveLaw</a>). Enter what the doctors recorded and see the range the new rules give, step by step.</p>
  </div></section>
  <main id="tool" class="wrap">
    <div class="modes" id="modes"></div>
    <div class="examples noprint"><span>Examples (made up)</span>
      <button class="link" data-sample="arm">Arm, dominant side</button>
      <button class="link" data-sample="leg">Knee and ankle</button>
      <button class="link" data-sample="pair">Two boards, same arm</button>
      <button class="link" data-sample="multi">Two conditions</button>
      <button class="link" data-kind="other">Vision, hearing, other</button>
    </div>
    <details class="before noprint"><summary>${ICON.info}Before you start: where the findings come from</summary>
      <ul>
        <li>A UDID card or certificate shows only the final percentage. The findings (range of movement, muscle grades, activities) are on the board's assessment sheet.</li>
        <li>You can ask the certifying medical authority for a copy of your own assessment sheet, or file an RTI application for it.</li>
        <li>These rules apply to assessments from 18 Nov 2026. Older certificates were made under earlier guidelines, so the range here may not apply to them.</li>
        <li>If you disagree with a certificate, the Rights of Persons with Disabilities Act 2016 (section 59) allows an appeal to the authority your state names, within its time limit. Talk to a lawyer or a disability rights group.</li>
      </ul>
    </details>
    <div class="work">
      <div class="formcol" id="form"></div>
      <aside class="rescol"><div id="result"></div></aside>
    </div>
  </main>
  ${evidenceHtml()}
  <footer class="foot"><div class="wrap">
    <div class="stamp">Audit of arithmetic · not a certificate</div>
    <p>Source: <a href="${SOURCE.url}" target="_blank" rel="noopener">${esc(SOURCE.title)}</a>, locomotor section, printed pages 187–193 (<a href="${SOURCE.listing}" target="_blank" rel="noopener">DEPwD documents</a>).</p>
    <details class="more"><summary>What's real and what's made up</summary>
      <table class="mini"><tr><td>Rules arithmetic for arms and legs</td><td>Real, transcribed and cited step by step</td></tr>
      <tr><td>Combining several conditions</td><td>Real formula, cited from news reports; Gazette page not yet pinned</td></tr>
      <tr><td>Examples and the 60 test cases</td><td>Made up. No real person's findings are public</td></tr>
      <tr><td>Form A/B activity names</td><td>Not shown; numbered 1–10</td></tr>
      <tr><td>Vision, hearing, other sections</td><td>Not covered</td></tr></table>
    </details>
    <p class="fine">Checks arithmetic only, against our transcription of the 18 Nov 2026 rules. Not an official calculator, not evidence of error, not medical or legal advice. Nothing you type is sent anywhere.</p>
  </div></footer>
  <div id="mobilebar" class="noprint hidden"></div>`;
}

let animateNext = true; // count-up and entrance only when the view changes, never while typing

function renderModes() {
  document.getElementById("modes")!.innerHTML = MODES.map(
    ([k, t, d, i]) => `<button class="mode" data-kind="${k}" aria-pressed="${state.kind === k}"><span class="mode-i">${i}</span><span class="mode-t">${t}</span><span class="mode-d">${d}</span></button>`,
  ).join("");
}
function renderForm() {
  document.getElementById("form")!.innerHTML = formHtml();
}
function countUp(root: HTMLElement) {
  if (reduceMotion()) return;
  root.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
    const to = Number(el.dataset.count);
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 600);
      el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 4))));
      if (k < 1) requestAnimationFrame(tick);
    };
    el.textContent = "0";
    requestAnimationFrame(tick);
  });
}
function renderResult() {
  const root = document.getElementById("result")!;
  root.innerHTML = resultHtml();
  root.classList.remove("enter");
  // phone bar copies the final verdict before the count-up starts
  const v = root.querySelector(".verdict");
  const bar = document.getElementById("mobilebar")!;
  bar.innerHTML = v ? `<a href="#result"><span class="mb-v">${v.textContent}</span><span>See why ↓</span></a>` : "";
  bar.className = v ? "noprint" : "noprint hidden";
  if (animateNext) {
    void root.offsetWidth;
    root.classList.add("enter");
    countUp(root);
    animateNext = false;
  }
  if (touched) history.replaceState(null, "", encodeState());
}
function updateSummaries() {
  if (state.kind === "upper" || state.kind === "lower" || state.kind === "compare") updateBodyMap(document.getElementById("form")!, cur());
  if (state.kind === "upper" || state.kind === "lower" || state.kind === "compare")
    for (const [id, text] of Object.entries(sums(cur()))) {
      const el = document.querySelector(`[data-sum="${id}"]`);
      if (el) el.textContent = text;
    }
}
function renderAll() {
  renderModes();
  renderForm();
  renderResult();
}

shell();
renderAll();

app.addEventListener("input", (ev) => {
  const el = ev.target as HTMLElement;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement) || !el.dataset.k) return;
  touched = true;
  if (readField(el)) renderForm();
  updateSummaries();
  renderResult();
});
app.addEventListener(
  "toggle",
  (ev) => {
    const d = ev.target as HTMLDetailsElement;
    if (d.dataset?.sec) d.open ? open.add(d.dataset.sec) : open.delete(d.dataset.sec);
  },
  true,
);
function openJoint(j: string) {
  open.add("rom");
  const sec = document.querySelector<HTMLDetailsElement>('[data-sec="rom"]');
  if (sec) sec.open = true;
  const field = document.querySelector<HTMLElement>(`[data-k="rom.${j}"]`)?.closest<HTMLElement>(".field");
  if (!field) return;
  field.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "center" });
  field.querySelector<HTMLElement>("select")?.focus({ preventScroll: true });
  field.classList.remove("flash");
  void field.offsetWidth;
  field.classList.add("flash");
}
app.addEventListener("keydown", (ev) => {
  const g = (ev.target as Element).closest?.("[data-joint]") as HTMLElement | null;
  if (g && (ev.key === "Enter" || ev.key === " ")) {
    ev.preventDefault();
    openJoint(g.dataset.joint!);
  }
});
app.addEventListener("click", (ev) => {
  const g = (ev.target as Element).closest("[data-joint]") as HTMLElement | null;
  if (g) return openJoint(g.dataset.joint!);
  const t = (ev.target as HTMLElement).closest("button");
  if (!t) return;
  if (t.id === "print") return window.print();
  if (t.id === "share") {
    const url = location.origin + location.pathname + encodeState();
    const msg = document.getElementById("sharemsg")!;
    const done = () => (msg.textContent = "Link copied. It holds these findings, so share it only with people you trust.");
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => (msg.textContent = url));
    else msg.textContent = url;
    return;
  }
  if (t.dataset.tab) {
    state.tab = t.dataset.tab as Tab;
    const tabs = t.parentElement!;
    tabs.style.setProperty("--i", String([...tabs.querySelectorAll("button")].indexOf(t)));
    tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b === t)));
    document.querySelectorAll<HTMLElement>(".tabpanel").forEach((p) => (p.hidden = p.dataset.panel !== state.tab));
    return;
  }
  touched = true;
  animateNext = true;
  if (t.dataset.kind) state.kind = t.dataset.kind as Kind;
  if (t.dataset.side) {
    state.cmp.side = t.dataset.side as "a" | "b";
    animateNext = false;
  }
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
  if (s === "clear") {
    if (state.kind === "upper") state.upper = emptyUpper();
    if (state.kind === "lower") state.lower = emptyLower();
    if (state.kind === "multiple") state.multiple = "";
    if (state.kind === "compare") {
      const mk = state.cmp.a.limb === "upper" ? emptyUpper : emptyLower;
      state.cmp = { side: "a", a: mk(), b: mk() };
    }
    if (state.kind === "upper" || state.kind === "lower") state.board = "";
  }
  renderAll();
});
