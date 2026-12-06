import type { Group, Service } from "../server/types";

type OrderedName = { sortOrder: number; name: string };

export function compareBySortOrder(a: OrderedName, b: OrderedName): number {
  return a.sortOrder - b.sortOrder || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

export function sortGroups(groups: Group[]): Group[] {
  return [...groups].sort(compareBySortOrder);
}

export function sortServices(services: Service[]): Service[] {
  return [...services].sort(compareBySortOrder);
}

export function parseSortOrderInput(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return 0;
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed <= 100000 ? parsed : null;
}

export function planGroupMove(
  groups: Group[],
  groupId: number,
  direction: -1 | 1,
): { nextGroups: Group[]; updates: Array<{ id: number; sortOrder: number }> } | null {
  const ordered = sortGroups(groups);
  const index = ordered.findIndex((group) => group.id === groupId);
  const targetIndex = index + direction;
  if (index < 0 || targetIndex < 0 || targetIndex >= ordered.length) return null;

  const nextGroups = [...ordered];
  [nextGroups[index], nextGroups[targetIndex]] = [nextGroups[targetIndex]!, nextGroups[index]!];
  const first = ordered[index]!;
  const second = ordered[targetIndex]!;
  const directlySwapped = nextGroups.map((group) => ({
    ...group,
    sortOrder: group.id === first.id ? second.sortOrder :
      group.id === second.id ? first.sortOrder : group.sortOrder,
  }));
  const directOrder = sortGroups(directlySwapped).map((group) => group.id);
  const requestedOrder = nextGroups.map((group) => group.id);
  const normalize = first.sortOrder === second.sortOrder ||
    directOrder.some((id, position) => id !== requestedOrder[position]);

  const weighted = normalize
    ? nextGroups.map((group, position) => ({
      ...group,
      sortOrder: nextGroups.length <= 10001 ? position * 10 : position,
    }))
    : directlySwapped;

  const updates = weighted
    .filter((group) => group.sortOrder !== groups.find((item) => item.id === group.id)?.sortOrder)
    .map(({ id, sortOrder }) => ({ id, sortOrder }));
  return { nextGroups: weighted, updates };
}
