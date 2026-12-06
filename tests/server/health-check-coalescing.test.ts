import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/server/app.js";
import { Store } from "../../src/server/db.js";
import { hashPassword, tokenHash } from "../../src/server/security.js";

const probeHealthMock = vi.hoisted(() => vi.fn());
vi.mock("../../src/server/health.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/server/health.js")>()),
  probeHealth: probeHealthMock,
}));

describe("same-service health check coalescing", () => {
  const previousAllowed = process.env.HEALTH_ALLOWED_CIDRS;
  let store: Store;
  let app: ReturnType<typeof buildApp>;

  afterEach(async () => {
    await app.close();
    store.db.close();
    probeHealthMock.mockReset();
    if (previousAllowed === undefined) delete process.env.HEALTH_ALLOWED_CIDRS;
    else process.env.HEALTH_ALLOWED_CIDRS = previousAllowed;
  });

  it("shares one probe, database write, and event across concurrent requests", async () => {
    process.env.HEALTH_ALLOWED_CIDRS = "192.168.1.0/24";
    store = new Store(":memory:");
    app = buildApp(store);
    const user = store.createUser("admin@example.test", hashPassword("long enough test password"), "admin");
    const service = store.createService({ name: "Router", slug: "router", url: "http://192.168.1.1" });
    const token = "concurrent-health-session";
    const cookie = `nexus_session=${token}`;
    store.saveSession(tokenHash(token), user.id, new Date(Date.now() + 60_000).toISOString());
    probeHealthMock.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return 204;
    });
    await app.ready();

    const request = () => app.inject({
      method: "POST",
      url: `/api/services/${service.id}/check`,
      headers: { cookie, "content-type": "application/json" },
      payload: {},
    });
    const [first, second] = await Promise.all([request(), request()]);

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(first.json()).toEqual(second.json());
    expect(probeHealthMock).toHaveBeenCalledTimes(1);
    expect(store.listEvents().filter((event) => event.type === "health_check")).toHaveLength(1);

    const third = await request();
    expect(third.statusCode).toBe(200);
    expect(probeHealthMock).toHaveBeenCalledTimes(2);
    expect(store.listEvents().filter((event) => event.type === "health_check")).toHaveLength(2);
  });
});
