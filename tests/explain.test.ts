import { candidateEdits, explainFigure } from "../src/engine/explain";
import { legalRange, type LimbInput } from "../src/engine/engine";
import { sampleArm, sampleLeg } from "../src/samples";

const replay = (x: LimbInput, labels: string[]) => {
  const y = JSON.parse(JSON.stringify(x)) as LimbInput;
  const edits = candidateEdits(x);
  for (const l of labels) edits.find((e) => e.label === l)!.apply(y);
  return legalRange(y);
};

describe("explain a figure outside the legal range", () => {
  it("a figure inside the range needs no explanation", () => {
    expect(explainFigure(sampleArm(), 42).status).toBe("inside");
  });

  it("32% on the arm sample: single-finding hypotheses, including onset recorded as congenital", () => {
    const e = explainFigure(sampleArm(), 32);
    expect(e.status).toBe("explained");
    expect(e.hypotheses.every((h) => h.cost === 1)).toBe(true);
    expect(e.hypotheses.map((h) => h.edits[0]!.label)).toContain("Onset: acquired → congenital");
  });

  it("every hypothesis, replayed from scratch, really puts the figure inside the new range", () => {
    for (const [x, f] of [
      [sampleArm(), 32],
      [sampleArm(), 60],
      [sampleArm(), 95],
      [sampleLeg(), 20],
      [sampleLeg(), 70],
    ] as const) {
      const e = explainFigure(x, f);
      expect(e.status).toBe("explained");
      for (const h of e.hypotheses) {
        const r = replay(x, h.edits.map((d) => d.label));
        expect(r).toEqual(h.range);
        expect(f).toBeGreaterThanOrEqual(r.lo);
        expect(f).toBeLessThanOrEqual(r.hi);
      }
    }
  });

  it("no single change explains 60% on the arm sample (lowest cost is 2)", () => {
    const e = explainFigure(sampleArm(), 60);
    expect(e.hypotheses[0]!.cost).toBe(2);
    expect(e.hypotheses.every((h) => h.edits.every((d, i, a) => a.findIndex((o) => o.field === d.field) === i))).toBe(true);
  });

  it("says so when nothing within three changes explains the figure", () => {
    const e = explainFigure(sampleArm(), 10);
    expect(e.status).toBe("not-found");
    expect(e.hypotheses).toEqual([]);
  });
});
