import { useEffect, useState } from "react";
import { HOME_FONTS, isHomeFontId, type HomeFontId } from "../shared/home-fonts";

export const INTERFACE_FONT_CACHE = "nexus-interface-font";
let fontRetrySequence = 0;

export function readInterfaceFont(): HomeFontId {
  try {
    const cached = localStorage.getItem(INTERFACE_FONT_CACHE);
    if (isHomeFontId(cached)) return cached;
  } catch { /* Browser storage is optional. */ }
  return "calligraphy";
}

export function cacheInterfaceFont(font: HomeFontId): void {
  try { localStorage.setItem(INTERFACE_FONT_CACHE, font); } catch { /* Session-only preference. */ }
}

// The first family is always a bundled face, never a user-supplied CSS value.
function faceFamily(font: HomeFontId): string {
  return (HOME_FONTS[font].family.split(",")[0] ?? "").trim();
}

// Replacing the rule removes its failed face and rejected load promise. Firefox
// exposes individual font-face descriptors as read-only through CSSOM.
export function retryInterfaceFonts(fonts: HomeFontId[]): void {
  const normalize = (family: string) => family.replace(/["']/g, "").trim();
  const families = new Set(fonts.map(font => normalize(faceFamily(font))));
  const retry = Date.now().toString(36) + "-" + (++fontRetrySequence).toString(36);
  const visit = (sheet: CSSStyleSheet | CSSGroupingRule) => {
    for (let index = 0; index < sheet.cssRules.length; index += 1) {
      const rule = sheet.cssRules[index];
      if (!rule) continue;
      if (rule instanceof CSSFontFaceRule && families.has(normalize(rule.style.fontFamily))) {
        const source = rule.style.getPropertyValue("src");
        const nextSource = source.replace(/url\((["']?)(.*?)\1\)/g, (match, quote: string, url: string) => {
          try {
            const next = new URL(url, rule.parentStyleSheet?.href ?? document.baseURI);
            if (next.origin !== location.origin) return match;
            next.searchParams.set("font-retry", retry);
            return "url(" + quote + next.href + quote + ")";
          } catch { return match; }
        });
        if (nextSource !== source) {
          const replacement = rule.cssText.replace(source, nextSource);
          sheet.insertRule(replacement, index + 1);
          sheet.deleteRule(index);
        }
      } else if ("cssRules" in rule) {
        visit(rule as CSSGroupingRule);
      }
    }
  };
  for (const sheet of document.styleSheets) {
    try { visit(sheet); } catch { /* Ignore unrelated inaccessible stylesheets. */ }
  }
}

export function useInterfaceFont(font: HomeFontId, text: string, retry: number, enabled = true) {
  const [result, setResult] = useState<{ font: HomeFontId; text: string; retry: number; state: "ready" | "error" } | null>(null);
  const current = result?.font === font && result.text === text && result.retry === retry;
  const state = !enabled ? "ready" : current && result ? result.state : "loading";
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const descriptor = "400 16px " + faceFamily(font);
    // Separate samples deliberately require both the Latin and Chinese faces.
    // Actual interface/data characters additionally request any extended slice.
    const samples = ["Nexus 2026", "常用服务工作台中文字体", text, document.body.textContent || "Nexus"];
    const loading = Promise.all(samples.map(async sample => {
      const faces = await document.fonts.load(descriptor, sample);
      if (!faces.length || faces.some(face => face.status !== "loaded") || !document.fonts.check(descriptor, sample)) {
        throw new Error("Bundled font did not load");
      }
    }));
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Font loading timed out")), 20_000);
    });
    void Promise.race([loading, timeout]).then(() => {
      if (!cancelled) setResult({ font, text, retry, state: "ready" });
    }).catch(() => {
      if (!cancelled) setResult({ font, text, retry, state: "error" });
    }).finally(() => clearTimeout(timer));
    return () => { cancelled = true; clearTimeout(timer); };
  }, [font, text, retry, enabled]);
  return state;
}
