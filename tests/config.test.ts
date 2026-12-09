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
      otpUrl: "http://127.0.0.1:8080",
      publicUrl: undefined,
    });
  });

  it("accepts an https PUBLIC_URL origin and drops a trailing slash", () => {
    expect(loadConfig({ AT_API_KEY: "k", PUBLIC_URL: "https://transit.example.com/" }).publicUrl).toBe(
      "https://transit.example.com",
    );
  });

  it("rejects a PUBLIC_URL that is not a bare https origin", () => {
    expect(() => loadConfig({ AT_API_KEY: "k", PUBLIC_URL: "http://transit.example.com" })).toThrow(
      /PUBLIC_URL/,
    );
    expect(() =>
      loadConfig({ AT_API_KEY: "k", PUBLIC_URL: "https://transit.example.com/mcp" }),
    ).toThrow(/PUBLIC_URL/);
  });

  it("honours allowlisted OTP_URL", () => {
    expect(loadConfig({ AT_API_KEY: "k", OTP_URL: "http://otp:8080" }).otpUrl).toBe(
      "http://otp:8080",
    );
  });

  it("rejects non-allowlisted OTP_URL", () => {
    expect(() => loadConfig({ AT_API_KEY: "k", OTP_URL: "http://169.254.169.254" })).toThrow(
      /OTP_URL/,
    );
    expect(() => loadConfig({ AT_API_KEY: "k", OTP_URL: "http://otp:8080@evil" })).toThrow(
      /OTP_URL/,
    );
  });
});
