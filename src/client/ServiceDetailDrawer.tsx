import { ArrowUpRight, RefreshCw, Settings, Star, X } from "lucide-react";
import type { Service } from "../server/types";
import { Dialog } from "./Dialog";
import { openServiceWithFallback, serviceFallbackUrl, servicePreferredUrl } from "./service-navigation";

type Status = Service["status"];

export function ServiceDetailDrawer({
  service,
  statusMeta,
  favorite,
  inManagement,
  canWrite,
  canDelete,
  checking,
  onClose,
  onToggleFavorite,
  onCheck,
  onManage,
  onEdit,
  onDelete,
}: {
  service: Service;
  statusMeta: Record<Status, { label: string; color: string }>;
  favorite: boolean;
  inManagement: boolean;
  canWrite: boolean;
  canDelete: boolean;
  checking: boolean;
  onClose: () => void;
  onToggleFavorite: () => void;
  onCheck: () => void;
  onManage: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <Dialog label={service.name} className="drawer-dialog" onClose={onClose}>
      <div className="drawer">
        <div className="drawer-head">
          <div>
            <div className="service-icon large">{service.icon || "SV"}</div>
            <div>
              <h2>{service.name}</h2>
              <p>{service.description}</p>
            </div>
          </div>
          <button className="icon-btn" aria-label="关闭服务详情" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="drawer-status">
          <span className={`status-pill ${statusMeta[service.status].color}`}>
            <i />
            {statusMeta[service.status].label}
          </span>
          <span className="latency">
            {service.latencyMs === null ? "—" : `${service.latencyMs} ms`}
          </span>
        </div>
        <div className="drawer-section">
          <h3>服务信息</h3>
          <dl>
            <dt>访问地址</dt>
            <dd>
              {(serviceFallbackUrl(service) || servicePreferredUrl(service)) ? (
                <a
                  className="service-link"
                  href={servicePreferredUrl(service) || serviceFallbackUrl(service) || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => { void openServiceWithFallback(event, service); }}
                >
                  打开服务 <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              ) : "未配置"}
              {service.internalUrl && (
                <>
                  <small className="service-address-note">优先打开内网地址；当前设备无法访问内网时可使用备用地址。</small>
                  {serviceFallbackUrl(service) && serviceFallbackUrl(service) !== service.internalUrl && (
                    <a className="service-link" href={serviceFallbackUrl(service)!} target="_blank" rel="noopener noreferrer">
                      打开备用地址 <ArrowUpRight size={13} aria-hidden="true" />
                    </a>
                  )}
                </>
              )}
            </dd>
            <dt>最后检查</dt>
            <dd>{service.lastCheckedAt ? new Date(service.lastCheckedAt).toLocaleString("zh-CN") : "从未检查"}</dd>
            <dt>标签</dt>
            <dd>
              <div className="tags">
                {service.tags.map((tag) => <span key={tag}>{tag}</span>)}
              </div>
            </dd>
          </dl>
        </div>
        <button
          className={`secondary wide favorite-toggle ${favorite ? "is-favorite" : ""}`}
          aria-label={favorite ? "取消收藏" : "收藏服务"}
          onClick={onToggleFavorite}
        >
          <Star size={15} fill={favorite ? "currentColor" : "none"} />
          {favorite ? "已收藏" : "收藏服务"}
        </button>
        {inManagement && canWrite && (
          <button className="primary wide" onClick={onCheck} disabled={checking}>
            <RefreshCw size={15} className={checking ? "spin" : ""} />
            {checking ? "检查中..." : "立即检查"}
          </button>
        )}
        {!inManagement && canWrite && <button className="secondary wide" onClick={onManage}><Settings size={15} aria-hidden="true" />管理此服务</button>}
        <div className="drawer-actions">
          {inManagement && canWrite && <button className="secondary" onClick={onEdit}>编辑</button>}
          {inManagement && canDelete && <button className="danger" onClick={onDelete}>删除</button>}
        </div>
      </div>
    </Dialog>
  );
}
