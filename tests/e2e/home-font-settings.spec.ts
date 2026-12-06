import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { readFileSync } from "node:fs";

const stamp = "2026-11-22T00:00:00Z";
const FONTS = {
  calligraphy: { label: "草书", family: "Liu Jian Mao Cao", asset: "LiuJianMaoCao-Regular" },
  xing: { label: "行书（志莽）", family: "Nexus Zhi Mang Xing", asset: "ZhiMangXing-Regular" },
  brush: { label: "毛笔楷书（马善政）", family: "Nexus Ma Shan Zheng", asset: "MaShanZheng-Regular" },
  sans: { label: "黑体", family: "Nexus Sans SC", asset: "NotoSansSC-Regular" },
  serif: { label: "宋体", family: "Nexus Serif SC", asset: "NotoSerifSC-Regular" },
  kai: { label: "楷体", family: "Nexus WenKai", asset: "LXGWWenKai-Regular" },
} as const;
type FontId = keyof typeof FONTS;
type Role = "admin" | "operator" | "viewer";
type FontResponse = { url: string; status: number };
const fontIds = Object.keys(FONTS) as FontId[];
const mixedName = "合成服务 Nexus";
const mixedDescription = "中文说明与 English description";
// These are the binary name-table values verified by check-font-assets.py,
// rather than assumptions that a CSS @font-face alias is the platform family.
const manifest = JSON.parse(readFileSync(new URL("../../src/client/fonts/manifest.json", import.meta.url), "utf8")) as {
  fonts: { id: FontId; family: string; postScriptName: string; assets: { file: string }[] }[];
};

async function fixture(page: Page, options: { role?: Role; initialFont?: FontId; authenticated?: boolean; serviceName?: string; eventMessage?: string; eventsGate?: Promise<void>; settingsGate?: (read: number) => Promise<void> } = {}) {
  let savedFont: FontId = options.initialFont || "calligraphy";
  let authenticated = options.authenticated !== false;
  const role = options.role || "admin";
  const writes: string[] = [];
  const requests: { path: string; method: string }[] = [];
  const fontResponses: FontResponse[] = [];
  let settingsReads = 0;
  page.on("response", response => {
    if (response.request().resourceType() === "font") fontResponses.push({ url: response.url(), status: response.status() });
  });
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url()).pathname;
    const method = request.method();
    requests.push({ path: url, method });
    if (method !== "GET") writes.push(method + " " + url);
    let payload: unknown;
    let status = 200;
    if (url === "/api/auth/status") payload = { bootstrapped: true };
    else if (url === "/api/auth/me") {
      status = authenticated ? 200 : 401;
      payload = authenticated ? { user: { id: 1, email: "font-fixture@example.test", role, createdAt: stamp } } : { error: "unauthorized" };
    } else if (url === "/api/auth/logout") { authenticated = false; payload = { ok: true }; }
    else if (url === "/api/auth/login") { authenticated = true; payload = { user: { id: 1, email: "font-fixture@example.test", role, createdAt: stamp } }; }
    else if (url === "/api/settings" && method === "GET") {
      status = authenticated ? 200 : 401;
      payload = authenticated ? { homeFont: savedFont } : { error: "unauthorized" };
      if (options.settingsGate) await options.settingsGate(++settingsReads);
    } else if (url === "/api/settings" && method === "PATCH") {
      if (role !== "admin" || !authenticated) { status = authenticated ? 403 : 401; payload = { error: "forbidden" }; }
      else { savedFont = request.postDataJSON().homeFont; payload = { homeFont: savedFont }; }
    } else if (url === "/api/groups") payload = { groups: [] };
    else if (url === "/api/services") payload = { services: [{
      id: 1, groupId: null, name: options.serviceName || mixedName, slug: "synthetic", description: mixedDescription, url: "https://example.test",
      healthUrl: null, icon: null, tags: ["中文标签 Nexus"], status: "unknown", latencyMs: null, lastCheckedAt: null,
      enabled: true, sortOrder: 0, createdAt: stamp, updatedAt: stamp,
    }] };
    else if (url === "/api/tasks") payload = { snapshot: { version: 1, mode: "live", observedAt: stamp, freshness: "fresh",
      tasks: [{ id: "font-task", sourceId: "font-source", name: "合成任务 Backup", serviceName: "合成服务 Nexus", kind: "cron", schedule: "0 3 * * *", timezone: "Asia/Shanghai", enabled: true, state: "unknown", lastStartedAt: null, lastFinishedAt: null, durationMs: null, exitCode: null, nextRunAt: null, nextRunKind: "unknown", sourceUpdatedAt: null, observedAt: stamp, freshness: "fresh" }],
      sources: [{ id: "font-source", name: "合成来源 Source", kind: "cron", status: "ok", completeness: "partial", observedAt: stamp, freshness: "fresh" }],
    } };
    else if (url === "/api/integrations") payload = { snapshot: { version: 1, mode: "unconfigured", observedAt: stamp, connections: [], available: [] } };
    else if (url === "/api/events") {
      if (options.eventsGate) await options.eventsGate;
      payload = { events: options.eventMessage ? [{ id: 1, serviceId: 1, type: "service.updated", message: options.eventMessage, metadata: {}, createdAt: stamp }] : [] };
    }
    else payload = { events: [] };
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(payload) });
  });
  // Font-response gates below intentionally keep resources pending; the UI
  // must remain testable before the document's resource load event settles.
  await page.goto("/#/manage/settings", { waitUntil: "domcontentloaded" });
  return { writes, requests, fontResponses, selectedFont: () => savedFont, setSavedFont: (font: FontId) => { savedFont = font; } };
}

