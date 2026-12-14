// Every number in this file is transcribed from the Gazette of India, Extraordinary,
// Part II Sec. 3(ii), No. 6049, S.O. 6289(E) dated 18 Nov 2026 ("the Gazette"),
// Annexure I (Locomotor Disability), Section A, printed pages 187-193.
// Page numbers below are the Gazette's printed page numbers.

export interface Cite {
  page: number;
  clause: string;
  quote: string; // short paraphrase or exact phrase from the Gazette
}

export const SOURCE = {
  title: "Gazette of India, Extraordinary, S.O. 6289(E), 18 Nov 2026",
  url: "https://cdnbbsr.s3waas.gov.in/s3e58aea67b01fa747687f038dfde066f6/uploads/2026/12/20261201399308783.pdf",
  listing: "https://depwd.gov.in/en/documents/",
};

export const C = {
  extremityCap: { page: 187, clause: "1.1(f)", quote: "Total disability % will not exceed 100%." },
  wholeNumber: { page: 187, clause: "1.1(g)", quote: "Disability is to be certified as whole number and not as a fraction." },
  armTotal: { page: 188, clause: "1.2.1", quote: "Total value of the arm component assigned is 90%." },
  armRom: {
    page: 188,
    clause: "1.2.2(b)",
    quote: "Shoulder = up to 20%, Elbow = up to 20%, Wrist = up to 10%, Hands = up to 40%; extent: mild less than 1/3, moderate up to 2/3, severe almost total. Joints calculated separately and added.",
  },
  armStrength: {
    page: 188,
    clause: "1.2.3",
    quote: "MRC grades 0-5; mean % loss of muscle strength around a joint is multiplied by 0.30; joints added.",
  },
  armCoord: { page: 188, clause: "1.2.4", quote: "Coordinated activities total 90%; ten activities (Form A), each 9%." },
  armCombine: {
    page: 189,
    clause: "1.2.5",
    quote: "Arm component = combine ROM, muscle strength and coordinated activities with a + b(90 - a)/90.",
  },
  handTotal: { page: 189, clause: "1.3.1", quote: "Total value of hand component assigned is 90%." },
  prehension: {
    page: 189,
    clause: "1.3.2",
    quote: "Prehension 30%: opposition 8 (2 per finger), lateral pinch 5, cylindrical grasp 6 (3+3), spherical grasp 6 (3+3), hook grasp 5.",
  },
  handSensation: {
    page: 190,
    clause: "1.3.3",
    quote: "Sensation in hand 30%: complete loss thumb ray 9, index 6, middle 5, ring 5, little 5; partial loss by percentage.",
  },
  handStrength: { page: 190, clause: "1.3.4", quote: "Strength 30%: grip 20, pinch 10." },
  dominance: {
    page: 190,
    clause: "1.3.4 (bold note)",
    quote: "10% weightage added for significant involvement of the dominant upper extremity due to acquired conditions, not congenital; 5% if only little, ring or middle finger.",
  },
  upperShortening: { page: 190, clause: "1.3.4", quote: "Shortening of upper extremity: first 1 inch nil; each 1 inch beyond the first, 2%." },
  upperExtras: {
    page: 190,
    clause: "1.3.4 Additional weightage",
    quote: "Up to 10% total for deformity (3/6), pain (3/6/9), loss of sensation (partial up to 6, complete 9), complications (3/6).",
  },
  handCombine: { page: 191, clause: "1.3.5", quote: "Hand component = sum of prehension, sensation and strength." },
  extremityCombine: { page: 191, clause: "1.3.6", quote: "Arm and hand components combined with a + b(90 - a)/90." },
  lowerRom: {
    page: 192,
    clause: "2.1.2",
    quote: "ROM 90%: Hip up to 35%, Knee up to 35%, Ankle up to 20%; mild less than 1/3, moderate up to 2/3, severe almost total; joints added.",
  },
  lowerStrength: {
    page: 192,
    clause: "2.1.3",
    quote: "Muscle strength max 90%; MRC 0-5 maps to 100/80/60/40/20/0% loss; mean loss around a joint x 0.30; joints added.",
  },
  mobilityCombine: { page: 192, clause: "2.1.4", quote: "Mobility = combine ROM loss and strength loss with a + b(90 - a)/90." },
  stability: {
    page: 192,
    clause: "2.2",
    quote: "Stability 90%: ten activities (Form B), each 9%, valued by % loss of stability in that activity.",
  },
  lowerExtras: {
    page: 193,
    clause: "2.3",
    quote: "Shortening: first 1/2 inch nil, every 1/2 inch beyond 4%. Other extra points max 10% (excluding shortening): deformity 3/6, pain 3/6/9, sensation partial 6 / complete 9, complications 3/6.",
  },
  lowerMergeGap: {
    page: 192,
    clause: "2.1-2.3 (gap)",
    quote: "Pages 191-193 define mobility and stability components but do not say how the two are merged into one lower-extremity figure.",
  },
} satisfies Record<string, Cite>;

export const MRC_LOSS: Record<number, number> = { 0: 100, 1: 80, 2: 60, 3: 40, 4: 20, 5: 0 };

export const UPPER_ROM_WEIGHT = { shoulder: 20, elbow: 20, wrist: 10, hand: 40 } as const;
export const LOWER_ROM_WEIGHT = { hip: 35, knee: 35, ankle: 20 } as const;

// "mild - less than 1/3, moderate - up to 2/3, severe - almost total"
export const GRADE_FRACTION = {
  none: [0, 0],
  mild: [0, 1 / 3],
  moderate: [1 / 3, 2 / 3],
  severe: [2 / 3, 1],
} as const;

export const PREHENSION = {
  oppositionPerFinger: 2,
  lateralPinch: 5,
  cylindricalLarge: 3,
  cylindricalSmall: 3,
  sphericalLarge: 3,
  sphericalSmall: 3,
  hook: 5,
} as const;

export const SENSATION_DIGIT = { thumb: 9, index: 6, middle: 5, ring: 5, little: 5 } as const;

export const EXTRAS = {
  deformity: { none: 0, functional: 3, nonFunctional: 6 },
  pain: { none: 0, mild: 3, moderate: 6, severe: 9 },
  complications: { none: 0, superficial: 3, deep: 6 },
} as const;
