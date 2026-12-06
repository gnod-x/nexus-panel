import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/server/app.js";
import { Store } from "../../src/server/db.js";
import * as security from "../../src/server/security.js";

describe("admin directory export", () => {
  let store: Store;
  let app: ReturnType<typeof buildApp>;
  const cookies: Record<string, string> = {};

  beforeEach(async () => {
    store = new Store(":memory:");
    for (const role of ["admin", "operator", "viewer"] as const) {
      const user = store.createUser(`${role}@example.test`, `synthetic-${role}-password-hash`, role);
      const token = `synthetic-${role}-session-token`;
      store.saveSession(security.tokenHash(token), user.id, new Date(Date.now() + 60_000).toISOString());
      cookies[role] = `nexus_session=${token}`;
    }
    const group = store.createGroup({ name: "Infrastructure", slug: "infrastructure", color: "#123456", sortOrder: 30 });
    store.createService({
      groupId: group.id,
      name: "Dual address",
      slug: "dual-address",
      description: "Synthetic directory entry",
      publicUrl: "https://public.example.test/",
      internalUrl: "http://private.example.test/",
      healthUrl: "https://health.example.test/ready",
      icon: "server",
      tags: ["network", "core"],
      sortOrder: 8,
    });
    store.createService({
      name: "Unassigned service",
      slug: "unassigned-service",
      publicUrl: "https://unassigned.example.test/",
      sortOrder: 9,
    });
    store.createService({
      name: "Internal only",
      slug: "internal-only",
      publicUrl: null,
      internalUrl: "http://internal-only.example.test/",
      sortOrder: 10,
    });
    store.addEvent(null, "synthetic", "synthetic event body", { secret: "synthetic-event-secret" });
    app = buildApp(store);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    store.db.close();
    vi.restoreAllMocks();
  });

  it("requires admin access and marks the attachment as non-cacheable", async () => {
    expect((await app.inject({ method: "GET", url: "/api/export/directory" })).statusCode).toBe(401);
    for (const role of ["viewer", "operator"] as const) {
      const denied = await app.inject({ method: "GET", url: "/api/export/directory", headers: { cookie: cookies[role] } });
      expect(denied.statusCode).toBe(403);
    }
    const response = await app.inject({ method: "GET", url: "/api/export/directory", headers: { cookie: cookies.admin } });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["content-disposition"]).toBe('attachment; filename="nexus-panel-directory.json"');
    const data = response.json();
    expect(data).toMatchObject({ version: 1, groups: [{ name: "Infrastructure", slug: "infrastructure", color: "#123456" }] });
    expect(data.exportedAt).toEqual(expect.any(String));
    expect(new Date(data.exportedAt).toISOString()).toBe(data.exportedAt);
    expect(Object.keys(data.groups[0]).sort()).toEqual(["color", "name", "slug"]);
    expect(data.services[0]).toEqual({
      groupSlug: "infrastructure",
      name: "Dual address",
      slug: "dual-address",
      description: "Synthetic directory entry",
      url: "https://public.example.test/",
      publicUrl: "https://public.example.test/",
      internalUrl: "http://private.example.test/",
      healthUrl: "https://health.example.test/ready",
      icon: "server",
      tags: ["network", "core"],
    });
    expect(Object.keys(data.services[0]).sort()).toEqual([
      "description", "groupSlug", "healthUrl", "icon", "internalUrl", "name", "publicUrl", "slug", "tags", "url",
    ]);
    const internalExport = data.services.find((item: Record<string, unknown>) => item.slug === "internal-only");
    expect(internalExport).not.toHaveProperty("url");
    expect(internalExport).toMatchObject({
      publicUrl: null,
      internalUrl: "http://internal-only.example.test/",
    });
    const unassignedExport = data.services.find((item: Record<string, unknown>) => item.slug === "unassigned-service");
    expect(unassignedExport).not.toHaveProperty("groupSlug");
    const serialized = JSON.stringify(data);
    for (const privateValue of ["synthetic-admin-password-hash", "synthetic-viewer-session-token", "synthetic-event-secret", "synthetic event body", "sortOrder", "groupId", "passwordHash", "createdAt", "status"]) {
      expect(serialized).not.toContain(privateValue);
    }
  });

  it("round-trips directly through the Sun-Panel import schema into an empty store", async () => {
    vi.spyOn(security, "validateTargetUrl").mockImplementation(async (value) => new URL(value));
    const exported = await app.inject({ method: "GET", url: "/api/export/directory", headers: { cookie: cookies.admin } });
    const destination = new Store(":memory:");
    const destinationAdmin = destination.createUser("destination@example.test", "synthetic-destination-password-hash", "admin");
    const token = "synthetic-destination-session";
    destination.saveSession(security.tokenHash(token), destinationAdmin.id, new Date(Date.now() + 60_000).toISOString());
    const destinationApp = buildApp(destination);
    await destinationApp.ready();
    try {
      const imported = await destinationApp.inject({
        method: "POST",
        url: "/api/import/sun-panel",
        headers: { cookie: `nexus_session=${token}` },
        payload: exported.json(),
      });
      expect(imported.statusCode).toBe(200);
      expect(imported.json()).toEqual({ imported: { groups: 1, services: 3 } });
      expect(destination.listGroups()).toMatchObject([{ name: "Infrastructure", slug: "infrastructure", color: "#123456", sortOrder: 0 }]);
      const service = destination.listServices()[0]!;
      expect(service.groupId).toBe(destination.listGroups()[0]!.id);
      expect(service).toMatchObject({
        name: "Dual address",
        slug: "dual-address",
        publicUrl: "https://public.example.test/",
        internalUrl: "http://private.example.test/",
        healthUrl: "https://health.example.test/ready",
        tags: ["network", "core"],
      });
      const internalOnly = destination.listServices().find((item) => item.slug === "internal-only");
      expect(internalOnly).toMatchObject({
        publicUrl: null,
        internalUrl: "http://internal-only.example.test/",
        url: "http://internal-only.example.test/",
      });
      expect(internalOnly?.publicUrl).toBeNull();
      const unassigned = destination.listServices().find((item) => item.slug === "unassigned-service");
      expect(unassigned?.groupId).toBeNull();
    } finally {
      await destinationApp.close();
      destination.db.close();
    }
  });
});
