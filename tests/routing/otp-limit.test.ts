import { describe, expect, it, vi } from "vitest";
import { createOtpLimiter } from "../../src/routing/otp-limit.js";

describe("createOtpLimiter", () => {
  it("allows up to max concurrent slots and rejects the next", () => {
    const limit = createOtpLimiter({ max: 4 });
    const release = Array.from({ length: 4 }, () => {
      const slot = limit.tryAcquire();
      expect(slot).not.toBeNull();
      return slot!;
    });
    expect(limit.tryAcquire()).toBeNull();
    release[0]!();
    expect(limit.tryAcquire()).not.toBeNull();
  });

  it("run skips work when busy", async () => {
    const limit = createOtpLimiter({ max: 1 });
    const release = limit.tryAcquire();
    expect(release).not.toBeNull();
    const work = vi.fn(async () => "ok");
    await expect(limit.run(work)).resolves.toEqual({ ok: false, busy: true });
    expect(work).not.toHaveBeenCalled();
    release!();
    await expect(limit.run(work)).resolves.toEqual({ ok: true, value: "ok" });
    expect(work).toHaveBeenCalledTimes(1);
  });
});
