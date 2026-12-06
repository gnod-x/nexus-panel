export const HOME_FONT_IDS = ["calligraphy", "xing", "brush", "sans", "serif", "kai"] as const;

export type HomeFontId = typeof HOME_FONT_IDS[number];

export const DEFAULT_HOME_FONT: HomeFontId = "calligraphy";

export function isHomeFontId(value: unknown): value is HomeFontId {
  return typeof value === "string" && (HOME_FONT_IDS as readonly string[]).includes(value);
}

export const HOME_FONTS: Record<HomeFontId, { label: string; family: string }> = {
  calligraphy: { label: "草书", family: '"Liu Jian Mao Cao", "Nexus Sans SC", sans-serif' },
  xing: { label: "行书（志莽）", family: '"Nexus Zhi Mang Xing", "Nexus Sans SC", cursive' },
  brush: { label: "毛笔楷书（马善政）", family: '"Nexus Ma Shan Zheng", "Nexus Sans SC", cursive' },
  sans: { label: "黑体", family: '"Nexus Sans SC", sans-serif' },
  serif: { label: "宋体", family: '"Nexus Serif SC", "Nexus Sans SC", serif' },
  kai: { label: "楷体", family: '"Nexus WenKai", "Nexus Sans SC", serif' },
};
