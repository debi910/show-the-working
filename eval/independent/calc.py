#!/usr/bin/env python3
"""Independent reference calculator for Gazette S.O. 6289(E) (18 Nov 2026),
Annexure I, Locomotor Disability, Section A (printed pp. 187-193).

For every case in cases.json it computes the whole-number disability % as a
range [lo, hi]. Every place the rules give an interval, or are silent, is
resolved by evaluating all readings listed in INTERPRETATIONS.md and taking
min / max. All arithmetic steps are monotone non-decreasing in their inputs,
so the low end is obtained from the low end of every open input and the high
end from the high end.

Standard library only. Usage: python3 calc.py  (writes results.json)
"""
import itertools
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- constants
# p.188 1.2.2(b)
UPPER_ROM_W = {"shoulder": 20, "elbow": 20, "wrist": 10, "hand": 40}
# p.192 2.1.2(b)
LOWER_ROM_W = {"hip": 35, "knee": 35, "ankle": 20}
# p.192 2.1.3(c) MRC grade -> % loss of strength (used for upper limb too: I-1)
MRC_LOSS = {0: 100, 1: 80, 2: 60, 3: 40, 4: 20, 5: 0}
# p.188/p.192 "mild - less than 1/3, moderate - up to 2/3, severe - almost total"
GRADE_FRAC = {"mild": (0.0, 1 / 3), "moderate": (1 / 3, 2 / 3), "severe": (2 / 3, 1.0)}
# p.190 1.3.3(b)(i) complete sensory loss per digit
DIGIT_SENS = {"thumb": 9, "index": 6, "middle": 5, "ring": 5, "little": 5}
# p.189 1.3.2 prehension
PREHENSION = {
    "lateralPinchLost": 5,
    "cylindricalLargeLost": 3, "cylindricalSmallLost": 3,
    "sphericalLargeLost": 3, "sphericalSmallLost": 3,
    "hookLost": 5,
}
OPPOSITION_PER_FINGER = 2

# Accompanying factors. Values are (lo, hi).
UPPER_EXTRAS = {  # p.190-191
    "deformity": {"functional": (3, 3), "nonFunctional": (6, 6)},
    "pain": {"mild": (3, 3), "moderate": (6, 6), "severe": (9, 9)},
    "sensationLoss": {"partial": (0, 6), "complete": (9, 9)},  # "Partial Loss - up to 6%"
    "complications": {"superficial": (3, 3), "deep": (6, 6)},
}
LOWER_EXTRAS = {  # p.193
    "deformity": {"functional": (3, 3), "nonFunctional": (6, 6)},
    "pain": {"mild": (3, 3), "moderate": (6, 6), "severe": (9, 9)},
    "sensationLoss": {"partial": (6, 6), "complete": (9, 9)},  # "Partial Loss - 6%" (fixed here)
    "complications": {"superficial": (3, 3), "deep": (6, 6)},
}
EXTRAS_CAP = 10


# ---------------------------------------------------------------- helpers
def combine(a, b, base=90.0):
    """a + b(base - a)/base with a = higher, b = lower (pp.189, 191)."""
    a, b = max(a, b), min(a, b)
    return a + b * (base - a) / base


def make_rounder(mode):
    if mode == "floor":
        return lambda x: math.floor(x + 1e-9)
    if mode == "ceil":
        return lambda x: math.ceil(x - 1e-9)
    if mode == "halfup":
        return lambda x: math.floor(x + 0.5 + 1e-9)
    raise ValueError(mode)


