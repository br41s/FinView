import { describe, expect, it } from "vitest";

import { retarget, rowShifts, tweenValue } from "./motion";

const settled = (to: number | null) => ({ from: to, to, progress: 1 });

describe("tweenValue", () => {
  it("ends on the exact figure", () => {
    expect(tweenValue({ from: 0.1, to: 5950.37, progress: 1 })).toBe(5950.37);
  });

  it("stays between the two figures on the way", () => {
    const v = tweenValue({ from: 100, to: 200, progress: 0.5 })!;
    expect(v).toBeGreaterThan(100);
    expect(v).toBeLessThan(200);
  });
});

describe("retarget", () => {
  it("animates between two known figures", () => {
    expect(retarget(settled(100), 120)).toEqual({ from: 100, to: 120, progress: 0 });
  });

  it("never animates from or to an unknown figure", () => {
    expect(tweenValue(retarget(settled(null), 120))).toBe(120);
    expect(tweenValue(retarget(settled(120), null))).toBeNull();
  });

  it("never counts through zero", () => {
    expect(tweenValue(retarget(settled(800), -700))).toBe(-700);
    expect(tweenValue(retarget(settled(-1), 0))).toBe(0);
  });

  it("continues from what is on screen when the target changes midway", () => {
    const midway = { from: 100, to: 200, progress: 0.5 };
    expect(retarget(midway, 300).from).toBe(tweenValue(midway));
  });
});

describe("rowShifts", () => {
  it("returns only rows that were there before and moved", () => {
    const before = new Map([["a", 0], ["b", 40], ["c", 80]]);
    const after = new Map([["b", 0], ["a", 40], ["c", 80], ["d", 120]]);
    expect([...rowShifts(before, after)]).toEqual([["b", 40], ["a", -40]]);
  });
});
