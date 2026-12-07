import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { logger } from "../src/log.js";
import { createApp } from "../src/server.js";
import { at0750, makeDeps, openMiniDb } from "./helpers/tool-deps.js";

let db: Database.Database;
let server: Server;
let base: string;
const gtfsLoadedAt = new Date("2026-11-01T15:00:00Z");

beforeAll(async () => {
  db = await openMiniDb();
  const app = createApp({ ...makeDeps(db, at0750, null), mcpPath: "/mcp", gtfsLoadedAt });
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
});

async function rpc(method: string, params: Record<string, unknown> = {}) {
  const res = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return { status: res.status, body: (await res.json()) as { result?: Record<string, unknown> } };
}

describe("HTTP server", () => {
  it("lists the four tools over MCP", async () => {
    const { status, body } = await rpc("tools/list");
    expect(status).toBe(200);
    const names = (body.result?.["tools"] as { name: string }[]).map((t) => t.name).sort();
    expect(names).toEqual(["find_stop", "next_departures", "plan_trip", "service_alerts"]);
  });

  it("logs only tool, ms and ok for a tool call", async () => {
    const info = vi.spyOn(logger, "info");
    const { body } = await rpc("tools/call", { name: "next_departures", arguments: { stop: "7036" } });
    expect(JSON.stringify(body.result)).toContain("70 to Botany");
    const logged = info.mock.calls.map(([obj]) => obj as Record<string, unknown>);
    expect(logged).toHaveLength(1);
    expect(Object.keys(logged[0] ?? {}).sort()).toEqual(["ms", "ok", "tool"]);
    expect(logged[0]).toMatchObject({ tool: "next_departures", ok: true });
    info.mockRestore();
  });

  it("reports health with the GTFS load time", async () => {
    const res = await fetch(`${base}/health`);
    expect(await res.json()).toEqual({ ok: true, gtfsLoadedAt: gtfsLoadedAt.toISOString() });
  });

  it("rejects GET on the MCP path", async () => {
    expect((await fetch(`${base}/mcp`)).status).toBe(405);
  });
});
