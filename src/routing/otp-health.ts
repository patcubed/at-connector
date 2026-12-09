// Cheap OTP liveness probe for /health. Never surfaces URLs, bodies or error text.
export type OtpStatus = "ok" | "down";

export type OtpHealth = {
  readonly check: () => Promise<OtpStatus>;
};

const PROBE_BODY = JSON.stringify({ query: "{__typename}" });

export function createOtpHealth(opts: {
  baseUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  cacheMs?: number;
  now?: () => number;
}): OtpHealth {
  const fetchFn = opts.fetch ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 2000;
  const cacheMs = opts.cacheMs ?? 5000;
  const now = opts.now ?? Date.now;
  const endpoint = `${opts.baseUrl.replace(/\/$/, "")}/otp/gtfs/v1`;

  let cached: { readonly at: number; readonly result: Promise<OtpStatus> } | null = null;

  async function probe(): Promise<OtpStatus> {
    try {
      const res = await fetchFn(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: PROBE_BODY,
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return "down";
      const body = (await res.json()) as { data?: unknown; errors?: unknown };
      return body.data && !body.errors ? "ok" : "down";
    } catch {
      return "down";
    }
  }

  return {
    check() {
      const t = now();
      if (cached && t - cached.at < cacheMs) return cached.result;
      // Store the promise so concurrent callers share one in-flight probe.
      cached = { at: t, result: probe() };
      return cached.result;
    },
  };
}
