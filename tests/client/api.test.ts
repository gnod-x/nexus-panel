import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../../src/client/api";

afterEach(() => vi.unstubAllGlobals());

describe("client API response parsing", () => {
  it.each([502, 503])("returns a status-aware ApiError for an HTML %i page", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>gateway error</html>", { status })));
    await expect(api("/api/services")).rejects.toMatchObject({ status, code: "request_failed" });
  });

  it("uses a safe code for malformed error payloads and preserves server error codes", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response("[]", { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "invalid_input" }), { status: 400 })));
    await expect(api("/api/services")).rejects.toMatchObject({ status: 400, code: "request_failed" });
    await expect(api("/api/services")).rejects.toMatchObject({ status: 400, code: "invalid_input" });
  });

  it("identifies invalid JSON on a successful response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("not json", { status: 200 })));
    const error = await api("/api/services").catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 200, code: "invalid_response" });
  });
});
