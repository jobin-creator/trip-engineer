import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import {
  isRateLimited,
  rateLimitMap,
  RATE_LIMIT_MAX_REQUESTS,
  RATE_LIMIT_WINDOW_MS,
} from "../lib/routeUtils";

// Use a unique IP prefix per test file to avoid cross-test pollution
const IP = "test-rate-1.2.3.";

describe("isRateLimited", () => {

  beforeEach(() => {
    // Clear all entries that belong to this test suite before each test.
    // Keys are "<bucket>:<ip>", so match on the ip portion anywhere in the key.
    for (const key of rateLimitMap.keys()) {
      if (key.includes(IP)) rateLimitMap.delete(key);
    }
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ── First request ────────────────────────────────────────────────────────
  it("allows the first request from a new IP", async () => {
    expect(await isRateLimited("generate", `${IP}1`)).toBe(false);
  });

  it("sets count to 1 after first request", async () => {
    const ip = `${IP}2`;
    await isRateLimited("generate", ip);
    expect(rateLimitMap.get(`generate:${ip}`)?.count).toBe(1);
  });

  // ── Within limit ─────────────────────────────────────────────────────────
  it("allows requests up to the max limit", async () => {
    const ip = `${IP}3`;
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      expect(await isRateLimited("generate", ip)).toBe(false);
    }
  });

  it("increments count correctly across multiple requests", async () => {
    const ip = `${IP}4`;
    await isRateLimited("generate", ip); // 1
    await isRateLimited("generate", ip); // 2
    await isRateLimited("generate", ip); // 3
    expect(rateLimitMap.get(`generate:${ip}`)?.count).toBe(3);
  });

  // ── At limit ─────────────────────────────────────────────────────────────
  it("blocks the request that exceeds the max limit", async () => {
    const ip = `${IP}5`;
    // Use up all allowed requests
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      await isRateLimited("generate", ip);
    }
    // This one should be blocked
    expect(await isRateLimited("generate", ip)).toBe(true);
  });

  it("keeps blocking after the limit is exceeded", async () => {
    const ip = `${IP}6`;
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      await isRateLimited("generate", ip);
    }
    expect(await isRateLimited("generate", ip)).toBe(true);
    expect(await isRateLimited("generate", ip)).toBe(true);
  });

  // ── Window reset ─────────────────────────────────────────────────────────
  it("resets the count after the window expires", async () => {
    vi.useFakeTimers();
    const ip = `${IP}7`;

    // Max out the limit
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      await isRateLimited("generate", ip);
    }
    expect(await isRateLimited("generate", ip)).toBe(true);

    // Advance time past the window
    vi.advanceTimersByTime(RATE_LIMIT_WINDOW_MS + 1000);

    // Should be allowed again
    expect(await isRateLimited("generate", ip)).toBe(false);
  });

  it("resets the window start time after expiry", async () => {
    vi.useFakeTimers();
    const now = Date.now();
    const ip = `${IP}8`;

    await isRateLimited("generate", ip);
    vi.advanceTimersByTime(RATE_LIMIT_WINDOW_MS + 1000);
    await isRateLimited("generate", ip);

    const entry = rateLimitMap.get(`generate:${ip}`);
    expect(entry?.windowStart).toBeGreaterThan(now);
  });

  // ── Different IPs are independent ────────────────────────────────────────
  it("tracks different IPs independently", async () => {
    const ip1 = `${IP}9`;
    const ip2 = `${IP}10`;

    // Max out ip1
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      await isRateLimited("generate", ip1);
    }

    // ip2 should still be allowed
    expect(await isRateLimited("generate", ip1)).toBe(true);
    expect(await isRateLimited("generate", ip2)).toBe(false);
  });

  // ── Different buckets are independent ───────────────────────────────────
  it("tracks draft and generate buckets independently for the same IP", async () => {
    const ip = `${IP}11`;

    // Max out the "draft" bucket
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      await isRateLimited("draft", ip);
    }
    expect(await isRateLimited("draft", ip)).toBe(true);

    // "generate" bucket for the same IP should still be fresh
    expect(await isRateLimited("generate", ip)).toBe(false);
  });

  it("stores draft and generate counts under separate map keys", async () => {
    const ip = `${IP}12`;
    await isRateLimited("draft", ip);
    await isRateLimited("draft", ip);
    await isRateLimited("generate", ip);

    expect(rateLimitMap.get(`draft:${ip}`)?.count).toBe(2);
    expect(rateLimitMap.get(`generate:${ip}`)?.count).toBe(1);
  });
});