class Reading:
    """One complete reading of the rules for a given side of every interval."""

    def __init__(self, side, rmode, perstep, lower_merge="combine", short_mode=None):
        self.side = side            # 0 = low end of every interval, 1 = high end
        self.rnd = make_rounder(rmode)
        self.perstep = perstep      # round every intermediate figure too
        self.lower_merge = lower_merge
        # partial inches of shortening: lo side -> completed steps only, hi -> pro rata
        self.short_mode = short_mode or ("floor" if side == 0 else "prorata")

    def r(self, x):  # intermediate rounding (only when perstep)
        return self.rnd(x) if self.perstep else x

    def pick(self, pair):
        return pair[self.side]

    # ---- shared pieces
    def rom(self, rom, weights):
        tot = 0.0
        for joint, v in rom.items():
            w = weights[joint]
            if "lossPct" in v:
                tot += w * v["lossPct"] / 100.0
            else:
                tot += w * self.pick(GRADE_FRAC[v["grade"]])
        return self.r(min(tot, 90.0))

    def strength(self, strength):
        tot = 0.0
        for joint, grades in strength.items():
            if not grades:
                continue
            mean = sum(MRC_LOSS[g] for g in grades) / len(grades)
            tot += mean * 0.30
        return self.r(min(tot, 90.0))

    def activities(self, losses):  # Form A / Form B: 10 x 9%
        return self.r(min(sum(9.0 * x / 100.0 for x in losses), 90.0))

    def extras(self, extras, table):
        tot = 0.0
        for k, v in extras.items():
            tot += self.pick(table[k][v])
        return self.r(min(tot, EXTRAS_CAP))

    def shortening(self, inches, free, step, pts):
        beyond = max(0.0, inches - free)
        if self.short_mode == "floor":
            steps = math.floor(beyond / step + 1e-9)
        else:
            steps = beyond / step
        return self.r(steps * pts)

    # ---- upper extremity
    def upper(self, inp):
        rom = self.rom(inp.get("rom", {}), UPPER_ROM_W)
        stren = self.strength(inp.get("strength", {}))
        coord = self.activities(inp.get("coordination", []))
        arm = self.r(combine(combine(rom, stren), coord))

        p = inp.get("prehension", {})
        preh = OPPOSITION_PER_FINGER * p.get("oppositionFingersLost", 0)
        preh += sum(v for k, v in PREHENSION.items() if p.get(k))
        preh = self.r(min(preh, 30.0))

        sens = 0.0
        for digit, v in inp.get("handSensation", {}).items():
            full = DIGIT_SENS[digit]
            if v == "complete":
                sens += full
            elif v == "partial":
                sens += self.pick((0.0, full))
            else:
                sens += full * v["lossPct"] / 100.0
        sens = self.r(min(sens, 30.0))

        hstr = 20.0 * inp.get("gripLossPct", 0) / 100.0 + 10.0 * inp.get("pinchLossPct", 0) / 100.0
        hstr = self.r(min(hstr, 30.0))
        hand = self.r(min(preh + sens + hstr, 90.0))

        ext = self.r(combine(arm, hand))

        dom = 0.0
        if inp.get("dominantSide") and inp.get("onset") == "acquired" and ext > 0:
            dom = 5.0 if inp.get("onlyLesserFingers") else 10.0
        short = self.shortening(inp.get("shorteningInches", 0), 1.0, 1.0, 2.0)
        extra = self.extras(inp.get("extras", {}), UPPER_EXTRAS)
        total = min(ext + dom + short + extra, 100.0)
        parts = dict(rom=rom, strength=stren, coord=coord, arm=arm, prehension=preh,
                     sensation=sens, handStrength=hstr, hand=hand, extremity=ext,
                     dominance=dom, shortening=short, extras=extra)
        return total, parts

    # ---- lower extremity
    def lower(self, inp):
        rom = self.rom(inp.get("rom", {}), LOWER_ROM_W)
        stren = self.strength(inp.get("strength", {}))
        mob = self.r(combine(rom, stren))
        stab = self.activities(inp.get("stability", []))
        if self.lower_merge == "combine":
            ext = combine(mob, stab)
        elif self.lower_merge == "sum":
            ext = mob + stab
        else:
            raise ValueError(self.lower_merge)
        ext = self.r(ext)
        short = self.shortening(inp.get("shorteningInches", 0), 0.5, 0.5, 4.0)
        extra = self.extras(inp.get("extras", {}), LOWER_EXTRAS)
        total = min(ext + short + extra, 100.0)
        parts = dict(rom=rom, strength=stren, mobility=mob, stability=stab,
                     extremity=ext, shortening=short, extras=extra)
        return total, parts

    # ---- multiple disabilities (from news report, not these pages)
    def multiple(self, vals):
        counted = sorted((v for v in vals if v >= 25), reverse=True)
        if not counted:
            return 0.0, {"counted": []}
        acc = float(counted[0])
        for v in counted[1:]:
            acc = self.r(combine(acc, v, base=100.0))
        return min(acc, 100.0), {"counted": counted}

    def run(self, case):
        if "multiple" in case:
            t, parts = self.multiple(case["multiple"])
        elif case["input"]["limb"] == "upper":
            t, parts = self.upper(case["input"])
        else:
            t, parts = self.lower(case["input"])
        return t, self.rnd(t), parts


