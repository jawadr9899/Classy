import { Config } from "../config";
import { load, remove, save } from "../storage";

export class AuthError extends Error {}

const WEB_CLIENT_ID = "344776308434-f3ao4a4gg97iqi7ofj21mfga482u4400.apps.googleusercontent.com";

interface SavedLogin {
  email: string;
  token: string;
  expiresAt: number;
}

export class AuthService {
  private renewing: Promise<string> | null = null;


  async restore(): Promise<string> {
    const saved = await load<SavedLogin | null>("login", null);
    return saved?.email ?? "";
  }

  async login(email: string): Promise<string> {
    if (Config.DEV_MOCK) {
      await this.remember(email, "mock-token", Number.MAX_SAFE_INTEGER);
      return email;
    }

    const { token, expiresAt } = await this.askGoogle(email, true);

    const realEmail = await this.whoIs(token);

    const domain = Config.SCHOOL_DOMAIN;
    if (domain && !realEmail.toLowerCase().endsWith(`@${domain}`)) {
      throw new AuthError(`Please sign in with your @${domain} account.`);
    }

    await this.remember(realEmail, token, expiresAt);
    return realEmail;
  }

  async getToken(): Promise<string> {
    const saved = await load<SavedLogin | null>("login", null);
    if (!saved) throw new AuthError("Not signed in");

    const stillGood = saved.expiresAt > Date.now() + 60_000;
    if (stillGood) return saved.token;

    this.renewing ??= this.renew(saved.email).finally(() => (this.renewing = null));
    return this.renewing;
  }

  async logout() {
    await remove("login");
  }


  private async renew(email: string): Promise<string> {
    try {
      const { token, expiresAt } = await this.askGoogle(email, false);
      await this.remember(email, token, expiresAt);
      return token;
    } catch {
      throw new AuthError("Session expired");
    }
  }

  private async askGoogle(email: string, interactive: boolean) {
    const params = new URLSearchParams({
      client_id: WEB_CLIENT_ID,
      response_type: "token",
      redirect_uri: chrome.identity.getRedirectURL(),
      scope: Config.SCOPES.join(" "),
      login_hint: email,

      prompt: interactive ? "select_account" : "none",
    });
    if (Config.SCHOOL_DOMAIN) params.set("hd", Config.SCHOOL_DOMAIN);

    const finalUrl = await chrome.identity.launchWebAuthFlow({
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
      interactive,
    });
    if (!finalUrl) throw new AuthError("Google didn't answer.");

    const answer = new URLSearchParams(new URL(finalUrl).hash.slice(1));
    const token = answer.get("access_token");
    if (!token) throw new AuthError(`Google said: ${answer.get("error") ?? "no token"}`);

    const expiresAt = Date.now() + Number(answer.get("expires_in")) * 1000;
    return { token, expiresAt };
  }

  private async whoIs(token: string): Promise<string> {
    const response = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new AuthError("Couldn't read your Google account.");

    const info = await response.json();
    return info.email;
  }

  private remember(email: string, token: string, expiresAt: number) {
    return save("login", { email, token, expiresAt });
  }
}

export const auth = new AuthService();
