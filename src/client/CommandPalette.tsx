import { useEffect, useId, useLayoutEffect, useMemo, useState, type KeyboardEvent } from "react";
import { ChevronRight, Search, X } from "lucide-react";
import type { Service } from "../server/types";
import { Dialog } from "./Dialog";
import { moveActiveIndex } from "./command-palette-navigation";

export function CommandPalette({
  services,
  onClose,
  onOpen,
}: {
  services: Service[];
  onClose: () => void;
  onOpen: (service: Service) => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const id = useId();
  const rows = useMemo(() => services
    .filter((service) =>
      `${service.name} ${service.description} ${service.tags.join(" ")}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .slice(0, 8), [services, query]);
  const safeActiveIndex = rows.length ? Math.min(activeIndex, rows.length - 1) : 0;
  const resultKey = rows.map((service) => service.id).join(",");
  const optionId = (index: number) => `${id}-option-${index}`;

  useLayoutEffect(() => {
    setActiveIndex(0);
  }, [resultKey]);

  useEffect(() => {
    if (rows.length) {
      document.getElementById(optionId(safeActiveIndex))?.scrollIntoView({ block: "nearest" });
    }
  }, [safeActiveIndex, resultKey]);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (!rows.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => moveActiveIndex(index, 1, rows.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => moveActiveIndex(index, -1, rows.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const selected = rows[safeActiveIndex];
      if (selected) onOpen(selected);
    }
  }

  return (
    <Dialog label="搜索服务" className="command-dialog" onClose={onClose}>
      <div className="command-palette">
        <div className="command-input">
          <Search size={17} />
          <input
            autoFocus
            aria-label="服务搜索关键词"
            role="combobox"
            aria-expanded={rows.length > 0}
            aria-autocomplete="list"
            aria-controls={`${id}-results`}
            aria-activedescendant={rows[safeActiveIndex] ? optionId(safeActiveIndex) : undefined}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="搜索服务..."
          />
          <button type="button" className="icon-btn" aria-label="关闭搜索" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="command-results" id={`${id}-results`} role="listbox" aria-label="搜索结果">
          {rows.map((service, index) => (
            <button
              key={service.id}
              id={optionId(index)}
              type="button"
              role="option"
              aria-selected={index === safeActiveIndex}
              className={index === safeActiveIndex ? "is-active" : ""}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => onOpen(service)}
            >
              <div className="service-icon">{service.icon || "SV"}</div>
              <div>
                <strong>{service.name}</strong>
                <span>{service.description}</span>
              </div>
              <ChevronRight size={15} />
            </button>
          ))}
          {rows.length === 0 && <div className="command-empty">没有匹配的服务</div>}
        </div>
      </div>
    </Dialog>
  );
}