function deferred() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}

function familyPattern(font: FontId) {
  // The fixed manifest family names contain only letters and spaces.
  return new RegExp(FONTS[font].family);
}

async function assertFaceLoaded(page: Page, font: FontId) {
  await expect.poll(() => page.evaluate(family => [...document.fonts].filter(face => face.family.replace(/["']/g, "") === family && face.status === "loaded").length, FONTS[font].family), { message: FONTS[font].label + " must have a loaded self-hosted FontFace" }).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

async function renderedFont(page: Page, browserName: string, selector: string, font: FontId) {
  const locator = page.locator(selector).first();
  await expect(locator).toBeVisible();
  await expect(locator).toHaveCSS("font-family", familyPattern(font));
  await assertFaceLoaded(page, font);
  const declared = await locator.evaluate(element => ({ family: getComputedStyle(element).fontFamily, text: element.textContent?.trim() }));
  if (browserName === "chromium") {
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      expect(nodeId, "component node must exist for platform-font inspection").toBeGreaterThan(0);
      const result = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      const used = result.fonts.filter(face => face.glyphCount > 0);
      expect(used.length, "text must produce rendered glyphs").toBeGreaterThan(0);
      const binaryNames = manifest.fonts.find(face => face.id === font)!;
      const allowedFamilies = ["calligraphy", "xing", "brush"].includes(font) ? [binaryNames.family, "Nexus Sans SC"] : [binaryNames.family];
      expect(used.some(face => face.familyName === binaryNames.family), "the selected bundled font must render at least one glyph").toBe(true);
      for (const face of used) {
        expect(face.isCustomFont, "rendered glyphs must use a bundled face").toBe(true);
        expect(allowedFamilies).toContain(face.familyName);
        if (face.familyName === binaryNames.family) expect(face.postScriptName).toBe(binaryNames.postScriptName);
      }
      return { selector, ...declared, engine: browserName, platformFonts: used };
    } finally { await cdp.detach(); }
  }
  // Firefox has no CDP platform-font API. Keep this evidence distinct: a loaded
  // local face, the component's declared family, and non-fallback text metrics.
  const metrics = await locator.evaluate((element, family) => {
    const context = document.createElement("canvas").getContext("2d")!;
    const sample = "中文字体 Nexus iiiMMMMWWWW 2026";
    context.font = '400 32px "' + family + '", monospace';
    const custom = context.measureText(sample).width;
    context.font = "400 32px monospace";
    return { custom, genericMonospace: context.measureText(sample).width };
  }, FONTS[font].family);
  expect(Math.abs(metrics.custom - metrics.genericMonospace)).toBeGreaterThan(0.5);
  return { selector, ...declared, engine: browserName, metrics, limitation: "Firefox evidence does not identify each rendered glyph's platform font; Chromium CDP supplies that check." };
}

async function noOverflow(page: Page) {
  await expect.poll(() => page.locator("dialog[open]").evaluateAll(dialogs =>
    dialogs.flatMap(dialog => dialog.getAnimations({ subtree: true })).every(animation => animation.playState !== "running"),
  )).toBe(true);
  const geometry = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, viewport: innerWidth }));
  expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.viewport);
  for (const dialog of await page.locator("dialog[open]").all()) {
    const geometry = await dialog.evaluate(element => {
      const box = (node: HTMLElement) => {
        const rect = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        return {
          tag: node.tagName, className: node.className, text: node.textContent?.trim().slice(0, 48),
          left: rect.left, right: rect.right, width: rect.width, scrollWidth: node.scrollWidth, clientWidth: node.clientWidth,
          boxSizing: style.boxSizing, cssWidth: style.width, padding: style.padding, border: style.borderWidth, overflow: style.overflow,
        };
      };
      return { ...box(element), descendants: [...element.querySelectorAll<HTMLElement>("*")].map(box) };
    });
    expect(geometry.scrollWidth, JSON.stringify(geometry)).toBeLessThanOrEqual(geometry.clientWidth);
  }
}

async function capture(page: Page, info: TestInfo, name: string) {
  const root = process.env.E2E_ARTIFACT_ROOT || "artifacts/home-font-settings";
  await mkdir(root, { recursive: true });
  await page.screenshot({ path: root + "/font-" + info.project.name + "-" + name + ".png", fullPage: true, animations: "disabled" });
}

for (const font of fontIds) {
  test("自托管" + FONTS[font].label + "真正渲染中文和Latin，保存后覆盖首页、管理正文和弹窗", async ({ page, browserName }, info) => {
    test.setTimeout(45_000);
    const state = await fixture(page, { initialFont: font === "calligraphy" ? "sans" : "calligraphy" });
    const choice = page.getByRole("combobox", { name: "界面字体", exact: true });
    await expect(choice).toBeVisible();
    await expect(choice.locator("option")).toHaveText(fontIds.map(id => FONTS[id].label));
    await choice.selectOption(font);
    const evidence = [await renderedFont(page, browserName, ".home-font-preview", font)];
    await page.getByRole("button", { name: "保存字体", exact: true }).click();
    await expect.poll(state.selectedFont).toBe(font);
    await expect(page.locator(".home-font-applied-status")).toContainText("已应用");
    await expect(page.locator("html")).toHaveAttribute("data-interface-font", font);
    evidence.push(await renderedFont(page, browserName, ".page-head h1", font));
    evidence.push(await renderedFont(page, browserName, ".page-head p", font));
    await page.reload();
    await expect(choice).toHaveValue(font);
    evidence.push(await renderedFont(page, browserName, ".page-head h1", font));
    await page.getByRole("main").getByRole("button", { name: "返回首页", exact: true }).click();
    await expect(page.locator(".nx-tile-name")).toHaveText(mixedName);
    evidence.push(await renderedFont(page, browserName, ".nx-tile-name", font));
    evidence.push(await renderedFont(page, browserName, ".nt-home-card-top h3", font));
    await capture(page, info, font + "-desktop");
    await page.locator(".nexus-card-details").click();
    await expect(page.getByRole("dialog", { name: mixedName, exact: true })).toBeVisible();
    evidence.push(await renderedFont(page, browserName, ".drawer-head h2", font));
    evidence.push(await renderedFont(page, browserName, ".drawer-head p", font));
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 320, height: 812 });
    if (font === "xing" || font === "brush") {
      await page.evaluate(() => {
        const sizes = [...document.querySelectorAll<HTMLElement>("body *")].map(element => [element, getComputedStyle(element).fontSize] as const);
        for (const [element, size] of sizes) element.style.fontSize = (parseFloat(size) * 2) + "px";
      });
    }
    await noOverflow(page);
    await page.locator(".nexus-card-details").click();
    await expect(page.getByRole("dialog", { name: mixedName, exact: true })).toBeVisible();
    await noOverflow(page);
    await capture(page, info, font + "-mobile");
    await page.keyboard.press("Escape");
    if (font === "xing" || font === "brush") {
      await page.goto("/#/manage/settings");
      await expect(choice).toHaveValue(font);
      await noOverflow(page);
      await capture(page, info, font + "-settings-mobile");
    }
    const requests = state.fontResponses.filter(response => response.url.includes(FONTS[font].asset));
    expect(requests.some(response => response.status === 200), "the selected preset must have successful local font requests").toBe(true);
    expect(state.fontResponses.every(response => new URL(response.url).origin === new URL(page.url()).origin)).toBe(true);
    expect(state.writes).toEqual(["PATCH /api/settings"]);
    await info.attach("actual-rendered-fonts", { body: JSON.stringify({ preset: font, requests, evidence }, null, 2), contentType: "application/json" });
  });
}

