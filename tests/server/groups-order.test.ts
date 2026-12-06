import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/server/app.js";
import { Store } from "../../src/server/db.js";
import { tokenHash } from "../../src/server/security.js";

describe("group creation sort weights", () => {
  let store: Store;
  let app: ReturnType<typeof buildApp>;
  let cookie: string;

  beforeEach(async () => {
    store = new Store(":memory:");
    const user = store.createUser("group-admin@example.test", "synthetic-password-hash", "admin");
    const token = "synthetic-group-order-session";
    store.saveSession(tokenHash(token), user.id, new Date(Date.now() + 60_000).toISOString());
    cookie = `nexus_session=${token}`;
    app = buildApp(store);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    store.db.close();
  });

  it("accepts a valid sortOrder and persists the default when omitted", async () => {
    const sorted = await app.inject({ method: "POST", url: "/api/groups", headers: { cookie }, payload: { name: "Later", slug: "later", sortOrder: 42 } });
    expect(sorted.statusCode).toBe(201);
    expect(sorted.json().group.sortOrder).toBe(42);
    const defaulted = await app.inject({ method: "POST", url: "/api/groups", headers: { cookie }, payload: { name: "Default", slug: "default" } });
    expect(defaulted.statusCode).toBe(201);
    expect(defaulted.json().group.sortOrder).toBe(0);
  });

  it.each([-1, 1.5, 100001])("rejects invalid sortOrder %s", async (sortOrder) => {
    const response = await app.inject({ method: "POST", url: "/api/groups", headers: { cookie }, payload: { name: "Invalid", slug: `invalid-${String(sortOrder).replace(".", "-")}`, sortOrder } });
    expect(response.statusCode).toBe(400);
    expect(store.listGroups()).toEqual([]);
  });

  it("keeps importSchema stripping the supplied group sortOrder", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/import/sun-panel",
      headers: { cookie },
      payload: { groups: [{ name: "Imported", slug: "imported", sortOrder: 900 }], services: [] },
    });
    expect(response.statusCode).toBe(200);
    expect(store.listGroups()[0]?.sortOrder).toBe(0);
  });
});
