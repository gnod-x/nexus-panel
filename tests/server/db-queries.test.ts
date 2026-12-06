import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Store } from "../../src/server/db.js";

describe("SQLite store query safety", () => {
  let store: Store;

  beforeEach(() => {
    store = new Store(":memory:");
  });

  afterEach(() => {
    store.db.close();
  });

  it("keeps schema version 2, sets a busy timeout, and indexes session expiry", () => {
    expect(store.db.pragma("user_version", { simple: true })).toBe(2);
    expect(store.db.pragma("busy_timeout", { simple: true })).toBe(5000);
    expect(store.db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name=?").get("idx_sessions_expires_at")).toBeTruthy();
  });

  it("counts grouped service statuses without scanning service rows", () => {
    store.createService({ name: "Healthy", slug: "healthy", url: "https://healthy.example" });
    const offline = store.createService({ name: "Offline", slug: "offline", url: "https://offline.example" });
    store.updateService(offline.id, { status: "offline" });
    store.createService({ name: "Unknown", slug: "unknown", url: "https://unknown.example" });
    (store as unknown as { listServices: () => never }).listServices = () => { throw new Error("full row scan"); };

    expect(store.overview().counts).toEqual({ total: 3, healthy: 0, degraded: 0, offline: 1, unknown: 2 });
  });

  it("updates only allowlisted group columns and ignores undefined values", () => {
    const group = store.createGroup({ name: "Original", slug: "original", color: "#123456" });
    store.updateGroup(group.id, { name: undefined, sortOrder: 4 } as Partial<{ name: string; slug: string; color: string; sortOrder: number }>);
    store.updateGroup(group.id, { "name; DROP TABLE groups;--": "bad" } as unknown as Partial<{ name: string; slug: string; color: string; sortOrder: number }>);
    expect(store.getGroup(group.id)).toMatchObject({ name: "Original", slug: "original", color: "#123456", sortOrder: 4 });
    expect(store.listGroups()).toHaveLength(1);

    const service = store.createService({ name: "Keep description", slug: "keep-description", description: "retained", url: "https://service.example" });
    store.updateService(service.id, { description: undefined });
    expect(store.getService(service.id)?.description).toBe("retained");
  });
});
