import { useId, useState } from "react";
import { X } from "lucide-react";
import type { Group, Service } from "../server/types";
import { actionError } from "./api";
import { Dialog } from "./Dialog";
import { parseSortOrderInput } from "./directory-order";

export function ServiceFormDialog({
  service,
  groups,
  onClose,
  onSave,
}: {
  service?: Service;
  groups: Group[];
  onClose: () => void;
  onSave: (data: Record<string, unknown>) => Promise<void>;
}) {
  const [name, setName] = useState(service?.name || ""),
    [slug, setSlug] = useState(service?.slug || ""),
    [publicUrl, setPublicUrl] = useState(service?.publicUrl ?? (service?.internalUrl ? "" : service?.url === "#" ? "" : service?.url || "")),
    [internalUrl, setInternalUrl] = useState(service?.internalUrl || ""),
    [description, setDescription] = useState(service?.description || ""),
    [healthUrl, setHealthUrl] = useState(service?.healthUrl || ""),
    [tags, setTags] = useState(service?.tags.join(", ") || ""),
    [groupId, setGroupId] = useState(String(service?.groupId || "")),
    [sortOrder, setSortOrder] = useState(String(service?.sortOrder ?? 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const helpId = useId();
  const title = service ? "编辑服务" : "添加服务";
  return (
    <Dialog label={title} onClose={() => { if (!busy) onClose(); }}>
      <form
        className="modal"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            const parsedSortOrder = parseSortOrderInput(sortOrder);
            if (parsedSortOrder === null) {
              setError("排序权重须为 0 至 100000 的整数。");
              return;
            }
            if (!publicUrl.trim() && !internalUrl.trim()) {
              setError("至少填写一个内网地址或公网/备用地址。");
              return;
            }
            await onSave({
              name, slug, publicUrl: publicUrl.trim() || null, internalUrl: internalUrl.trim() || null, description,
              healthUrl: healthUrl.trim() || null,
              groupId: groupId ? Number(groupId) : null,
              sortOrder: parsedSortOrder,
              tags: [...new Set(tags.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean))],
            });
          } catch (cause) {
            setError(actionError(cause, "保存失败，请稍后重试。"));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" aria-label="关闭" disabled={busy} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <label>
          名称
          <input
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          标识符
          <input
            required
            pattern="[a-z0-9\-]+"
            maxLength={96}
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />
        </label>
        <div className="modal-field">
          <label>
            访问地址
            <input type="url" aria-describedby={`${helpId}-public-url`} value={publicUrl} onChange={(e) => setPublicUrl(e.target.value)} placeholder="https://service.example" />
          </label>
          <span id={`${helpId}-public-url`} className="field-help">公网或备用地址，可留空；至少填写一个访问地址。</span>
        </div>
        <div className="modal-field">
          <label>
            内网优先地址（可选）
            <input type="url" aria-describedby={`${helpId}-internal-url`} value={internalUrl} onChange={(e) => setInternalUrl(e.target.value)} placeholder="http://service.local" />
          </label>
          <span id={`${helpId}-internal-url`} className="field-help">打开服务时优先使用此地址；若当前设备无法访问内网，可在服务详情中打开备用地址。</span>
        </div>
        <label>
          健康检查地址（可选）
          <input type="url" value={healthUrl} onChange={(e) => setHealthUrl(e.target.value)} />
        </label>
        <label>
          描述
          <input
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label>
          标签
          <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="网络, 监控" />
        </label>
        <div className="modal-field">
          <label>
            排序权重
            <input type="number" min={0} max={100000} step={1} inputMode="numeric" aria-describedby={`${helpId}-sort-order`} value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} />
          </label>
          <span id={`${helpId}-sort-order`} className="field-help">数字越小越靠前（0–100000），默认为 0。</span>
        </div>
        <label>
          分组
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">未分组</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="secondary" disabled={busy} onClick={onClose}>
            取消
          </button>
          <button className="primary" type="submit" disabled={busy}>
            保存服务
          </button>
        </div>
      </form>
    </Dialog>
  );
}
