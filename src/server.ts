import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { fileURLToPath } from "node:url";
import express, { type ErrorRequestHandler, type Express } from "express";
import { logToolCall } from "./log.js";
import type { OtpStatus } from "./routing/otp-health.js";
import { findStop, findStopInput } from "./tools/find-stop.js";
import { type ToolDeps, toolText } from "./tools/format.js";
import { nextDepartures, nextDeparturesInput } from "./tools/next-departures.js";
import { planTrip, planTripInput } from "./tools/plan-trip.js";
import { serviceAlerts, serviceAlertsInput } from "./tools/service-alerts.js";

export type AppDeps = ToolDeps & {
  readonly mcpPath: string;
  readonly gtfsLoadedAt: Date;
  readonly privacyText: string;
  readonly termsText: string;
  /** Token OpenAI asks for to verify the domain; the route 404s when absent. */
  readonly openaiAppsChallenge?: string;
  /** Public https origin; when set, serverInfo lists absolute icon URLs on it. */
  readonly publicUrl?: string;
  /** Absent means OTP is not probed and /health reports "unchecked". */
  readonly otpHealth?: { readonly check: () => Promise<OtpStatus> };
};

// Every tool only reads a fixed Auckland transit dataset: no writes, nothing irreversible, and
// no browsing of arbitrary sites (closed world).
const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;

/** Logs { tool, ms, ok } and turns unexpected errors into an error result. */
function timed<A>(tool: string, handler: (args: A) => CallToolResult | Promise<CallToolResult>) {
  return async (args: A): Promise<CallToolResult> => {
    const started = performance.now();
    const elapsed = () => Math.round(performance.now() - started);
    try {
      const result = await handler(args);
      logToolCall(tool, elapsed(), !result.isError);
      return result;
    } catch {
      logToolCall(tool, elapsed(), false);
      return toolText(["Something went wrong looking that up. Please try again."], true);
    }
  };
}

const ASSETS_DIR = fileURLToPath(new URL("../assets/", import.meta.url));

/** Icons and website for clients that show them; omitted without a public origin. */
function serverBranding(publicUrl: string | undefined) {
  if (!publicUrl) return {};
  return {
    websiteUrl: publicUrl,
    icons: [
      { src: `${publicUrl}/favicon.svg`, mimeType: "image/svg+xml", sizes: ["any"] },
      { src: `${publicUrl}/icon-192.png`, mimeType: "image/png", sizes: ["192x192"] },
    ],
  };
}

export function createServer(deps: ToolDeps & { readonly publicUrl?: string }): McpServer {
  const server = new McpServer({
    name: "kotui-access-auckland-transit",
    version: "0.1.0",
    ...serverBranding(deps.publicUrl),
  });

  server.registerTool(
    "find_stop",
    {
      title: "Find an Auckland stop",
      description:
        "Find Auckland bus, train and ferry stops by name or code, or the nearest stops to a location. Returns stop names with their codes.",
      inputSchema: findStopInput,
      annotations: readOnly,
    },
    timed("find_stop", (args) => findStop(deps, args)),
  );

  server.registerTool(
    "next_departures",
    {
      title: "Next departures from a stop",
      description:
        "Upcoming departures from an Auckland stop or station, with live delays and cancellations when available. Accepts a stop code, id, or name.",
      inputSchema: nextDeparturesInput,
      annotations: readOnly,
    },
    timed("next_departures", (args) => nextDepartures(deps, args)),
  );

  server.registerTool(
    "service_alerts",
    {
      title: "Current service alerts",
      description:
        "Current Auckland public transport alerts (detours, closures, disruptions), optionally for one route or stop.",
      inputSchema: serviceAlertsInput,
      annotations: readOnly,
    },
    timed("service_alerts", (args) => serviceAlerts(deps, args)),
  );

  server.registerTool(
    "plan_trip",
    {
      title: "Plan an Auckland trip",
      description:
        "Plan a multi-leg Auckland public transport journey with walking. Accepts stop names, codes, or lat,lon for from/to, and optional depart_at or arrive_by in Pacific/Auckland time.",
      inputSchema: planTripInput,
      annotations: readOnly,
    },
    timed("plan_trip", (args) => planTrip(deps, args)),
  );

  return server;
}

const jsonRpcError = (code: number, message: string) => ({
  jsonrpc: "2.0",
  error: { code, message },
  id: null,
});

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "100kb" }));

  // Stateless: a new server and transport per request.
  app.post(deps.mcpPath, async (req, res) => {
    const server = createServer(deps);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch {
      if (!res.headersSent) res.status(500).json(jsonRpcError(-32603, "Internal error"));
    }
  });

  app.all(deps.mcpPath, (_req, res) => {
    res.status(405).set("Allow", "POST").json(jsonRpcError(-32000, "Method not allowed"));
  });

  // Always 200 with exactly these keys; OTP state never includes URLs or error text.
  app.get("/health", async (_req, res) => {
    let otp: OtpStatus | "unchecked" = "unchecked";
    if (deps.otpHealth) {
      otp = await deps.otpHealth.check().catch((): OtpStatus => "down");
    }
    res.json({ ok: true, gtfsLoadedAt: deps.gtfsLoadedAt.toISOString(), otp });
  });

  for (const file of ["favicon.svg", "favicon.ico", "icon-192.png"]) {
    app.get(`/${file}`, (_req, res) => {
      res.set("Cache-Control", "public, max-age=86400").sendFile(file, { root: ASSETS_DIR });
    });
  }

  app.get("/privacy", (_req, res) => {
    res.type("text/plain; charset=utf-8").send(deps.privacyText);
  });

  app.get("/terms", (_req, res) => {
    res.type("text/plain; charset=utf-8").send(deps.termsText);
  });

  if (deps.openaiAppsChallenge) {
    const token = deps.openaiAppsChallenge;
    app.get("/.well-known/openai-apps-challenge", (_req, res) => {
      res.type("text/plain; charset=utf-8").send(token);
    });
  }

  const siteDir = fileURLToPath(new URL("../assets/site/", import.meta.url));
  app.use(express.static(siteDir, {
    setHeaders(res) {
      // Preserve the email link and keep the proxy from injecting analytics.
      res.setHeader("Cache-Control", "public, no-cache, no-transform");
    },
  }));

  // Replaces Express's default handler, which prints stack traces.
  const onError: ErrorRequestHandler = (_err, _req, res, _next) => {
    res.status(400).json(jsonRpcError(-32700, "Parse error"));
  };
  app.use(onError);

  return app;
}