for (const role of ["operator", "viewer"] as const) {
  test(role + "可读取已应用字体，但不能改动全站设置", async ({ page, browserName }) => {
    const state = await fixture(page, { role, initialFont: "kai" });
    await expect(page.getByRole("combobox", { name: "界面字体", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "保存字体", exact: true })).toHaveCount(0);
    await expect(page.locator(".home-font-setting .setting-value")).toHaveText("楷体");
    await renderedFont(page, browserName, ".page-head p", "kai");
    expect(state.writes).toEqual([]);
  });
}

for (const font of ["sans", "serif", "kai"] as const) {
  test(FONTS[font].label + "扩展字分片真实加载并渲染龘而无系统字体回退", async ({ page, browserName }, info) => {
    const name = mixedName + " 龘";
    const state = await fixture(page, { initialFont: font, serviceName: name });
    await expect(page.locator("html")).toHaveAttribute("data-interface-font", font);
    await page.getByRole("main").getByRole("button", { name: "返回首页", exact: true }).click();
    await expect(page.locator(".nx-tile-name")).toHaveText(name);
    const evidence = await renderedFont(page, browserName, ".nx-tile-name", font);
    const extended = state.fontResponses.filter(response => response.url.includes(FONTS[font].asset + "-extended") && response.status === 200);
    expect(extended.length, "a glyph outside GB2312 must request the extended WOFF2 shard").toBeGreaterThan(0);
    await info.attach("extended-font-shard", { body: JSON.stringify({ preset: font, extended, evidence }, null, 2), contentType: "application/json" });
  });
}

