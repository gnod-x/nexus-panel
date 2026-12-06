import { describe, expect, it } from "vitest";
import { Store } from "../../src/server/db.js";
import type { Group, Service } from "../../src/server/types.js";
import { parseSortOrderInput, planGroupMove, sortGroups, sortServices } from "../../src/client/directory-order.js";

function group(id: number, name: string, sortOrder: number): Group {
  return { id, name, slug: `group-${id}`, color: "#123456", sortOrder, createdAt: "" };
}

function service(id: number, name: string, sortOrder: number): Service {
  return {
    id, groupId: null, name, slug: `service-${id}`, description: "", url: "https://example.test",
    publicUrl: "https://example.test", internalUrl: null, healthUrl: null, icon: null, tags: [],
    status: "unknown", latencyMs: null, lastCheckedAt: null, enabled: true, sortOrder,
    createdAt: "", updatedAt: "",
  };
}

describe("directory ordering", () => {
  it("matches SQLite sort_order/name ordering and leaves its inputs untouched", () => {
    const store = new Store(":memory:");
    try {
      store.createGroup({ name: "Zebra", slug: "zebra", sortOrder: 4 });
      store.createGroup({ name: "Alpha", slug: "alpha", sortOrder: 4 });
      store.createGroup({ name: "First", slug: "first", sortOrder: 0 });
      const rows = store.listGroups();
      expect(sortGroups([...rows].reverse())).toEqual(rows);

      store.createService({ name: "Zulu", slug: "zulu", url: "https://zulu.example", sortOrder: 4 });
      store.createService({ name: "Beta", slug: "beta", url: "https://beta.example", sortOrder: 4 });
      store.createService({ name: "Earlier", slug: "earlier", url: "https://earlier.example", sortOrder: 0 });
      const services = store.listServices();
      expect(sortServices([...services].reverse())).toEqual(services);
      expect(rows.map((row) => row.name)).toEqual(["First", "Alpha", "Zebra"]);
    } finally {
      store.db.close();
    }
  });

  it("swaps unequal weights without renumbering unrelated groups", () => {
    const groups = [group(1, "Alpha", 0), group(2, "Beta", 10), group(3, "Gamma", 20)];
    const result = planGroupMove(groups, 3, -1)!;
    expect(result.nextGroups.map(({ id, sortOrder }) => [id, sortOrder])).toEqual([[1, 0], [3, 10], [2, 20]]);
    expect(result.updates).toEqual([{ id: 3, sortOrder: 10 }, { id: 2, sortOrder: 20 }]);
    expect(sortGroups(result.nextGroups).map((item) => item.id)).toEqual([1, 3, 2]);
  });

  it("normalizes equal adjacent weights in the moved order using ten point steps", () => {
    const groups = [group(1, "Alpha", 0), group(2, "Beta", 0), group(3, "Gamma", 0)];
    const result = planGroupMove(groups, 3, -1)!;
    expect(result.nextGroups.map(({ id, sortOrder }) => [id, sortOrder])).toEqual([[1, 0], [3, 10], [2, 20]]);
    expect(result.updates).toEqual([{ id: 3, sortOrder: 10 }, { id: 2, sortOrder: 20 }]);
  });

  it("normalizes when swapped weights would not represent the requested order", () => {
    const groups = [group(1, "Alpha", 0), group(2, "Beta", 10), group(3, "Gamma", 10)];
    const result = planGroupMove(groups, 3, -1)!;
    expect(sortGroups(result.nextGroups).map((item) => item.id)).toEqual([1, 3, 2]);
    expect(result.nextGroups.map((item) => item.sortOrder)).toEqual([0, 10, 20]);
  });

  it("returns null for missing groups and first/last boundary moves", () => {
    const groups = [group(1, "Alpha", 0), group(2, "Beta", 10)];
    expect(planGroupMove(groups, 1, -1)).toBeNull();
    expect(planGroupMove(groups, 2, 1)).toBeNull();
    expect(planGroupMove(groups, 99, 1)).toBeNull();
  });
});

describe("sort order input parsing", () => {
  it.each([
    ["", 0],
    ["   ", 0],
    ["0", 0],
    [" 42 ", 42],
    ["100000", 100000],
  ])("accepts decimal integer input %j", (value, expected) => {
    expect(parseSortOrderInput(value)).toBe(expected);
  });

  it.each(["1e2", "0x10", "-1", "1.5", "100001", "+2", "１２"])(
    "rejects non-decimal or out-of-range input %j",
    (value) => {
      expect(parseSortOrderInput(value)).toBeNull();
    },
  );
});
