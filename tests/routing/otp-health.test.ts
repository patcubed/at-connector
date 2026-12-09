import { describe, expect, it, vi } from "vitest";
import { createOtpHealth } from "../../src/routing/otp-health.js";

const okResponse = () => new Response(JSON.stringify({ data: { __typename: "QueryType" } }));

describe("createOtpHealth", () => {
  it("reports ok when OTP answers the GraphQL probe", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => okResponse());
    const health = createOtpHealth({ baseUrl: "http://otp:8080", fetch: fetchMock });
    expect(await health.check()).toBe("ok");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://otp:8080/otp/gtfs/v1");
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("error");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("reports down on non-200, GraphQL errors, or network failure", async () => {
    const cases: (() => Promise<Response>)[] = [
      async () => new Response("nope", { status: 503 }),
      async () => new Response(JSON.stringify({ errors: [{ message: "x" }] })),
      async () => {
        throw new Error("ECONNREFUSED http://otp:8080");
      },
    ];
    for (const impl of cases) {
      const health = createOtpHealth({ baseUrl: "http://otp:8080", fetch: vi.fn(impl) });
      expect(await health.check()).toBe("down");
    }
  });

  it("reports down when the probe exceeds the timeout", async () => {
    vi.useFakeTimers();
    const hang = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    const health = createOtpHealth({ baseUrl: "http://otp:8080", fetch: hang, timeoutMs: 2000 });
    const pending = health.check();
    await vi.advanceTimersByTimeAsync(2001);
    expect(await pending).toBe("down");
    vi.useRealTimers();
  });

  it("probes OTP once inside the cache window, including concurrent calls", async () => {
    let t = 0;
    const fetchMock = vi.fn<typeof fetch>(async () => okResponse());
    const health = createOtpHealth({
      baseUrl: "http://otp:8080",
      fetch: fetchMock,
      now: () => t,
      cacheMs: 5000,
    });
    await Promise.all([health.check(), health.check(), health.check()]);
    t = 4999;
    await health.check();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    t = 5000;
    await health.check();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
