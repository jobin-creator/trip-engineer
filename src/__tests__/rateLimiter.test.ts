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
    // Clear all entries that belong to this test suite before each test
    for (const key of rateLimitMap.keys()) {
      if (key.startsWith(IP)) rateLimitMap.delete(key);
    }
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ── First request ────────────────────────────────────────────────────────
  it("allows the first request from a new IP", async () => {
    expect(await isRateLimited(`${IP}1`)).toBe(false);
  });

  it("sets count to 1 after first request", async () => {
    const ip = `${IP}2`;
    await isRateLimited(ip);
    expect(rateLimitMap.get(ip)?.count).toBe(1);
  });

  // ── Within limit ─────────────────────────────────────────────────────────
  it("allows requests up to the max limit", async () => {
    const ip = `${IP}3`;
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      expect(await isRateLimited(ip)).toBe(false);
    }
  });

  it("increments count correctly across multiple requests", async () => {
    const ip = `${IP}4`;
    await isRateLimited(ip); // 1
    await isRateLimited(ip); // 2
    await isRateLimited(ip); // 3
    expect(rateLimitMap.get(ip)?.count).toBe(3);
  });

  // ── At limit ─────────────────────────────────────────────────────────────
  it("blocks the request that exceeds the max limit", async () => {
    const ip = `${IP}5`;
    // Use up all allowed requests
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      await isRateLimited(ip);
    }
    // This one should be blocked
    expect(await isRateLimited(ip)).toBe(true);
  });

  it("keeps blocking after the limit is exceeded", async () => {
    const ip = `${IP}6`;
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      await isRateLimited(ip);
    }
    expect(await isRateLimited(ip)).toBe(true);
    expect(await isRateLimited(ip)).toBe(true);
  });

  // ── Window reset ─────────────────────────────────────────────────────────
  it("resets the count after the window expires", async () => {
    vi.useFakeTimers();
    const ip = `${IP}7`;

    // Max out the limit
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      await isRateLimited(ip);
    }
    expect(await isRateLimited(ip)).toBe(true);

    // Advance time past the window
    vi.advanceTimersByTime(RATE_LIMIT_WINDOW_MS + 1000);

    // Should be allowed again
    expect(await isRateLimited(ip)).toBe(false);
  });

  it("resets the window start time after expiry", async () => {
    vi.useFakeTimers();
    const now = Date.now();
    const ip = `${IP}8`;

    await isRateLimited(ip);
    vi.advanceTimersByTime(RATE_LIMIT_WINDOW_MS + 1000);
    await isRateLimited(ip);

    const entry = rateLimitMap.get(ip);
    expect(entry?.windowStart).toBeGreaterThan(now);
  });

  // ── Different IPs are independent ────────────────────────────────────────
  it("tracks different IPs independently", async () => {
    const ip1 = `${IP}9`;
    const ip2 = `${IP}10`;

    // Max out ip1
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      await isRateLimited(ip1);
    }

    // ip2 should still be allowed
    expect(await isRateLimited(ip1)).toBe(true);
    expect(await isRateLimited(ip2)).toBe(false);
  });
});
