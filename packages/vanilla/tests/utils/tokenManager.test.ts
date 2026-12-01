import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccessTokenConfig } from "../../src/shared-types";
import { TokenManager } from "../../src/utils/tokenManager";

describe("TokenManager", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns initial accessToken from config without calling getAccessToken", async () => {
    const getAccessToken = vi.fn();
    const config: AccessTokenConfig = {
      type: "accessToken",
      accessToken: "initial_tok",
      getAccessToken,
    };

    const manager = new TokenManager(config);
    const token = await manager.getToken();

    expect(token).toBe("initial_tok");
    expect(getAccessToken).not.toHaveBeenCalled();
  });

  it("calls getAccessToken when no initial token is provided", async () => {
    const getAccessToken = vi.fn().mockResolvedValue({
      accessToken: "fetched_tok",
      expiresAt: Date.now() + 300_000,
    });
    const config: AccessTokenConfig = {
      type: "accessToken",
      getAccessToken,
    };

    const manager = new TokenManager(config);
    const token = await manager.getToken();

    expect(token).toBe("fetched_tok");
    expect(getAccessToken).toHaveBeenCalledOnce();
  });

  it("calls getAccessToken when token is expired (expiresAt < now + 30s)", async () => {
    const getAccessToken = vi.fn().mockResolvedValue({
      accessToken: "refreshed_tok",
      expiresAt: Date.now() + 300_000,
    });
    const config: AccessTokenConfig = {
      type: "accessToken",
      accessToken: "old_tok",
      getAccessToken,
    };

    const manager = new TokenManager(config);

    // First call: initial token is valid (no expiresAt set, so not expired)
    const first = await manager.getToken();
    expect(first).toBe("old_tok");
    expect(getAccessToken).not.toHaveBeenCalled();

    // Now force a refresh so that expiresAt gets set, then advance time past it
    const secondToken = await manager.getToken(true);
    expect(secondToken).toBe("refreshed_tok");
    getAccessToken.mockClear();

    // Set up the next refresh return
    getAccessToken.mockResolvedValue({
      accessToken: "refreshed_tok_2",
      expiresAt: Date.now() + 600_000,
    });

    // Advance time so the token is within the 30s skew window
    vi.advanceTimersByTime(300_000); // now expiresAt - now < 30_000

    const third = await manager.getToken();
    expect(third).toBe("refreshed_tok_2");
    expect(getAccessToken).toHaveBeenCalledOnce();
  });

  it("does NOT call getAccessToken when token is not expired", async () => {
    const getAccessToken = vi.fn().mockResolvedValue({
      accessToken: "fetched_tok",
      expiresAt: Date.now() + 300_000,
    });
    const config: AccessTokenConfig = {
      type: "accessToken",
      getAccessToken,
    };

    const manager = new TokenManager(config);

    // First call fetches the token
    await manager.getToken();
    expect(getAccessToken).toHaveBeenCalledOnce();

    getAccessToken.mockClear();

    // Second call should reuse cached token (not expired)
    const token = await manager.getToken();
    expect(token).toBe("fetched_tok");
    expect(getAccessToken).not.toHaveBeenCalled();
  });

  it("forceRefresh=true calls getAccessToken even with a valid token", async () => {
    const getAccessToken = vi.fn().mockResolvedValue({
      accessToken: "forced_tok",
      expiresAt: Date.now() + 300_000,
    });
    const config: AccessTokenConfig = {
      type: "accessToken",
      accessToken: "initial_tok",
      getAccessToken,
    };

    const manager = new TokenManager(config);

    // Initial token is valid
    const first = await manager.getToken();
    expect(first).toBe("initial_tok");
    expect(getAccessToken).not.toHaveBeenCalled();

    // Force refresh should call getAccessToken despite valid token
    const second = await manager.getToken(true);
    expect(second).toBe("forced_tok");
    expect(getAccessToken).toHaveBeenCalledOnce();
  });

  it("single-flight: 3 concurrent getToken() calls trigger exactly 1 getAccessToken call", async () => {
    let resolveRefresh: (value: { accessToken: string; expiresAt: number }) => void;
    const getAccessToken = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    const config: AccessTokenConfig = {
      type: "accessToken",
      getAccessToken,
    };

    const manager = new TokenManager(config);

    // Start 3 concurrent calls
    const p1 = manager.getToken();
    const p2 = manager.getToken();
    const p3 = manager.getToken();

    expect(getAccessToken).toHaveBeenCalledOnce();

    // Resolve the single refresh
    resolveRefresh!({ accessToken: "shared_tok", expiresAt: Date.now() + 300_000 });

    const [t1, t2, t3] = await Promise.all([p1, p2, p3]);
    expect(t1).toBe("shared_tok");
    expect(t2).toBe("shared_tok");
    expect(t3).toBe("shared_tok");
  });

  it("clears inFlightRefresh after resolution so next call triggers a new refresh", async () => {
    let callCount = 0;
    const getAccessToken = vi.fn().mockImplementation(() => {
      callCount++;
      return Promise.resolve({
        accessToken: `tok_${callCount}`,
        expiresAt: Date.now() + 300_000,
      });
    });
    const config: AccessTokenConfig = {
      type: "accessToken",
      getAccessToken,
    };

    const manager = new TokenManager(config);

    // First force-refresh
    const first = await manager.getToken(true);
    expect(first).toBe("tok_1");
    expect(getAccessToken).toHaveBeenCalledTimes(1);

    // Second force-refresh should trigger a new call (inFlightRefresh was cleared)
    const second = await manager.getToken(true);
    expect(second).toBe("tok_2");
    expect(getAccessToken).toHaveBeenCalledTimes(2);
  });
});
