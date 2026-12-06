import type { IntegrationSnapshot } from "../shared/integrations";
import type { TaskSnapshot } from "../shared/tasks";
import type { Group, Service, ServiceEvent, User } from "../server/types";

const ASCII_SAMPLE = Array.from({ length: 95 }, (_, index) => String.fromCodePoint(index + 32)).join("");
const FONT_SAMPLE = `常用服务 · Nexus 工作台 中文字体 ${ASCII_SAMPLE}`;

export function collectFontText({
  user,
  services,
  groups,
  events,
  taskSnapshot,
  integrationSnapshot,
}: {
  user: User | null;
  services: Service[];
  groups: Group[];
  events: ServiceEvent[];
  taskSnapshot: TaskSnapshot | null;
  integrationSnapshot: IntegrationSnapshot | null;
}): string {
  const visibleText = [user?.email];
  for (const service of services) visibleText.push(service.name, service.description, ...service.tags);
  for (const group of groups) visibleText.push(group.name);
  for (const event of events) visibleText.push(event.message);
  for (const source of taskSnapshot?.sources ?? []) visibleText.push(source.name);
  for (const task of taskSnapshot?.tasks ?? []) visibleText.push(task.name, task.serviceName ?? "", task.schedule ?? "");
  for (const connection of integrationSnapshot?.connections ?? []) {
    visibleText.push(connection.name);
    for (const metric of connection.metrics) {
      visibleText.push(metric.label);
      if (typeof metric.value === "string") visibleText.push(metric.value);
    }
  }
  return [...new Set(Array.from(FONT_SAMPLE + visibleText.filter(Boolean).join("")))]
    .sort((left, right) => left.codePointAt(0)! - right.codePointAt(0)!)
    .join("");
}
