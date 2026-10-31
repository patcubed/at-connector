import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  it("rejects missing AT_API_KEY", () => {
    expect(() => loadConfig({})).toThrow(/AT_API_KEY/);
  });

  it("applies defaults", () => {
    expect(loadConfig({ AT_API_KEY: "k" })).toEqual({
      atApiKey: "k",
      gtfsDbPath: "data/gtfs.sqlite",
      port: 3000,
      mcpPath: "/mcp",
    });
  });
});
