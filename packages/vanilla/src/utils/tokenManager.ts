import type { AccessTokenConfig } from "../shared-types";

/** Refresh 30 seconds before stated expiry to absorb clock drift and request latency. */
const REFRESH_SKEW_MS = 30_000;

export class TokenManager {
  private current: string | null = null;
  private expiresAt: number | null = null;
  private inFlightRefresh: Promise<string> | null = null;

  constructor(private config: AccessTokenConfig) {
    if (config.accessToken) {
      this.current = config.accessToken;
    }
  }

  /** Returns a valid token, refreshing if needed. Single-flight: concurrent callers share one refresh. */
  async getToken(forceRefresh = false): Promise<string> {
    if (!forceRefresh && this.current && !this.isExpired()) {
      return this.current;
    }
    if (!forceRefresh && this.inFlightRefresh) {
      return this.inFlightRefresh;
    }
    this.inFlightRefresh = this.refresh();
    try {
      return await this.inFlightRefresh;
    } finally {
      this.inFlightRefresh = null;
    }
  }

  private async refresh(): Promise<string> {
    const result = await this.config.getAccessToken();
    this.current = result.accessToken;
    this.expiresAt = result.expiresAt ?? null;
    return this.current;
  }

  private isExpired(): boolean {
    if (this.expiresAt == null) return false;
    return Date.now() >= this.expiresAt - REFRESH_SKEW_MS;
  }
}
