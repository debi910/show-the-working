import { emptyLower, emptyUpper, LowerInput, UpperInput } from "./engine/engine";

// All samples are MADE UP to illustrate the rules. They are not any real person's findings.

export function sampleArm(): UpperInput {
  const x = emptyUpper();
  x.rom.shoulder = { grade: "moderate" };
  x.rom.elbow = { grade: "mild" };
  x.strength.shoulder = [3, 4];
  x.coordination = [50, 50, 25];
  x.gripLossPct = 20;
  x.dominantSide = true;
  x.onset = "acquired";
  return x;
}

export function sampleLeg(): LowerInput {
  const x = emptyLower();
  x.rom.knee = { grade: "moderate" };
  x.rom.ankle = { grade: "mild" };
  x.strength.knee = [4, 4];
  x.stability = [50, 50, 25];
  x.shorteningInches = 1;
  return x;
}

export const sampleMultiple = (): number[] => [40, 30];

// Two MADE-UP reports of the same arm, shaped like the 60% vs 32% story (not the real person's findings, which are not public).
export function sampleReportPair(): [UpperInput, UpperInput] {
  const first = emptyUpper();
  first.rom.shoulder = { grade: "severe" };
  first.rom.elbow = { grade: "moderate" };
  first.strength.shoulder = [2, 3];
  first.coordination = [50, 50, 25];
  first.gripLossPct = 40;
  first.dominantSide = true;
  first.onset = "acquired";
  const appeal = emptyUpper();
  appeal.rom.shoulder = { grade: "moderate" };
  appeal.rom.elbow = { grade: "mild" };
  appeal.strength.shoulder = [4, 4];
  appeal.coordination = [50, 25, 25];
  appeal.gripLossPct = 20;
  appeal.dominantSide = true;
  appeal.onset = "congenital";
  return [first, appeal];
}
