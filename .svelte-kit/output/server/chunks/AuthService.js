// src/lib/config.ts
var Config = {
	DEV_MOCK: false,
	CLIENT_ID: "344776308434-f3ao4a4gg97iqi7ofj21mfga482u4400.apps.googleusercontent.com",
	SCHOOL_DOMAIN: "nutech.edu.pk",
	SCOPES: [
		"https://www.googleapis.com/auth/classroom.courses.readonly",
		"https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly",
		"https://www.googleapis.com/auth/classroom.coursework.me.readonly",
		"https://www.googleapis.com/auth/classroom.rosters.readonly",
		"https://www.googleapis.com/auth/drive.readonly",
		"https://www.googleapis.com/auth/classroom.topics.readonly",
		"https://www.googleapis.com/auth/classroom.announcements.readonly",
		,
		"https://www.googleapis.com/auth/drive.readonly",
		"email"
	]
};
// src/lib/storage.ts
var insideExtension = typeof chrome !== "undefined" && !!chrome.storage;
async function load(key, fallback) {
	if (insideExtension) {
		const found = await chrome.storage.local.get(key);
		return key in found ? found[key] : fallback;
	}
	const text = localStorage.getItem(key);
	return text ? JSON.parse(text) : fallback;
}
async function save(key, value) {
	if (insideExtension) await chrome.storage.local.set({ [key]: value });
	else localStorage.setItem(key, JSON.stringify(value));
}
async function remove(key) {
	if (insideExtension) await chrome.storage.local.remove(key);
	else localStorage.removeItem(key);
}
// src/lib/google/AuthService.ts
var AuthError = class extends Error {};
var WEB_CLIENT_ID = "344776308434-f3ao4a4gg97iqi7ofj21mfga482u4400.apps.googleusercontent.com";
var AuthService = class {
	renewing = null;
	async restore() {
		return (await load("login", null))?.email ?? "";
	}
	async login(email) {
		if (Config.DEV_MOCK) {
			await this.remember(email, "mock-token", Number.MAX_SAFE_INTEGER);
			return email;
		}
		const { token, expiresAt } = await this.askGoogle(email, true);
		const realEmail = await this.whoIs(token);
		const domain = Config.SCHOOL_DOMAIN;
		if (domain && !realEmail.toLowerCase().endsWith(`@${domain}`)) throw new AuthError(`Please sign in with your @${domain} account.`);
		await this.remember(realEmail, token, expiresAt);
		return realEmail;
	}
	async getToken() {
		const saved = await load("login", null);
		if (!saved) throw new AuthError("Not signed in");
		if (saved.expiresAt > Date.now() + 6e4) return saved.token;
		this.renewing ??= this.renew(saved.email).finally(() => this.renewing = null);
		return this.renewing;
	}
	async logout() {
		await remove("login");
	}
	async renew(email) {
		try {
			const { token, expiresAt } = await this.askGoogle(email, false);
			await this.remember(email, token, expiresAt);
			return token;
		} catch {
			throw new AuthError("Session expired");
		}
	}
	async askGoogle(email, interactive) {
		const params = new URLSearchParams({
			client_id: WEB_CLIENT_ID,
			response_type: "token",
			redirect_uri: chrome.identity.getRedirectURL(),
			scope: Config.SCOPES.join(" "),
			login_hint: email,
			prompt: interactive ? "select_account" : "none"
		});
		if (Config.SCHOOL_DOMAIN) params.set("hd", Config.SCHOOL_DOMAIN);
		const finalUrl = await chrome.identity.launchWebAuthFlow({
			url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
			interactive
		});
		if (!finalUrl) throw new AuthError("Google didn't answer.");
		const answer = new URLSearchParams(new URL(finalUrl).hash.slice(1));
		const token = answer.get("access_token");
		if (!token) throw new AuthError(`Google said: ${answer.get("error") ?? "no token"}`);
		return {
			token,
			expiresAt: Date.now() + Number(answer.get("expires_in")) * 1e3
		};
	}
	async whoIs(token) {
		const response = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: `Bearer ${token}` } });
		if (!response.ok) throw new AuthError("Couldn't read your Google account.");
		return (await response.json()).email;
	}
	remember(email, token, expiresAt) {
		return save("login", {
			email,
			token,
			expiresAt
		});
	}
};
var auth = new AuthService();
export { save as a, remove as i, auth as n, Config as o, load as r, AuthError as t };

//# sourceMappingURL=AuthService.js.map