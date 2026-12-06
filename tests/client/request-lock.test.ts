import { describe, expect, it } from "vitest";
import { RequestLock } from "../../src/client/request-lock.js";

describe("request lock generations", () => {
  it("rejects duplicate work and lets only the current request release the lock", () => {
    const lock = new RequestLock();
    const first = lock.begin();

    expect(first).not.toBeNull();
    expect(lock.begin()).toBeNull();
    expect(lock.isCurrent(first!)).toBe(true);
    expect(lock.release(first!)).toBe(true);
    expect(lock.isCurrent(first!)).toBe(false);
  });

  it("prevents a stale pre-logout completion from releasing a later request", () => {
    const lock = new RequestLock();
    const first = lock.begin()!;

    lock.invalidate();
    expect(lock.isCurrent(first)).toBe(false);
    expect(lock.release(first)).toBe(false);

    const second = lock.begin()!;
    expect(second).toBeGreaterThan(first);
    expect(lock.isCurrent(second)).toBe(true);
    expect(lock.release(first)).toBe(false);
    expect(lock.isCurrent(second)).toBe(true);
    expect(lock.release(second)).toBe(true);
  });
});
