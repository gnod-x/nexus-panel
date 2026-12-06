import { describe, expect, it } from "vitest";
import { moveActiveIndex } from "../../src/client/command-palette-navigation";

describe("command palette keyboard selection", () => {
  it("wraps in either direction and handles an empty result list", () => {
    expect(moveActiveIndex(0, -1, 3)).toBe(2);
    expect(moveActiveIndex(2, 1, 3)).toBe(0);
    expect(moveActiveIndex(0, 1, 0)).toBe(0);
  });
});
