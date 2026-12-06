import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { Store } from "../../src/server/db.js";

describe("database migrations", () => {
  let directory: string | undefined;

  afterEach(() => {
    if (directory) fs.rmSync(directory, { recursive: true, force: true });
    directory = undefined;
  });

  it("migrates legacy URLs to publicUrl and preserves internal-only services", () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-panel-db-"));
    const filename = path.join(directory, "nexus.db");

    const legacy = new Database(filename);
    legacy.exec(`
      CREATE TABLE services (
        id INTEGER PRIMARY KEY, group_id INTEGER, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL DEFAULT '', url TEXT NOT NULL, health_url TEXT, icon TEXT,
        tags TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'unknown', latency_ms INTEGER,
        last_checked_at TEXT, enabled INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      INSERT INTO services (name, slug, url, created_at, updated_at)
      VALUES ('Legacy', 'legacy', 'https://legacy.example/', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
    `);
    legacy.pragma("user_version = 1");
    legacy.close();

    const reopened = new Store(filename);
    expect(reopened.db.pragma("user_version", { simple: true })).toBe(2);
    expect(reopened.listServices()[0]).toMatchObject({ url: "https://legacy.example/", publicUrl: "https://legacy.example/", internalUrl: null });
    const internal = reopened.createService({ name: "LAN", slug: "lan", internalUrl: "http://192.168.1.20:8080/" });
    expect(internal).toMatchObject({ url: "http://192.168.1.20:8080/", publicUrl: null, internalUrl: "http://192.168.1.20:8080/" });
    reopened.db.close();
  });
});
