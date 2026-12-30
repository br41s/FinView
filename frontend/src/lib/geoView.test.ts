import { describe, expect, it } from "vitest";

import { flyTargetId } from "./geoView";

describe("flyTargetId", () => {
  it("is the same after a poll that hands down a new array", () => {
    expect(flyTargetId("a", [{ id: "a" }])).toBe(flyTargetId("a", [{ id: "a" }, { id: "b" }]));
    expect(flyTargetId(null, [])).toBe(flyTargetId(null, [{ id: "b" }]));
  });

  it("goes back to the default view when the selection is filtered out", () => {
    expect(flyTargetId("a", [{ id: "b" }])).toBeNull();
  });
});