test("禁用浏览器存储仍可从服务器读取、保存和重新加载界面字体", async ({ page, browserName }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    for (const name of ["getItem", "setItem", "removeItem"] as const) {
      Object.defineProperty(Storage.prototype, name, { configurable: true, value() { throw new DOMException("Synthetic blocked storage", "SecurityError"); } });
    }
  });
  const state = await fixture(page, { initialFont: "serif" });
  const choice = page.getByRole("combobox", { name: "界面字体", exact: true });
  await expect(choice).toHaveValue("serif");
  await choice.selectOption("kai");
  await page.getByRole("button", { name: "保存字体", exact: true }).click();
  await expect.poll(state.selectedFont).toBe("kai");
  await page.reload();
  await expect(choice).toHaveValue("kai");
  await renderedFont(page, browserName, ".page-head p", "kai");
  expect(errors).toEqual([]);
  expect(state.writes).toEqual(["PATCH /api/settings"]);
});

test("异步运行事件中的扩展字完成加载后才报告字体已应用", async ({ page }) => {
  const events = deferred();
  const extension = deferred();
  let extendedRequests = 0;
  await page.route("**/*NotoSansSC-Regular-extended*.woff2*", async route => {
    extendedRequests += 1;
    await extension.promise;
    await route.continue();
  });
  try {
    await fixture(page, { initialFont: "sans", eventMessage: "服务事件龘", eventsGate: events.promise });
    await expect(page.locator(".home-font-applied-status")).toContainText("黑体 · 已应用");
    events.release();
    await expect.poll(() => extendedRequests).toBeGreaterThan(0);
    await expect(page.locator("html")).toHaveAttribute("data-font-state", "loading");
    await expect(page.locator(".home-font-applied-status")).toContainText("黑体 · 字体加载中");
    extension.release();
    await expect(page.locator("html")).toHaveAttribute("data-font-state", "ready");
    await expect(page.locator(".home-font-applied-status")).toContainText("黑体 · 已应用");
    await page.getByRole("button", { name: "运行事件", exact: true }).click();
    await expect(page.locator(".event-list")).toContainText("服务事件龘");
  } finally {
    events.release();
    extension.release();
  }
});

