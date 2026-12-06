import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/server/app.js";
import { Store } from "../../src/server/db.js";

const validateTargetUrlMock = vi.hoisted(() => vi.fn());
vi.mock("../../src/server/security.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/server/security.js")>()),
  validateTargetUrl: validateTargetUrlMock,
}));

describe("Sun-Panel target validation", () => {
  let store: Store;
  let app: ReturnType<typeof buildApp>;
  let cookie: string;

  beforeEach(async () => {
    store = new Store(":memory:");
    app = buildApp(store);
    await app.ready();
    await app.inject({ method: "POST", url: "/api/auth/bootstrap", headers: { "content-type": "application/json" }, payload: { email: "admin@example.test", password: "correct horse battery staple" } });
    const login = await app.inject({ method: "POST", url: "/api/auth/login", headers: { "content-type": "application/json" }, payload: { email: "admin@example.test", password: "correct horse battery staple" } });
    const setCookie = login.headers["set-cookie"];
    cookie = (Array.isArray(setCookie) ? setCookie[0] : setCookie || "").split(";")[0]!;
    validateTargetUrlMock.mockReset();
    validateTargetUrlMock.mockImplementation(async (target: string) => new URL(target));
  });

  afterEach(async () => {
    await app.close();
    store.db.close();
    validateTargetUrlMock.mockReset();
  });

  const headers = () => ({ "content-type": "application/json", cookie });

  it("validates each duplicate public, internal, and health URL only once", async () => {
    const repeatedUrl = "https://router.example.test/";
    const response = await app.inject({
      method: "POST",
      url: "/api/import/sun-panel",
      headers: headers(),
      payload: {
        groups: [],
        services: [
          { name: "One", slug: "one", url: repeatedUrl, internalUrl: repeatedUrl, healthUrl: repeatedUrl },
          { name: "Two", slug: "two", url: repeatedUrl, internalUrl: repeatedUrl, healthUrl: repeatedUrl },
        ],
      },
    });

    expect(response.statusCode).toBe(200);
    expect(validateTargetUrlMock).toHaveBeenCalledTimes(1);
    expect(validateTargetUrlMock).toHaveBeenCalledWith(repeatedUrl);
  });

  it("limits concurrent unique URL validation to eight", async () => {
    let active = 0;
    let maximum = 0;
    validateTargetUrlMock.mockImplementation(async (target: string) => {
      active += 1;
      maximum = Math.max(maximum, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return new URL(target);
    });
    const services = Array.from({ length: 20 }, (_, index) => ({
      name: `Service ${index}`,
      slug: `service-${index}`,
      url: `https://service-${index}.example.test/`,
    }));

    const response = await app.inject({ method: "POST", url: "/api/import/sun-panel", headers: headers(), payload: { groups: [], services } });

    expect(response.statusCode).toBe(200);
    expect(maximum).toBeGreaterThan(1);
    expect(maximum).toBeLessThanOrEqual(8);
  });

  it("rejects an invalid target before writing any part of an import", async () => {
    validateTargetUrlMock.mockImplementation(async (target: string) => {
      if (target.includes("blocked")) throw new Error("blocked target");
      return new URL(target);
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/import/sun-panel",
      headers: headers(),
      payload: {
        groups: [{ name: "Imported group", slug: "imported-group" }],
        services: [{ name: "Blocked", slug: "blocked", url: "https://blocked.example.test/" }],
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_target" });
    expect(store.listGroups()).toHaveLength(0);
    expect(store.listServices()).toHaveLength(0);
    expect(store.listEvents()).toHaveLength(0);
  });
});
