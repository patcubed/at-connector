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
const privacyText = "# Privacy\n\nNothing is stored.\n";
const termsText = "# Terms\n\nUse it kindly.\n";

beforeAll(async () => {
  db = await openMiniDb();
  const app = createApp({ ...makeDeps(db, at0750, null), mcpPath: "/mcp", gtfsLoadedAt, privacyText, termsText });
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
  it("serves the public setup page with the connector URL and data credits", async () => {
    const res = await fetch(base);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("cache-control")).toContain("no-transform");
    const html = await res.text();
    expect(html).toContain("https://transit.patcubed.com/mcp");
    expect(html).toContain("Not affiliated with or endorsed by Auckland Transport.");
    expect(html).toContain("Uses Auckland Transport open data.");
    expect(html).toContain('href="https://www.openstreetmap.org/copyright"');
    expect(html).toContain("© OpenStreetMap contributors (ODbL)");
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="mailto:me@patcubed.com"');
  });

  it.each([
    ["/site.css", "text/css"],
    ["/copy.js", "javascript"],
  ])("serves the homepage asset %s", async (path, type) => {
    const res = await fetch(`${base}${path}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain(type);
  });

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

  it("reports health with the GTFS load time and unchecked OTP when no probe is set", async () => {
    const res = await fetch(`${base}/health`);
    expect(await res.json()).toEqual({
      ok: true,
      gtfsLoadedAt: gtfsLoadedAt.toISOString(),
      otp: "unchecked",
    });
  });

  it.each([
    ["/favicon.svg", "image/svg+xml"],
    ["/favicon.ico", "image/vnd.microsoft.icon"],
    ["/icon-192.png", "image/png"],
  ])("serves %s as %s with a day of caching", async (path, type) => {
    const res = await fetch(`${base}${path}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain(type);
    expect(res.headers.get("cache-control")).toBe("public, max-age=86400");
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(100);
  });

  it("omits server icons when no public URL is configured", async () => {
    const { body } = await rpc("initialize", initParams);
    const info = body.result?.["serverInfo"] as Record<string, unknown>;
    expect(info["icons"]).toBeUndefined();
  });

  it("serves the terms of use as plain text", async () => {
    const res = await fetch(`${base}/terms`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(await res.text()).toBe(termsText);
  });

  it("has no OpenAI domain challenge when none is configured", async () => {
    const res = await fetch(`${base}/.well-known/openai-apps-challenge`);
    expect(res.status).toBe(404);
  });

  it("marks every tool read-only, non-destructive and closed-world", async () => {
    const { body } = await rpc("tools/list", {});
    const tools = body.result?.["tools"] as { name: string; annotations: Record<string, unknown> }[];
    expect(tools.map((t) => t.name).sort()).toEqual(["find_stop", "next_departures", "plan_trip", "service_alerts"]);
    for (const tool of tools) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    }
  });

  it("serves the privacy policy as plain text", async () => {
    const res = await fetch(`${base}/privacy`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(await res.text()).toBe(privacyText);
  });
});

const initParams = {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "test", version: "1" },
};

describe("server icons with a public URL", () => {
  it("advertises absolute icon URLs and a website in serverInfo", async () => {
    const app = createApp({
      ...makeDeps(db, at0750, null),
      mcpPath: "/mcp",
      gtfsLoadedAt,
      privacyText,
      termsText,
      publicUrl: "https://transit.example.com",
    });
    const s = await new Promise<Server>((resolve) => {
      const srv = app.listen(0, () => resolve(srv));
    });
    try {
      const res = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/mcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: initParams }),
      });
      const body = (await res.json()) as { result: { serverInfo: Record<string, unknown> } };
      expect(body.result.serverInfo["icons"]).toEqual([
        { src: "https://transit.example.com/favicon.svg", mimeType: "image/svg+xml", sizes: ["any"] },
        { src: "https://transit.example.com/icon-192.png", mimeType: "image/png", sizes: ["192x192"] },
      ]);
      expect(body.result.serverInfo["websiteUrl"]).toBe("https://transit.example.com");
    } finally {
      await new Promise((resolve) => s.close(resolve));
    }
  });
});

describe("health with an OTP probe", () => {
  async function healthWith(otpHealth: { check: () => Promise<"ok" | "down"> }) {
    const app = createApp({
      ...makeDeps(db, at0750, null),
      mcpPath: "/mcp",
      gtfsLoadedAt,
      privacyText,
      termsText,
      otpHealth,
    });
    const s = await new Promise<Server>((resolve) => {
      const srv = app.listen(0, () => resolve(srv));
    });
    try {
      const res = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/health`);
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    } finally {
      await new Promise((resolve) => s.close(resolve));
    }
  }

  it("returns only ok, gtfsLoadedAt and otp", async () => {
    const { status, body } = await healthWith({ check: async () => "ok" });
    expect(status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(["gtfsLoadedAt", "ok", "otp"]);
    expect(body["otp"]).toBe("ok");
  });

  it("stays 200 with otp down", async () => {
    const { status, body } = await healthWith({ check: async () => "down" });
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, otp: "down" });
  });

  it("reports down without leaking details when the probe throws", async () => {
    const { status, body } = await healthWith({
      check: async () => {
        throw new Error("secret http://otp:8080 detail");
      },
    });
    expect(status).toBe(200);
    expect(body["otp"]).toBe("down");
    expect(JSON.stringify(body)).not.toContain("otp:8080");
  });

  it("rejects GET on the MCP path", async () => {
    expect((await fetch(`${base}/mcp`)).status).toBe(405);
  });
});

describe("OpenAI domain challenge", () => {
  it("serves the configured token as bare plain text", async () => {
    const app = createApp({
      ...makeDeps(db, at0750, null),
      mcpPath: "/mcp",
      gtfsLoadedAt,
      privacyText,
      termsText,
      openaiAppsChallenge: "tok_abc123",
    });
    const s = await new Promise<Server>((resolve) => {
      const srv = app.listen(0, () => resolve(srv));
    });
    try {
      const res = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/.well-known/openai-apps-challenge`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/plain");
      expect(await res.text()).toBe("tok_abc123");
    } finally {
      await new Promise((resolve) => s.close(resolve));
    }
  });
});