test("字体网络等待期间不提前显示已应用，真实资源完成后才切换", async ({ page, browserName }) => {
  const pending = deferred();
  let intercepted = 0;
  await page.route("**/*NotoSerifSC*.woff2*", async route => {
    intercepted += 1;
    await pending.promise;
    await route.continue();
  });
  try {
    await fixture(page, { initialFont: "serif" });
    await expect.poll(() => intercepted).toBeGreaterThan(0);
    await expect(page.locator("html")).toHaveAttribute("data-font-state", "loading");
    await expect(page.locator("html")).not.toHaveAttribute("data-interface-font", "serif");
    await expect(page.locator(".home-font-applied-status")).toContainText("加载中");
    await expect(page.locator(".home-font-applied-status")).not.toContainText("已应用");
    pending.release();
    await expect(page.locator("html")).toHaveAttribute("data-font-state", "ready");
    await expect(page.locator("html")).toHaveAttribute("data-interface-font", "serif");
    await expect(page.locator(".home-font-applied-status")).toContainText("宋体 · 已应用");
    await renderedFont(page, browserName, ".page-head p", "serif");
  } finally { pending.release(); }
});

for (const font of ["kai", "xing", "brush"] as const) {
test(FONTS[font].label + "加载失败不能假报已应用，恢复网络后可重试真实资源", async ({ page, browserName }, info) => {
  let failing = true;
  let attempts = 0;
  const attemptedUrls: string[] = [];
  await page.route("**/*" + FONTS[font].asset + "*.woff2*", async route => {
    attempts += 1;
    attemptedUrls.push(route.request().url());
    if (failing) await route.abort("failed");
    else await route.continue();
  });
  const state = await fixture(page, { initialFont: font });
  await expect(page.locator("html")).toHaveAttribute("data-font-state", "error");
  await expect(page.locator("html")).not.toHaveAttribute("data-interface-font", font);
  await expect(page.locator(".home-font-applied-status")).toContainText("加载失败");
  await expect(page.locator(".home-font-applied-status")).not.toContainText("已应用");
  const failedAttempts = attempts;
  expect(failedAttempts).toBeGreaterThan(0);
  await page.getByRole("button", { name: "重试加载字体", exact: true }).click();
  await expect.poll(() => attempts).toBeGreaterThan(failedAttempts);
  await expect(page.locator("html")).toHaveAttribute("data-font-state", "error");
  const retryFailedAttempts = attempts;
  const failedUrls = new Set(attemptedUrls);
  failing = false;
  await page.getByRole("button", { name: "重试加载字体", exact: true }).click();
  await expect.poll(() => attempts).toBeGreaterThan(retryFailedAttempts);
  const retryUrls = attemptedUrls.filter(url => !failedUrls.has(url));
  expect(retryUrls.length).toBeGreaterThan(0);
  expect(retryUrls.every(url => new URL(url).searchParams.has("font-retry"))).toBe(true);
  await expect(page.locator("html")).toHaveAttribute("data-font-state", "ready");
  await expect(page.locator("html")).toHaveAttribute("data-interface-font", font);
  await expect(page.locator(".home-font-applied-status")).toContainText(FONTS[font].label + " · 已应用");
  const finalFaces = await page.evaluate(family => [...document.fonts].filter(face => face.family.replace(/["']/g, "") === family).map(face => face.status), FONTS[font].family);
  expect(finalFaces).toHaveLength(manifest.fonts.find(face => face.id === font)!.assets.length);
  expect(finalFaces).not.toContain("error");
  const evidence = await renderedFont(page, browserName, ".page-head p", font);
  expect(state.fontResponses.some(response => response.url.includes(FONTS[font].asset) && response.status === 200)).toBe(true);
  expect(state.writes).toEqual([]);
  await info.attach("font-network-retry", { body: JSON.stringify({ failedAttempts, retryFailedAttempts, attempts, retryUrls, finalFaces, evidence }, null, 2), contentType: "application/json" });
});
}

test("已应用字体缓存覆盖认证页，登录后服务器选择更新缓存并跨登出保留", async ({ page, browserName }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("font-cache-seeded")) {
      localStorage.setItem("nexus-interface-font", "kai");
      localStorage.setItem("font-cache-seeded", "true");
    }
  });
  const state = await fixture(page, { initialFont: "serif", authenticated: false });
  await expect(page.getByRole("heading", { name: "登录面板", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-interface-font", "kai");
  await renderedFont(page, browserName, ".nexus-auth h1", "kai");
  expect(state.requests.filter(request => request.path === "/api/settings")).toEqual([]);
  await page.getByLabel("邮箱", { exact: true }).fill("font-fixture@example.test");
  await page.getByLabel("密码", { exact: true }).fill("synthetic password");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-interface-font", "serif");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("nexus-interface-font"))).toBe("serif");
  await page.goto("/#/manage/settings");
  await page.getByRole("button", { name: "退出登录", exact: true }).click();
  await expect(page.getByRole("heading", { name: "登录面板", exact: true })).toBeVisible();
  await renderedFont(page, browserName, ".nexus-auth h1", "serif");
  const readsBeforeReload = state.requests.filter(request => request.path === "/api/settings").length;
  await page.reload();
  await expect(page.getByRole("heading", { name: "登录面板", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-interface-font", "serif");
  await renderedFont(page, browserName, ".nexus-auth h1", "serif");
  expect(state.requests.filter(request => request.path === "/api/settings")).toHaveLength(readsBeforeReload);
});

test("旧会话迟到的字体设置响应不能覆盖退出后的缓存或新登录选择", async ({ page, browserName }) => {
  const pending = deferred();
  const state = await fixture(page, { initialFont: "kai", settingsGate: read => read === 1 ? pending.promise : Promise.resolve() });
  try {
    await expect.poll(() => state.requests.filter(request => request.path === "/api/settings").length).toBe(1);
    await page.getByRole("button", { name: "退出登录", exact: true }).click();
    await expect(page.getByRole("heading", { name: "登录面板", exact: true })).toBeVisible();
    state.setSavedFont("sans");
    await page.getByLabel("邮箱", { exact: true }).fill("font-fixture@example.test");
    await page.getByLabel("密码", { exact: true }).fill("synthetic password");
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-interface-font", "sans");
    const oldResponse = page.waitForResponse(response => new URL(response.url()).pathname === "/api/settings");
    pending.release();
    await oldResponse;
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(page.locator("html")).toHaveAttribute("data-interface-font", "sans");
    expect(await page.evaluate(() => localStorage.getItem("nexus-interface-font"))).toBe("sans");
    await renderedFont(page, browserName, ".nx-tile-name", "sans");
  } finally { pending.release(); }
});

test("认证页忽略缓存中的任意字体URL，仅应用固定草书预设", async ({ page, browserName }) => {
  const unexpected: string[] = [];
  page.on("request", request => {
    if (request.url().includes("untrusted-font.invalid")) unexpected.push(request.url());
  });
  await page.addInitScript(() => {
    localStorage.setItem("nexus-interface-font", 'url("https://untrusted-font.invalid/arbitrary.woff2")');
  });
  const state = await fixture(page, { authenticated: false });
  await expect(page.getByRole("heading", { name: "登录面板", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-interface-font", "calligraphy");
  await renderedFont(page, browserName, ".nexus-auth h1", "calligraphy");
  expect(unexpected).toEqual([]);
  expect(state.requests.filter(request => request.path === "/api/settings")).toEqual([]);
});
