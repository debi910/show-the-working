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
