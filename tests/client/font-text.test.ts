import { describe, expect, it } from "vitest";
import { collectFontText } from "../../src/client/font-text";
import type { Group, Service, ServiceEvent, User } from "../../src/server/types";
import type { IntegrationSnapshot } from "../../src/shared/integrations";
import type { TaskSnapshot } from "../../src/shared/tasks";

const user = { id: 1, email: "owner@example.test", role: "admin", createdAt: "2026-01-01T00:00:00.000Z" } as User;
const services = [
  { name: "Home", description: "主页面", tags: ["网络", "稳定"] },
  { name: "Storage", description: "文件服务", tags: ["存储"] },
] as Service[];
const groups = [{ name: "基础设施" }, { name: "媒体" }] as Group[];
const events = [{ message: "运行日志出现龘字" }, { message: "连接已恢复" }] as ServiceEvent[];
const tasks = {
  sources: [{ name: "系统定时器" }, { name: "应用计划" }],
  tasks: [
    { name: "快照采集", serviceName: "文件服务", schedule: "每 5 分钟" },
    { name: "更新状态", serviceName: null, schedule: "工作日" },
  ],
} as TaskSnapshot;
const integrations = {
  connections: [
    { name: "主测速", metrics: [{ label: "候选节点", value: 3 }, { label: "推荐说明", value: "链路正常" }] },
    { name: "影音统计", metrics: [{ label: "播放请求", value: 12 }] },
  ],
} as IntegrationSnapshot;

function collect(overrides: Partial<Parameters<typeof collectFontText>[0]> = {}) {
  return collectFontText({ user, services, groups, events, taskSnapshot: tasks, integrationSnapshot: integrations, ...overrides });
}

describe("stable interface-font text collection", () => {
  it("does not change when routes or data row ordering changes", () => {
    const original = collect();
    expect(collect({ services: [...services].reverse(), groups: [...groups].reverse(), events: [...events].reverse() })).toBe(original);
    expect(collect({ taskSnapshot: { ...tasks, tasks: [...tasks.tasks].reverse(), sources: [...tasks.sources].reverse() } })).toBe(original);
    expect(collect({ integrationSnapshot: { ...integrations, connections: [...integrations.connections].reverse() } })).toBe(original);
  });

  it("keeps a complete ASCII sample and includes rare business characters", () => {
    const output = collect();
    for (let codePoint = 32; codePoint <= 126; codePoint += 1) {
      expect(output).toContain(String.fromCodePoint(codePoint));
    }
    expect(output).toContain("龘");
    expect(Array.from(output)).toEqual([...new Set(Array.from(output))].sort((left, right) => left.codePointAt(0)! - right.codePointAt(0)!));
  });
});
