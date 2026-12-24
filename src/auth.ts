import type { HttpClient } from "./http";
import type { PantryUser, TokenPayload } from "./types";

export interface SignUpInput {
  email: string;
  password: string;
  name?: string;
  metadata?: Record<string, unknown>;
}

export class AuthClient {
  constructor(private readonly http: HttpClient) {}

  private url(path: string): string {
    return this.http.projectURL("auth", path);
  }

  private emit(payload: TokenPayload): void {
    this.http.onToken?.({
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token,
      user: payload.user,
    });
  }

  async signUp(input: SignUpInput): Promise<TokenPayload> {
    const data = await this.http.request<TokenPayload>("POST", this.url("/signup"), {
      body: input,
    });
    this.emit(data);
    return data;
  }

  async signIn(input: { email: string; password: string }): Promise<TokenPayload> {
    const data = await this.http.request<TokenPayload>("POST", this.url("/login"), {
      body: input,
    });
    this.emit(data);
    return data;
  }

  async signOut(): Promise<void> {
    await this.http.request<unknown>("POST", this.url("/logout"));
  }

  async getUser(): Promise<PantryUser> {
    const data = await this.http.request<{ user: PantryUser }>("GET", this.url("/me"));
    return data.user;
  }

  async refresh(refreshToken: string): Promise<TokenPayload> {
    const data = await this.http.request<TokenPayload>("POST", this.url("/refresh"), {
      body: { refresh_token: refreshToken },
    });
    this.emit(data);
    return data;
  }

  async requestPasswordReset(email: string): Promise<void> {
    await this.http.request<unknown>("POST", this.url("/password-reset/request"), {
      body: { email },
    });
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    await this.http.request<unknown>("POST", this.url("/password-reset"), {
      body: { token, new_password: newPassword },
    });
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.http.request<unknown>("POST", this.url("/password"), {
      body: { current_password: currentPassword, new_password: newPassword },
    });
  }

  async verifyEmail(token: string): Promise<PantryUser> {
    const data = await this.http.request<{ user: PantryUser }>("POST", this.url("/verify-email"), {
      body: { token },
    });
    return data.user;
  }

  async resendVerification(email: string): Promise<void> {
    await this.http.request<unknown>("POST", this.url("/verify-email/resend"), {
      body: { email },
    });
  }

  async requestMagicLink(email: string): Promise<void> {
    await this.http.request<unknown>("POST", this.url("/magic-link/request"), {
      body: { email },
    });
  }

  async magicLink(token: string): Promise<TokenPayload> {
    const data = await this.http.request<TokenPayload>("POST", this.url("/magic-link"), {
      body: { token },
    });
    this.emit(data);
    return data;
  }

  async providers(): Promise<string[]> {
    const data = await this.http.request<{ providers: string[] }>(
      "GET",
      this.url("/oauth/providers"),
    );
    return data.providers ?? [];
  }

  /** URL that starts an OAuth round trip; redirect the browser there. */
  oauthStartURL(provider: string): string {
    return this.url(`/oauth/${encodeURIComponent(provider)}/start`);
  }
}
