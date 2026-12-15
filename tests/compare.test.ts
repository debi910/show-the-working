import { compareAssessments } from "../src/engine/compare";
import { run } from "../src/engine/engine";
import { sampleArm, sampleLeg, sampleReportPair } from "../src/samples";

const mid = (x: Parameters<typeof run>[0]) => run(x, { pick: "mid", lowerMerge: "combine" }).exact;

describe("compare two assessments", () => {
  it("shares add up to the whole gap (efficiency)", () => {
    const [a, b] = sampleReportPair();
    const c = compareAssessments(a, b);
    const total = c.shares.reduce((s, x) => s + x.points, 0);
    expect(total).toBeCloseTo(c.gapExact, 1);
    expect(c.gapWhole).toBe(c.b.whole - c.a.whole);
  });

  it("swapping the two reports flips every share's sign", () => {
    const [a, b] = sampleReportPair();
    const ab = Object.fromEntries(compareAssessments(a, b).shares.map((s) => [s.field, s.points]));
    const ba = Object.fromEntries(compareAssessments(b, a).shares.map((s) => [s.field, s.points]));
    for (const k of Object.keys(ab)) expect(ba[k]).toBeCloseTo(-ab[k]!, 6);
  });

  it("one differing finding gets the whole gap", () => {
    const a = sampleArm();
    const b = sampleArm();
    b.onset = "congenital";
    const c = compareAssessments(a, b);
    expect(c.shares).toHaveLength(1);
    expect(c.shares[0]!.field).toBe("onset");
    expect(c.shares[0]!.points).toBeCloseTo(mid(b) - mid(a), 2);
  });

  it("identical reports: no shares, no gap", () => {
    const c = compareAssessments(sampleLeg(), sampleLeg());
    expect(c.shares).toEqual([]);
    expect(c.gapExact).toBe(0);
  });

  it("sample pair: onset is the largest single cause, and the two legal ranges do not overlap", () => {
    const [a, b] = sampleReportPair();
    const c = compareAssessments(a, b);
    expect(c.shares[0]!.field).toBe("onset");
    expect(c.shares[0]!.points).toBeCloseTo(-10, 6);
    expect(c.rangesOverlap).toBe(false);
  });

  it("refuses to compare an arm with a leg", () => {
    expect(() => compareAssessments(sampleArm(), sampleLeg())).toThrow();
  });
  it("sampled shares match exact Shapley (unbiased shuffle)", () => {
    const [a, b] = sampleReportPair();
    const exact = compareAssessments(a, b);
    const sampled = compareAssessments(a, b, 4000, 0);
    expect(sampled.exactShapley).toBe(false);
    for (const s of exact.shares) {
      const t = sampled.shares.find((x) => x.field === s.field)!;
      expect(Math.abs(t.points - s.points)).toBeLessThan(0.35);
    }
  });
});
