// Clickable body map: shows which joints have findings and opens that joint's fields.
// Purely visual: it reads the same findings object the engine scores and never computes a percentage.
import type { LimbInput, Mrc, RomFinding } from "./engine/engine";

type Pt = [number, number];
const UPPER: Record<string, Pt> = { shoulder: [36, 56], elbow: [27, 101], wrist: [21, 141], hand: [18, 157] };
const LOWER: Record<string, Pt> = { hip: [50, 146], knee: [48, 201], ankle: [47, 246] };
const LEVEL = ["no finding", "mild", "moderate", "severe"];

const fromPct = (p: number) => (p <= 0 ? 0 : p < 34 ? 1 : p < 67 ? 2 : 3);
function romLevel(f: RomFinding | undefined) {
  if (!f) return 0;
  if ("grade" in f && f.grade) return f.grade === "mild" ? 1 : f.grade === "moderate" ? 2 : 3;
  return fromPct((f as { lossPct?: number }).lossPct ?? 0);
}
function mrcLevel(g: Mrc[] | undefined) {
  if (!g?.length) return 0;
  const m = Math.min(...g);
  return m >= 5 ? 0 : m === 4 ? 1 : m === 3 ? 2 : 3;
}

/** Worst finding recorded at each joint of the limb being assessed, 0 (none) to 3 (severe). */
export function jointLevels(x: LimbInput): Record<string, number> {
  const rom = x.rom as Record<string, RomFinding | undefined>;
  const str = x.strength as Record<string, Mrc[] | undefined>;
  const joints = Object.keys(x.limb === "upper" ? UPPER : LOWER);
  const out: Record<string, number> = {};
  for (const j of joints) out[j] = Math.max(romLevel(rom[j]), mrcLevel(str[j]));
  if (x.limb === "upper") {
    const p = x.prehension as unknown as Record<string, unknown>;
    const pre = Object.values(p ?? {}).some((v) => v === true || (typeof v === "number" && v > 0)) ? 1 : 0;
    out.hand = Math.max(out.hand!, pre, fromPct(x.gripLossPct ?? 0), fromPct(x.pinchLossPct ?? 0));
  }
  return out;
}

const seg = (a: Pt, b: Pt, w: number, cls: string) => `<line class="${cls}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke-width="${w}"/>`;
const mirror = (p: Pt): Pt => [120 - p[0], p[1]];
const chain = (pts: Pt[], w: number, cls: string) => pts.slice(1).map((p, i) => seg(pts[i]!, p, w, cls)).join("");

export function bodyMapHtml(x: LimbInput) {
  const lv = jointLevels(x);
  const active = x.limb === "upper" ? UPPER : LOWER;
  const arm = Object.values(UPPER);
  const leg = Object.values(LOWER);
  const limbs =
    chain(arm.map(mirror), 13, "bm-limb") +
    chain(leg.map(mirror), 17, "bm-limb") +
    chain(arm, 13, x.limb === "upper" ? "bm-limb on" : "bm-limb") +
    chain(leg, 17, x.limb === "lower" ? "bm-limb on" : "bm-limb");
  const joints = Object.entries(active)
    .map(
      ([j, [cx, cy]]) =>
        `<g class="bm-j" data-joint="${j}" data-lv="${lv[j]}" role="button" tabindex="0" aria-label="${j}: ${LEVEL[lv[j]!]}. Open its findings">
          <circle class="bm-hit" cx="${cx}" cy="${cy}" r="14"/><circle class="bm-dot" cx="${cx}" cy="${cy}" r="7"/><title>${j}: ${LEVEL[lv[j]!]}</title></g>`,
    )
    .join("");
  const legend = [1, 2, 3].map((l) => `<span><i data-lv="${l}"></i>${LEVEL[l]}</span>`).join("");
  return `<div class="bodymap">
    <svg viewBox="0 0 120 262" aria-label="Body map of the ${x.limb === "upper" ? "right arm" : "right leg"} being assessed">
      <circle class="bm-body" cx="60" cy="22" r="14"/>
      <path class="bm-body" d="M44 40h32l12 12-4 52-6 40H42l-6-40-4-52z"/>
      ${limbs}${joints}
    </svg>
    <div class="bm-side">
      <p class="bm-title">Tap a joint</p>
      <p class="hint">It opens that joint's findings. Colour shows the worst finding recorded there.</p>
      <div class="bm-legend">${legend}</div>
    </div>
  </div>`;
}

/** Recolour the joints in place (used while typing, so nothing re-renders or animates). */
export function updateBodyMap(root: ParentNode, x: LimbInput) {
  const lv = jointLevels(x);
  root.querySelectorAll<SVGGElement>(".bm-j").forEach((g) => {
    const l = lv[g.dataset.joint!] ?? 0;
    g.dataset.lv = String(l);
    g.setAttribute("aria-label", `${g.dataset.joint}: ${LEVEL[l]}. Open its findings`);
    const t = g.querySelector("title");
    if (t) t.textContent = `${g.dataset.joint}: ${LEVEL[l]}`;
  });
}
