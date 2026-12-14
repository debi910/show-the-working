import { audit, combine, combineMultiple, emptyLower, emptyUpper, run, UpperInput } from "../src/engine/engine";

describe("combining formula", () => {
  it("matches a + b(90-a)/90 for two values", () => {
    expect(combine([45, 30], 90)).toBeCloseTo(60, 6);
  });
  it("is order-independent for three values", () => {
    expect(combine([10, 12, 18], 90)).toBeCloseTo(combine([18, 10, 12], 90), 9);
    expect(combine([10, 12, 18], 90)).toBeCloseTo(34.5333, 3);
  });
  it("multiple disabilities: Gazette example 40% + 30% = 58%", () => {
    expect(combineMultiple([40, 30]).whole).toBe(58);
  });
  it("multiple disabilities: conditions under 25% are ignored", () => {
    const r = combineMultiple([40, 20]);
    expect(r.ignored).toEqual([20]);
    expect(r.whole).toBe(40);
  });
});

function sampleArm(): UpperInput {
  const x = emptyUpper();
  x.rom.shoulder = { lossPct: 50 };
  x.strength.shoulder = [3, 3];
  x.coordination = [100, 100];
  x.prehension.hookLost = true;
  x.gripLossPct = 50;
  x.dominantSide = true;
  x.onset = "acquired";
  return x;
}

describe("upper extremity, fully measured (no discretion)", () => {
  it("computes each component by hand-checked arithmetic", () => {
    const r = run(sampleArm(), { pick: "mid" });
    const v = Object.fromEntries(r.steps.map((s) => [s.id, s.value]));
    expect(v["arm.rom"]).toBe(10); // 20 x 50%
    expect(v["arm.strength"]).toBe(12); // 40% x 0.30
    expect(v["arm.coord"]).toBe(18); // 2 x 9
    expect(v["arm"]).toBeCloseTo(34.53, 2);
    expect(v["hand"]).toBe(15); // hook 5 + grip 20 x 50%
    expect(v["extremity"]).toBeCloseTo(43.78, 2);
    expect(v["dominance"]).toBe(10);
    expect(r.exact).toBeCloseTo(53.78, 2);
  });
  it("gives a single-point range when nothing is discretionary", () => {
    const a = audit(sampleArm());
    expect(a.range).toEqual({ lo: 53, hi: 54 }); // 53.78 not whole: rounding rule unspecified
    expect(a.mid).toBe(54);
  });
  it("congenital onset removes the dominant-arm 10%", () => {
    const x = { ...sampleArm(), onset: "congenital" as const };
    expect(run(x, { pick: "mid" }).exact).toBeCloseTo(43.78, 2);
  });
  it("onset flip is reported as a deciding finding when it crosses 40", () => {
    const x = sampleArm();
    x.gripLossPct = 0; // hand = 5 -> extremity = 34.53 + 5*(55.47/90) = 37.61
    const a = audit(x);
    const onset = a.deciding.find((d) => d.id === "onset");
    expect(onset?.crosses40).toBe(true);
    expect(onset?.lo).toBe(38);
    expect(onset?.hi).toBe(48);
  });
});

describe("graded findings produce a legal range", () => {
  it("moderate shoulder ROM spans 1/3 to 2/3 of 20", () => {
    const x = emptyUpper();
    x.rom.shoulder = { grade: "moderate" };
    const a = audit(x);
    expect(a.loExact).toBeCloseTo(6.67, 2);
    expect(a.hiExact).toBeCloseTo(13.33, 2);
    expect(a.range).toEqual({ lo: 6, hi: 14 });
  });
  it("extras are capped at 10", () => {
    const x = emptyUpper();
    x.rom.elbow = { lossPct: 100 };
    x.extras = { pain: "severe", deformity: "nonFunctional" };
    const v = Object.fromEntries(run(x, { pick: "mid" }).steps.map((s) => [s.id, s.value]));
    expect(v["extras"]).toBe(10);
  });
  it("total is capped at 100", () => {
    const x = emptyUpper();
    x.rom = { shoulder: { lossPct: 100 }, elbow: { lossPct: 100 }, wrist: { lossPct: 100 }, hand: { lossPct: 100 } };
    x.dominantSide = true;
    x.extras = { pain: "severe" };
    expect(run(x, { pick: "mid" }).exact).toBe(100);
  });
});

describe("lower extremity", () => {
  it("uses hip 35 / knee 35 / ankle 20 and the 0.30 strength factor", () => {
    const x = emptyLower();
    x.rom.knee = { lossPct: 60 }; // 21
    x.strength.knee = [2]; // 60 x 0.3 = 18
    const v = Object.fromEntries(run(x, { pick: "mid" }).steps.map((s) => [s.id, s.value]));
    expect(v["leg.rom"]).toBe(21);
    expect(v["leg.strength"]).toBe(18);
    expect(v["mobility"]).toBeCloseTo(21 + (18 * 69) / 90, 2);
  });
  it("reports every reading of the unspecified mobility/stability merge", () => {
    const x = emptyLower();
    x.rom.knee = { lossPct: 60 };
    x.stability = [100, 100, 50]; // 22.5
    const a = audit(x);
    expect(a.lowerMergeReadings?.combine.hi).toBeLessThanOrEqual(a.lowerMergeReadings!.sum.hi);
    expect(a.deciding.some((d) => d.id === "lowerMerge")).toBe(true);
  });
  it("shortening: first half inch nil, then 4% per half inch; part units give a range", () => {
    const x = emptyLower();
    x.shorteningInches = 1.25; // 1.5 half-units beyond -> whole units 4, pro rata 6
    const a = audit(x);
    expect(a.range).toEqual({ lo: 4, hi: 6 });
  });
});

describe("board figure check", () => {
  it("flags figures outside the legal range", () => {
    const x = emptyUpper();
    x.rom.shoulder = { grade: "moderate" };
    const a = audit(x, [10, 30]);
    expect(a.boardCheck).toEqual([
      { figure: 10, verdict: "inside" },
      { figure: 30, verdict: "above" },
    ]);
  });
});