ROUND_MODES = ("floor", "halfup", "ceil")


def readings_for(case):
    lower = "input" in case and case["input"].get("limb") == "lower"
    merges = ("combine", "sum") if lower else ("combine",)
    for side, rmode, perstep, merge in itertools.product((0, 1), ROUND_MODES, (False, True), merges):
        yield (side, rmode, perstep, merge), Reading(side, rmode, perstep, merge)


def fmt(x):
    return ("%.2f" % x).rstrip("0").rstrip(".")


def evaluate(case):
    finals, exacts = [], {}
    for key, rd in readings_for(case):
        exact, final, parts = rd.run(case)
        finals.append(final)
        if not rd.perstep and rd.rnd is not None and key[1] == "halfup":
            exacts[(key[0], key[3])] = (exact, parts)
    lo, hi = min(finals), max(finals)

    notes = []
    if "multiple" in case:
        counted = exacts[(0, "combine")][1]["counted"]
        notes.append("from news report; counted (>=25%%): %s" % counted)
        notes.append("unrounded %s" % fmt(exacts[(0, "combine")][0]))
    else:
        inp = case["input"]
        if inp["limb"] == "upper":
            el, eh = exacts[(0, "combine")][0], exacts[(1, "combine")][0]
            pl, ph = exacts[(0, "combine")][1], exacts[(1, "combine")][1]
            notes.append("unrounded %s..%s" % (fmt(el), fmt(eh)))
            notes.append("arm %s..%s, hand %s..%s, dom +%s, short %s..%s, extras %s..%s" % (
                fmt(pl["arm"]), fmt(ph["arm"]), fmt(pl["hand"]), fmt(ph["hand"]),
                fmt(pl["dominance"]), fmt(pl["shortening"]), fmt(ph["shortening"]),
                fmt(pl["extras"]), fmt(ph["extras"])))
        else:
            cl, ch = exacts[(0, "combine")], exacts[(1, "combine")]
            sl, sh = exacts[(0, "sum")], exacts[(1, "sum")]
            notes.append("unrounded combine-formula %s..%s, plain-sum %s..%s" % (
                fmt(cl[0]), fmt(ch[0]), fmt(sl[0]), fmt(sh[0])))
            notes.append("mobility %s..%s, stability %s, short %s..%s, extras %s" % (
                fmt(cl[1]["mobility"]), fmt(ch[1]["mobility"]), fmt(cl[1]["stability"]),
                fmt(cl[1]["shortening"]), fmt(ch[1]["shortening"]), fmt(cl[1]["extras"])))
        notes.append("range spans rounding floor/half-up/ceil, final-only or per-step")
    return {"lo": int(lo), "hi": int(hi), "notes": "; ".join(notes)}


def main():
    with open(os.path.join(HERE, "cases.json")) as f:
        cases = json.load(f)
    out = {c["id"]: evaluate(c) for c in cases}
    with open(os.path.join(HERE, "results.json"), "w") as f:
        json.dump(out, f, indent=1)
    for cid, r in out.items():
        print(cid, r["lo"], r["hi"], "|", r["notes"])


if __name__ == "__main__":
    main()
