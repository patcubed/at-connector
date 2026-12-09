export type OtpLimiter = {
  readonly tryAcquire: () => (() => void) | null;
  readonly run: <T>(fn: () => Promise<T>) => Promise<{ ok: true; value: T } | { ok: false; busy: true }>;
};

export function createOtpLimiter(opts: { max?: number } = {}): OtpLimiter {
  const max = opts.max ?? 4;
  let inFlight = 0;

  function tryAcquire(): (() => void) | null {
    if (inFlight >= max) return null;
    inFlight += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      inFlight -= 1;
    };
  }

  return {
    tryAcquire,
    async run(fn) {
      const release = tryAcquire();
      if (!release) return { ok: false, busy: true };
      try {
        return { ok: true, value: await fn() };
      } finally {
        release();
      }
    },
  };
}
