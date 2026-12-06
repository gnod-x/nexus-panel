import { HOME_FONTS, HOME_FONT_IDS, type HomeFontId } from "../shared/home-fonts";
import type { User } from "../server/types";

export function SettingsPanel({
  user,
  dark,
  homeFont,
  homeFontDraft,
  homeFontStatus,
  fontState,
  previewState,
  homeFontLoading,
  homeFontSaving,
  favoritesCount,
  onToggleTheme,
  onFontDraftChange,
  onSaveFont,
  onRetryFonts,
  onManageGroups,
  onExportDirectory,
  exportingDirectory,
}: {
  user: User | null;
  dark: boolean;
  homeFont: HomeFontId;
  homeFontDraft: HomeFontId;
  homeFontStatus: string;
  fontState: "loading" | "ready" | "error";
  previewState: "loading" | "ready" | "error";
  homeFontLoading: boolean;
  homeFontSaving: boolean;
  favoritesCount: number;
  onToggleTheme: () => void;
  onFontDraftChange: (font: HomeFontId) => void;
  onSaveFont: () => void;
  onRetryFonts: () => void;
  onManageGroups: () => void;
  onExportDirectory: () => void;
  exportingDirectory: boolean;
}) {
  return (
    <section className="panel full-panel settings-panel">
      <div className="panel-head"><div><h2>设置</h2></div></div>
      <div className="settings-content">
        <div className="setting-row">
          <div><strong>当前账户</strong><span>{user?.email}</span></div>
          <span className="setting-value">{user?.role}</span>
        </div>
        <div className="setting-row">
          <div><strong>外观主题</strong><span>选择工作台的显示主题。</span></div>
          <button className="secondary" onClick={onToggleTheme}>{dark ? "深色模式" : "浅色模式"}</button>
        </div>
        <div className="setting-row home-font-setting">
          <div>
            <strong>界面字体</strong>
            <span>行书笔势舒展，毛笔楷书厚实易辨；时间与代码保留等宽字体。</span>
            <span className="home-font-applied-status" role="status" aria-live="polite">
              {homeFontLoading ? "正在读取界面字体设置…" : fontState === "loading" ? HOME_FONTS[homeFont].label + " · 字体加载中…" : fontState === "error" ? HOME_FONTS[homeFont].label + " · 字体加载失败，继续使用可用字体。" : HOME_FONTS[homeFont].label + " · 已应用"}
            </span>
            <span role="status" aria-live="polite">{homeFontStatus}</span>
            {(fontState === "error" || previewState === "error") && <button className="text-btn" onClick={onRetryFonts}>重试加载字体</button>}
          </div>
          {user?.role === "admin" ? (
            <div className="home-font-control">
              <div>
                <label className="sr-only" htmlFor="home-font-choice">界面字体</label>
                <select
                  id="home-font-choice"
                  value={homeFontDraft}
                  disabled={homeFontLoading || homeFontSaving}
                  onChange={(event) => onFontDraftChange(event.target.value as HomeFontId)}
                >
                  {HOME_FONT_IDS.map((font) => <option key={font} value={font}>{HOME_FONTS[font].label}</option>)}
                </select>
                <span className="home-font-preview" style={{ fontFamily: previewState === "ready" ? HOME_FONTS[homeFontDraft].family : undefined }}>
                  常用服务 · Nexus 工作台
                </span>
                <span className="home-font-preview-status" role="status" aria-live="polite">
                  {previewState === "loading" ? "预览字体加载中…" : previewState === "error" ? "预览字体加载失败，请重试。" : HOME_FONTS[homeFontDraft].label + " · 预览就绪"}
                </span>
              </div>
              <div className="home-font-save">
                <button className="secondary" onClick={onSaveFont} disabled={homeFontLoading || homeFontSaving || homeFontDraft === homeFont}>
                  {homeFontSaving ? "保存中…" : "保存字体"}
                </button>
                <span>保存后对所有账户生效。</span>
              </div>
            </div>
          ) : (
            <span className="setting-value">{HOME_FONTS[homeFont].label}</span>
          )}
        </div>
        <div className="setting-row">
          <div><strong>收藏服务</strong><span>收藏仅保存在当前浏览器中。</span></div>
          <span className="setting-value">{favoritesCount}</span>
        </div>
        <div className="setting-row">
          <div><strong>服务分组</strong><span>在分组管理中整理服务分类。</span></div>
          <button className="secondary" onClick={onManageGroups}>分组管理</button>
        </div>
        {user?.role === "admin" && (
          <div className="setting-row">
            <div><strong>目录导出</strong><span>导出当前分组与服务目录 JSON（不含账户、会话与运行快照；完整恢复仍需数据库备份）。</span></div>
            <button className="secondary" disabled={exportingDirectory} onClick={onExportDirectory}>
              {exportingDirectory ? "导出中…" : "导出目录"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
