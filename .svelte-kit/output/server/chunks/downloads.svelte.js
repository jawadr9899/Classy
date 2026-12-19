import { l as attr } from "./server.js";
import { a as save, n as auth, r as load } from "./AuthService.js";
import { Zip, ZipPassThrough } from "fflate";
// src/lib/components/Icon.svelte
function Icon($$renderer, $$props) {
	const paths = {
		courses: "M5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82zM12 3L1 9l11 6 9-4.91V17h2V9L12 3z",
		search: "M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z",
		download: "M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z",
		refresh: "M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z",
		logout: "M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z"
	};
	let { name } = $$props;
	$$renderer.push(`<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path${attr("d", paths[name])}></path></svg>`);
}
// src/lib/state/downloads.svelte.ts
var NATIVE_PARALLEL = 6;
var ZIP_PARALLEL = 8;
var READ_AHEAD_PER_FILE = 48 * 1024 ** 2;
var READ_AHEAD_TOTAL = 128 * 1024 ** 2;
var WRITE_BLOCK = 4 * 1024 ** 2;
var ERROR_TTL_MS = 8e3;
var PROBE_TIMEOUT_MS = 15e3;
var TOKEN_CACHE_MS = 24e4;
var PREFLIGHT_TTL_MS = 6e4;
var DRIVE_SCOPE_FULL = "https://www.googleapis.com/auth/drive";
var DRIVE_SCOPE_READONLY = "https://www.googleapis.com/auth/drive.readonly";
var DRIVE_SCOPE_FILE = "https://www.googleapis.com/auth/drive.file";
var GOOGLE_EXPORTS = {
	document: {
		mime: "application/pdf",
		ext: "pdf"
	},
	spreadsheets: {
		mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		ext: "xlsx"
	},
	presentation: {
		mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
		ext: "pptx"
	}
};
var HTML_EXT = /* @__PURE__ */ new Set(["html", "htm"]);
var JSON_EXT = /* @__PURE__ */ new Set(["json"]);
var activeRunId = "-";
var cleanSegment = (text) => text.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/^\.+|\.+$/g, "").replace(/\.\./g, "-").trim();
var cleanExt = (ext) => {
	return cleanSegment(ext).replace(/^\.+/, "").toLowerCase() || "bin";
};
var isAbort = (e) => e instanceof DOMException && e.name === "AbortError";
var canStream = () => typeof window !== "undefined" && "showSaveFilePicker" in window;
var nativeOk = () => typeof chrome !== "undefined" && !!chrome.downloads;
var friendly = (code) => (code ?? "failed").replace(/^SERVER_/, "").replaceAll("_", " ").toLowerCase();
var errName = (e) => e instanceof Error ? e.name : "";
var errMsg = (e) => e instanceof Error ? e.message : String(e ?? "");
var needsAuth = (host) => host === "googleapis.com" || host.endsWith(".googleapis.com");
var normalizeToken = (raw) => {
	if (typeof raw === "string") return raw.trim();
	if (raw && typeof raw === "object" && typeof raw.token === "string") return raw.token.trim();
	return "";
};
/** Never logs the token itself: only its type, length and shape. */
var tokenMeta = (raw) => {
	const t = normalizeToken(raw);
	return {
		present: t.length > 0,
		rawType: raw === null ? "null" : typeof raw,
		len: t.length,
		shape: !t ? "none" : t.startsWith("ya29.") ? "google-oauth-access-token" : "unexpected-format",
		prefix: t ? t.slice(0, 5) : "none"
	};
};
var readManifest = () => {
	try {
		return typeof chrome !== "undefined" ? chrome.runtime?.getManifest?.() : void 0;
	} catch {
		return;
	}
};
var coversGoogleApis = (mf) => !mf || [...mf.permissions ?? [], ...mf.host_permissions ?? []].some((p) => p === "<all_urls>" || p === "*://*/*" || p.includes("googleapis.com"));
var snapshotEnv = () => {
	const mf = readManifest();
	return {
		extensionId: typeof chrome !== "undefined" ? chrome.runtime?.id ?? null : null,
		manifestVersion: mf?.manifest_version ?? null,
		permissions: mf?.permissions ?? null,
		hostPermissions: mf?.host_permissions ?? null,
		hasChromeDownloads: nativeOk(),
		hasSaveFilePicker: canStream(),
		secureContext: typeof isSecureContext === "boolean" ? isSecureContext : null,
		inIframe: typeof window !== "undefined" ? window.top !== window.self : null,
		online: typeof navigator !== "undefined" ? navigator.onLine : null
	};
};
var DRIVE_ID_PATH = /\/(?:file\/d|document\/d|spreadsheets\/d|presentation\/d|drive\/v[23]\/files|files)\/([\w-]+)/;
var classifyUrl = (rawUrl) => {
	try {
		const u = new URL(rawUrl);
		const host = u.hostname.toLowerCase();
		const path = u.pathname.toLowerCase();
		const fileId = u.pathname.match(DRIVE_ID_PATH)?.[1] ?? u.searchParams.get("id") ?? void 0;
		const googleNative = (host.includes("docs.google.com") ? u.pathname.match(/^\/(document|spreadsheets|presentation)\//) : null)?.[1];
		if (host.endsWith("googleapis.com") && path.includes("/drive/")) return {
			host,
			apiFamily: "drive",
			looksLikeViewPage: false,
			fileId,
			googleNative
		};
		if (host.endsWith("googleapis.com") && path.includes("/classroom/")) return {
			host,
			apiFamily: "classroom",
			looksLikeViewPage: false,
			fileId,
			googleNative
		};
		if (host.endsWith("googleapis.com")) return {
			host,
			apiFamily: "other",
			looksLikeViewPage: false,
			fileId,
			googleNative
		};
		const looksLikeViewPage = host === "google.com" || host.endsWith(".google.com");
		return {
			host,
			apiFamily: looksLikeViewPage ? "web_view" : "other",
			looksLikeViewPage,
			fileId,
			googleNative
		};
	} catch {
		return {
			host: "invalid-url",
			apiFamily: "other",
			looksLikeViewPage: true
		};
	}
};
/**
* Drive/Docs "view" links return HTML, and a Drive API link without alt=media returns JSON
* metadata. Both would be saved as a broken file, so they are mapped to the real API URL.
*/
var resolveSource = (material) => {
	const original = material.url;
	let url = original;
	let ext = cleanExt(material.type);
	let info = classifyUrl(original);
	if (info.apiFamily === "drive") {
		const u = new URL(original);
		if (!u.pathname.endsWith("/export") && u.searchParams.get("alt") !== "media") u.searchParams.set("alt", "media");
		if (!u.searchParams.has("supportsAllDrives")) u.searchParams.set("supportsAllDrives", "true");
		url = u.toString();
	} else if (info.fileId && /(^|\.)(drive|docs)\.google\.com$/.test(info.host)) {
		const base = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(info.fileId)}`;
		if (info.googleNative) {
			const ex = GOOGLE_EXPORTS[info.googleNative];
			url = `${base}/export?mimeType=${encodeURIComponent(ex.mime)}`;
			ext = ex.ext;
		} else url = `${base}?alt=media&supportsAllDrives=true`;
	}
	if (url !== original) info = classifyUrl(url);
	return {
		material,
		original,
		url,
		ext,
		info,
		rewritten: url !== original
	};
};
var familyVerdict = (info) => info.apiFamily === "classroom" ? "CLASSROOM_API_PROBLEM" : info.apiFamily === "drive" ? "DRIVE_API_PROBLEM" : "UNKNOWN";
var familyName = (info) => info.apiFamily === "classroom" ? "Classroom" : info.apiFamily === "drive" ? "Drive" : "Google";
var parseGoogleError = (raw) => {
	const out = { detailReasons: [] };
	try {
		const json = JSON.parse(raw);
		const e = json?.error;
		if (typeof e === "string") {
			out.reason = e;
			out.message = json.error_description;
		} else if (e) {
			out.message = e.message;
			out.reason = e.errors?.[0]?.reason;
			out.status = e.status;
			for (const d of e.details ?? []) {
				if (d?.reason) out.detailReasons.push(String(d.reason));
				if (d?.metadata?.activationUrl) out.activationUrl ??= String(d.metadata.activationUrl);
			}
		}
	} catch {}
	return out;
};
var diagnoseHttp = (status, e, info) => {
	const blob = [
		e.reason,
		...e.detailReasons,
		e.status,
		e.message
	].filter(Boolean).join(" | ").toLowerCase();
	const has = (...needles) => needles.some((n) => blob.includes(n));
	const api = familyVerdict(info);
	const name = familyName(info);
	if (has("access_token_scope_insufficient", "insufficientpermissions", "insufficient authentication scopes", "insufficient_scope")) return {
		verdict: "TOKEN_PROBLEM",
		short: "token is missing a required scope",
		cause: `HTTP ${status}: the token is valid but was not granted the ${name} scope this request needs.`,
		fix: "Request the drive.readonly (and classroom.*) scopes in the OAuth config/manifest, then sign out and sign in again so Google issues a token with them.",
		fatal: true
	};
	if (has("service_disabled", "accessnotconfigured", "has not been used in project", "api has not been used")) return {
		verdict: api === "UNKNOWN" ? "UNKNOWN" : api,
		short: `${name} API is not enabled`,
		cause: `HTTP ${status}: the ${name} API is switched off in the Google Cloud project that owns your OAuth client.${e.activationUrl ? ` Activation page: ${e.activationUrl}` : ""}`,
		fix: `Cloud Console → APIs & Services → Library → enable "Google ${name} API" in the SAME project as your OAuth client, wait 1–2 minutes, retry.`,
		fatal: true
	};
	if (status === 401 || has("unauthenticated", "invalid credentials", "autherror", "invalid_token")) return {
		verdict: "TOKEN_PROBLEM",
		short: "sign-in expired or token rejected",
		cause: `HTTP ${status}: Google rejected the access token (expired, revoked or malformed).`,
		fix: "Drop the cached token (chrome.identity.removeCachedAuthToken) and request a fresh one; if it persists sign out and sign in again.",
		fatal: true
	};
	if (status === 429 || has("ratelimitexceeded", "userratelimitexceeded", "quotaexceeded", "dailylimitexceeded", "resource_exhausted")) return {
		verdict: api,
		short: `${name} rate limit hit`,
		cause: `HTTP ${status}: too many ${name} API requests (per-user rate or project quota).`,
		fix: "Wait a minute and retry; lower NATIVE_PARALLEL / ZIP_PARALLEL; check the quota page in Cloud Console."
	};
	if (has("downloadquotaexceeded")) return {
		verdict: api,
		short: "file download quota exceeded",
		cause: "HTTP 403: Google throttled downloads of this specific file (too many recent downloads).",
		fix: "Try again in ~24h or make a copy of the file in Drive."
	};
	if (has("filenotdownloadable")) return {
		verdict: "URL_PROBLEM",
		short: "Google Doc/Sheet/Slide needs export",
		cause: "HTTP 403 fileNotDownloadable: this is a Google-native file; alt=media only works for real binary files.",
		fix: "Use /files/{id}/export?mimeType=... (resolveSource does this for docs.google.com links; the stored URL here was a Drive API URL)."
	};
	if (has("exportsizelimitexceeded")) return {
		verdict: api,
		short: "file too large to export",
		cause: "HTTP 403: Google only exports Docs/Sheets/Slides up to 10 MB.",
		fix: "Download it manually from Drive."
	};
	if (has("cannotdownloadabusivefile")) return {
		verdict: api,
		short: "Google flagged the file",
		cause: "HTTP 403: Drive refuses to serve files it flagged as malware/abuse.",
		fix: "Skip this file."
	};
	if (has("domainpolicy")) return {
		verdict: api,
		short: "blocked by Workspace admin policy",
		cause: "HTTP 403 domainPolicy: the school/organisation admin disabled this access.",
		fix: "Ask the Workspace admin, or open the file in the browser."
	};
	if (status === 403) return {
		verdict: api,
		short: "no permission for this file",
		cause: `HTTP 403 (${e.reason ?? e.status ?? "forbidden"}): token and ${name} API are fine, but this Google account may not open the file (not shared with it, or the owner disabled download for viewers).`,
		fix: "Open the link in the browser with the same account; if it fails there too, the file is not shared with that account."
	};
	if (status === 404) return {
		verdict: api,
		short: "file not found / not visible",
		cause: `HTTP 404: ${name} answers 404 both for a wrong file ID and for files this account cannot see.`,
		fix: "Check the file ID in the URL, and that the signed-in account (not another Chrome profile) has access."
	};
	if (status === 400) return {
		verdict: "URL_PROBLEM",
		short: "bad request",
		cause: `HTTP 400 (${e.reason ?? e.message ?? "invalid argument"}): the request URL/parameters are malformed.`,
		fix: "Inspect `resolvedUrl` in the log; for exports check the mimeType parameter."
	};
	if (status >= 500) return {
		verdict: api,
		short: `${name} server error`,
		cause: `HTTP ${status}: Google had a transient server problem.`,
		fix: "Retry in a moment."
	};
	return {
		verdict: "UNKNOWN",
		short: `HTTP ${status}`,
		cause: `HTTP ${status} with reason "${e.reason ?? "n/a"}" did not match any known pattern.`,
		fix: "Read `detail.bodyHead` in the log."
	};
};
var diagnoseNetwork = (err) => {
	const name = errName(err);
	const msg = errMsg(err);
	if (typeof navigator !== "undefined" && navigator.onLine === false) return {
		verdict: "NETWORK_PROBLEM",
		short: "offline",
		cause: "navigator.onLine is false: the device has no connection.",
		fix: "Reconnect and retry."
	};
	if (name === "TimeoutError" || /timed? ?out/i.test(msg)) return {
		verdict: "NETWORK_PROBLEM",
		short: "timed out",
		cause: `No answer from Google within ${PROBE_TIMEOUT_MS / 1e3}s.`,
		fix: "Check connection / VPN / proxy and retry."
	};
	if (name === "AbortError") return {
		verdict: "NETWORK_PROBLEM",
		short: "request aborted",
		cause: "The request was aborted before completing.",
		fix: "Retry."
	};
	if (err instanceof TypeError) {
		const gap = !coversGoogleApis(readManifest());
		return {
			verdict: "NETWORK_PROBLEM",
			short: "request blocked / network error",
			cause: `fetch threw TypeError "${msg}": the request never produced an HTTP response (offline, DNS, VPN/proxy, ad-blocker, CSP connect-src or CORS).${gap ? " The manifest has no host_permissions for googleapis.com." : ""}`,
			fix: gap ? "Add \"https://*.googleapis.com/*\" to host_permissions in the manifest and reload the extension." : "Check connection, disable blockers/VPN, and look at the Network tab for the blocked request."
		};
	}
	return {
		verdict: "UNKNOWN",
		short: "unexpected error",
		cause: `${name || "Error"}: ${msg}`,
		fix: "See the stack in the log."
	};
};
var diagnoseTokenError = (err) => {
	const m = errMsg(err);
	const base = {
		verdict: "TOKEN_PROBLEM",
		fatal: true
	};
	if (/EMPTY_TOKEN/.test(m)) return {
		...base,
		short: "sign-in returned no token",
		cause: "auth.getToken() resolved but the token is empty/undefined.",
		fix: "Make AuthService.getToken() return the token STRING (chrome.identity.getAuthToken gives { token } in MV3). Then sign out and in again."
	};
	if (/client id|client_id|bad client|invalid_client/i.test(m)) return {
		...base,
		short: "OAuth client misconfigured",
		cause: `Google rejected the OAuth client ("${m}").`,
		fix: "manifest oauth2.client_id must be a Chrome-extension client whose Application ID equals this extension's ID (see env.extensionId in the log)."
	};
	if (/did not approve|not granted|revoked|denied|consent/i.test(m)) return {
		...base,
		short: "sign-in not approved",
		cause: `The user has not granted (or revoked) access: "${m}".`,
		fix: "Sign in again and accept the Drive/Classroom permission prompt."
	};
	if (/browser signin|not signed in|turned off|sign.?in/i.test(m)) return {
		...base,
		short: "not signed in to Chrome",
		cause: `Chrome has no signed-in Google account: "${m}".`,
		fix: "Sign in to Chrome (or use the web-auth flow) and retry."
	};
	return {
		...base,
		short: "could not get a token",
		cause: `auth.getToken() threw ${errName(err) || "Error"}: "${m}".`,
		fix: "See the stack in the log; check the identity permission and oauth2 block in the manifest."
	};
};
var diagnoseChromeCode = (code, info) => {
	const c = code ?? "UNKNOWN";
	if (c === "USER_CANCELED") return {
		verdict: "CHROME_DOWNLOAD_PROBLEM",
		short: "cancelled",
		cause: "Cancelled by the user or by Chrome.",
		fix: "Retry."
	};
	if (c.startsWith("FILE_")) return {
		verdict: "DISK_OR_ZIP_PROBLEM",
		short: friendly(c),
		cause: `Chrome could not write the file to disk (${c}): permissions, full disk, name too long or blocked by security.`,
		fix: "Free disk space / check the Downloads folder permissions / shorten the title."
	};
	if (c.startsWith("NETWORK_")) return {
		verdict: "NETWORK_PROBLEM",
		short: friendly(c),
		cause: `Chrome lost the connection (${c}).`,
		fix: "Check the connection and retry."
	};
	if (c === "SERVER_UNAUTHORIZED") return {
		verdict: "TOKEN_PROBLEM",
		short: "server said 401",
		cause: "Server answered 401 to Chrome's request: the Authorization header was missing or rejected.",
		fix: "Refresh the token and retry.",
		fatal: true
	};
	if (c === "SERVER_FORBIDDEN") return {
		verdict: familyVerdict(info),
		short: "server said 403",
		cause: "Server answered 403 to Chrome's request (permission, scope or API disabled).",
		fix: "See the probe result in this log entry."
	};
	if (c === "SERVER_BAD_CONTENT") return {
		verdict: familyVerdict(info),
		short: "server said 404",
		cause: "Server answered 404: the file ID is wrong or not visible to this account.",
		fix: "Check the file ID and account."
	};
	if (c.startsWith("SERVER_")) return {
		verdict: familyVerdict(info),
		short: friendly(c),
		cause: `Server-side failure (${c}).`,
		fix: "Retry later."
	};
	return {
		verdict: "CHROME_DOWNLOAD_PROBLEM",
		short: friendly(c),
		cause: `Chrome interrupted the download (${c}).`,
		fix: "Check chrome://downloads for details."
	};
};
var diagnoseChromeThrow = (err) => {
	const m = errMsg(err);
	if (/invalid filename/i.test(m)) return {
		verdict: "CHROME_DOWNLOAD_PROBLEM",
		short: "invalid file name",
		cause: `chrome.downloads rejected the path: "${m}".`,
		fix: "Check cleanSegment() output (reserved characters, trailing dots, empty names)."
	};
	if (/invalid url|url/i.test(m)) return {
		verdict: "URL_PROBLEM",
		short: "invalid URL",
		cause: `chrome.downloads rejected the URL: "${m}".`,
		fix: "Inspect `resolvedUrl` in the log."
	};
	if (/permission|not allowed|downloads/i.test(m)) return {
		verdict: "ENVIRONMENT_PROBLEM",
		short: "missing downloads permission",
		cause: `chrome.downloads threw "${m}".`,
		fix: "Add \"downloads\" to permissions in manifest.json and reload the extension."
	};
	return {
		verdict: "CHROME_DOWNLOAD_PROBLEM",
		short: "couldn't start",
		cause: `chrome.downloads.download threw ${errName(err) || "Error"}: "${m}".`,
		fix: "See the stack in the log."
	};
};
var diagnoseZipError = (err) => {
	const name = errName(err);
	const msg = errMsg(err);
	if (name === "QuotaExceededError" || /no space|disk full|quota/i.test(msg)) return {
		verdict: "DISK_OR_ZIP_PROBLEM",
		short: "disk is full",
		cause: `Writing the zip failed (${name || msg}).`,
		fix: "Free disk space or save to another drive."
	};
	if (name === "NotAllowedError" || name === "SecurityError") return {
		verdict: "DISK_OR_ZIP_PROBLEM",
		short: "no permission to write the file",
		cause: `The browser refused write access to the chosen file (${name}).`,
		fix: "Pick the location again; avoid protected folders."
	};
	if (name === "NotFoundError" || name === "InvalidStateError") return {
		verdict: "DISK_OR_ZIP_PROBLEM",
		short: "target file vanished or is locked",
		cause: `The chosen zip file was moved, deleted or locked while writing (${name}).`,
		fix: "Close programs using it and retry."
	};
	if (err instanceof TypeError || /network|fetch|connection|terminated/i.test(msg)) return diagnoseNetwork(err);
	return {
		verdict: "DISK_OR_ZIP_PROBLEM",
		short: "zip/disk write failed",
		cause: `${name || "Error"}: ${msg}`,
		fix: "See the stack in the log."
	};
};
var diagnoseWrongBody = (kind, head, info) => {
	if (kind === "html") {
		if (/accounts\.google\.com|ServiceLogin|Sign in/i.test(head)) return {
			verdict: "TOKEN_PROBLEM",
			short: "redirected to Google sign-in",
			cause: "The server answered with Google's login page: the bearer token was not accepted for this URL.",
			fix: "Use a googleapis.com URL (Drive API) with a valid token instead of a web URL."
		};
		return {
			verdict: "URL_PROBLEM",
			short: "got a web page instead of the file",
			cause: `${info.host} returned HTML (a viewer/landing page), not file bytes.`,
			fix: "Use https://www.googleapis.com/drive/v3/files/{id}?alt=media for Drive files."
		};
	}
	if (/"kind"\s*:\s*"drive#file"/.test(head)) return {
		verdict: "URL_PROBLEM",
		short: "got file metadata instead of the file",
		cause: "The Drive API returned the file's metadata JSON: the URL is missing ?alt=media.",
		fix: "Append alt=media (resolveSource does this automatically)."
	};
	return {
		verdict: "URL_PROBLEM",
		short: "got JSON instead of the file",
		cause: `${familyName(info)} returned JSON, not file bytes: this endpoint is not a download endpoint.`,
		fix: "Point the material at a file URL, not an API resource URL."
	};
};
var viewPageDiagnosis = (src) => {
	let where = src.original;
	try {
		const u = new URL(src.original);
		where = `${u.hostname}${u.pathname}`;
	} catch {}
	return {
		verdict: "URL_PROBLEM",
		short: "link is a web page, not a file",
		cause: `${where} is a web viewer URL and no Drive file ID could be extracted, so it cannot be mapped to a downloadable API URL.`,
		fix: "Store driveFile.id from the Classroom API and use https://www.googleapis.com/drive/v3/files/{id}?alt=media; skip links/YouTube/forms attachments."
	};
};
var traceError = (ctx, err) => {
	const d = ctx.diagnosis;
	const label = `[Downloads:diag][${activeRunId}] ${d?.verdict ?? "UNKNOWN"} · ${ctx.stage}${ctx.errorCode ? ` · ${ctx.errorCode}` : ""}`;
	console.log(label, {
		verdict: d?.verdict,
		cause: d?.cause,
		fix: d?.fix,
		stage: ctx.stage,
		title: ctx.material?.title,
		course: ctx.material?.course,
		apiFamily: ctx.apiFamily,
		host: ctx.urlHost,
		status: ctx.status,
		contentType: ctx.contentType,
		errorCode: ctx.errorCode,
		token: ctx.tokenMeta,
		detail: ctx.detail,
		message: err instanceof Error ? `${err.name}: ${err.message}` : err !== void 0 ? String(err) : void 0,
		stack: err instanceof Error ? err.stack : new Error(label).stack
	});
};
var traceOk = (material, detail) => {
	console.log(`[Downloads:diag][${activeRunId}] OK · ${material.title}`, detail);
};
var Run = class {
	mode;
	total;
	id = Math.random().toString(36).slice(2, 7);
	started = Date.now();
	failures = [];
	blocker;
	preflightMs;
	transferMs;
	budget = { used: 0 };
	ok = 0;
	constructor(mode, total) {
		this.mode = mode;
		this.total = total;
		activeRunId = this.id;
	}
	fail(title, diagnosis) {
		this.failures.push({
			title,
			diagnosis
		});
	}
	get failedLabels() {
		return this.failures.map((f) => `${f.title} (${f.diagnosis.short})`);
	}
	begin(sources) {
		console.log(`[Downloads:diag][${this.id}] START ${this.mode}`, {
			total: this.total,
			env: snapshotEnv(),
			sources: sources.map((s) => ({
				title: s.material.title,
				original: s.original,
				resolvedUrl: s.url,
				rewritten: s.rewritten,
				host: s.info.host,
				apiFamily: s.info.apiFamily,
				ext: s.ext,
				sendsToken: needsAuth(s.info.host)
			}))
		});
	}
	summary() {
		const byVerdict = {};
		for (const f of this.failures) byVerdict[f.diagnosis.verdict] = (byVerdict[f.diagnosis.verdict] ?? 0) + 1;
		const top = Object.entries(byVerdict).sort((a, b) => b[1] - a[1])[0]?.[0];
		const rep = this.blocker ?? this.failures.find((f) => f.diagnosis.verdict === top)?.diagnosis;
		console.log(`[Downloads:diag][${this.id}] SUMMARY`, {
			mode: this.mode,
			total: this.total,
			ok: this.ok,
			failed: this.failures.length,
			blockedByPreflight: !!this.blocker,
			byVerdict,
			likelyRootCause: rep ? {
				verdict: rep.verdict,
				cause: rep.cause,
				fix: rep.fix
			} : "none: every file transferred",
			preflightMs: this.preflightMs,
			transferMs: this.transferMs,
			readAheadBytesLeftOver: this.budget.used,
			elapsedMs: Date.now() - this.started
		});
	}
};
var Incoming = class {
	budget;
	head = [];
	headDone = false;
	headError;
	reader;
	ready;
	cancelled = false;
	expected;
	constructor(response, budget) {
		this.budget = budget;
		this.reader = response.body.getReader();
		const len = Number(response.headers.get("content-length"));
		this.expected = Number.isFinite(len) && len > 0 && !response.headers.get("content-encoding") ? len : void 0;
		this.ready = this.fill();
	}
	async fill() {
		let bytes = 0;
		try {
			while (!this.cancelled && bytes < READ_AHEAD_PER_FILE && this.budget.used < READ_AHEAD_TOTAL) {
				const { done, value } = await this.reader.read();
				if (done) {
					this.headDone = true;
					return;
				}
				if (value.byteLength === 0) continue;
				this.head.push(value);
				bytes += value.byteLength;
				this.budget.used += value.byteLength;
			}
		} catch (e) {
			if (!this.cancelled) this.headError = e;
		}
	}
	async *chunks() {
		await this.ready;
		if (this.headError) throw this.headError;
		while (this.head.length) {
			const chunk = this.head.shift();
			this.budget.used -= chunk.byteLength;
			yield chunk;
		}
		if (this.headDone || this.cancelled) return;
		for (;;) {
			const { done, value } = await this.reader.read();
			if (done || this.cancelled) return;
			if (value.byteLength > 0) yield value;
		}
	}
	cancel() {
		if (this.cancelled) return Promise.resolve();
		this.cancelled = true;
		for (const c of this.head) this.budget.used -= c.byteLength;
		this.head.length = 0;
		return this.reader.cancel().catch(() => {});
	}
};
var DiskSink = class {
	file;
	parts = [];
	size = 0;
	inFlight = Promise.resolve();
	writeError;
	constructor(file) {
		this.file = file;
	}
	add(chunk) {
		if (chunk.byteLength === 0) return;
		const copy = new Uint8Array(chunk.byteLength);
		copy.set(chunk);
		this.parts.push(copy);
		this.size += copy.byteLength;
	}
	async pump(final = false) {
		if (this.writeError) throw this.writeError;
		if (this.size === 0 || this.size < WRITE_BLOCK && !final) return;
		const block = new Blob(this.parts);
		this.parts = [];
		this.size = 0;
		const previous = this.inFlight;
		const nextWrite = this.file.write(block).catch((err) => {
			this.writeError ??= err;
			throw err;
		});
		nextWrite.catch(() => {});
		this.inFlight = nextWrite;
		await previous;
		if (this.writeError) throw this.writeError;
	}
	async finish() {
		await this.pump(true);
		await this.inFlight;
		if (this.writeError) throw this.writeError;
	}
};
var Downloads = class {
	history = [];
	error = "";
	busy = false;
	progress = {
		done: 0,
		total: 0
	};
	picking = false;
	errorTimer;
	tokenPromise;
	tokenCache;
	preflightOkAt = 0;
	async start() {
		this.history = await load("history", []);
	}
	async download(materials) {
		if (materials.length === 0) return;
		this.clearError();
		const run = new Run("native", materials.length);
		const sources = materials.map(resolveSource);
		run.begin(sources);
		if (!nativeOk()) {
			const d = {
				verdict: "ENVIRONMENT_PROBLEM",
				short: "downloads unavailable here",
				cause: "chrome.downloads is undefined: this code is running outside the extension (or the manifest lacks the permission), so NOTHING can be downloaded.",
				fix: "Run it as the loaded extension and add \"downloads\" to permissions in manifest.json."
			};
			traceError({
				stage: "env",
				errorCode: "NO_CHROME_DOWNLOADS_API",
				diagnosis: d,
				detail: { wouldDownload: sources.map((s) => this.nativePath(s.material, s.ext)) }
			});
			run.blocker = d;
			run.summary();
			this.showError(`Download unavailable: ${d.short}`);
			return;
		}
		const tPre = Date.now();
		const pre = this.startPreflight(run, sources);
		const cleared = await pre.gate;
		run.preflightMs = Date.now() - tPre;
		if (!cleared) {
			run.summary();
			return;
		}
		const tXfer = Date.now();
		const saved = [];
		await this.pool(sources, NATIVE_PARALLEL, async (src) => {
			const d = await this.nativeDownload(src);
			if (d) run.fail(src.material.title, d);
			else {
				run.ok++;
				saved.push(src.material);
			}
		});
		run.transferMs = Date.now() - tXfer;
		await pre.done;
		run.summary();
		this.reportFailed(run);
		await this.record(saved.map((m) => ({
			title: m.title,
			course: m.course,
			at: Date.now()
		})));
	}
	async downloadZip(materials, zipName) {
		if (this.busy || this.picking || materials.length === 0) return;
		if (!canStream()) {
			traceError({
				stage: "env",
				errorCode: "NO_SAVE_FILE_PICKER",
				diagnosis: {
					verdict: "ENVIRONMENT_PROBLEM",
					short: "zip streaming unavailable",
					cause: "window.showSaveFilePicker does not exist here (non-Chromium browser, or an insecure/embedded context), so the zip cannot be streamed to disk. Falling back to separate downloads.",
					fix: "Open the app in a top-level Chrome window over HTTPS / as the extension page."
				},
				detail: snapshotEnv()
			});
			return this.download(materials);
		}
		this.picking = true;
		let handle = null;
		let pickError;
		try {
			handle = await this.pick(() => window.showSaveFilePicker({
				suggestedName: `${cleanSegment(zipName) || "materials"}.zip`,
				startIn: "downloads",
				id: "classy",
				types: [{
					description: "ZIP archive",
					accept: { "application/zip": [".zip"] }
				}]
			}));
		} catch (e) {
			pickError = e;
		} finally {
			this.picking = false;
		}
		if (pickError) {
			const name = errName(pickError);
			traceError({
				stage: "env",
				errorCode: `PICKER_${name || "FAILED"}`,
				diagnosis: {
					verdict: "ENVIRONMENT_PROBLEM",
					short: "save dialog unavailable",
					cause: `showSaveFilePicker threw ${name}: "${errMsg(pickError)}". SecurityError = cross-origin iframe; NotAllowedError = no user click right before the call.`,
					fix: "Call downloadZip directly from a click handler in a top-level page. Falling back to separate downloads."
				},
				detail: snapshotEnv()
			}, pickError);
			return this.download(materials);
		}
		if (!handle) return;
		this.busy = true;
		this.clearError();
		this.progress = {
			done: 0,
			total: materials.length
		};
		const run = new Run("zip", materials.length);
		const sources = materials.map(resolveSource);
		run.begin(sources);
		const used = /* @__PURE__ */ new Set();
		let count = 0;
		let tXfer = 0;
		let pre;
		let writable;
		let closed = false;
		try {
			const tPre = Date.now();
			pre = this.startPreflight(run, sources);
			const cleared = await pre.gate;
			run.preflightMs = Date.now() - tPre;
			if (!cleared) {
				await this.discardEmpty(handle);
				return;
			}
			tXfer = Date.now();
			writable = await handle.createWritable();
			const sink = new DiskSink(writable);
			let zipError;
			const zip = new Zip((err, chunk) => {
				if (err) zipError ??= err;
				else sink.add(chunk);
			});
			for await (const { source, incoming } of this.fetchInOrder(sources, run)) {
				const { material } = source;
				const folder = cleanSegment(material.topic) || "General";
				const name = cleanSegment(material.title) || "material";
				const path = this.unique(used, `${folder}/`, name, source.ext);
				const entry = new ZipPassThrough(path);
				zip.add(entry);
				let bytes = 0;
				const t0 = Date.now();
				try {
					for await (const chunk of incoming.chunks()) {
						bytes += chunk.byteLength;
						entry.push(chunk);
						if (zipError) throw zipError;
						await sink.pump();
					}
				} catch (e) {
					traceError({
						stage: "network_or_zip",
						material,
						urlHost: source.info.host,
						apiFamily: source.info.apiFamily,
						errorCode: "STREAM_FAILED_MID_FILE",
						diagnosis: diagnoseZipError(e),
						detail: {
							path,
							bytesReceived: bytes,
							expectedBytes: incoming.expected
						}
					}, e);
					throw e;
				} finally {
					await incoming.cancel();
				}
				entry.push(/* @__PURE__ */ new Uint8Array(0), true);
				if (zipError) throw zipError;
				await sink.pump();
				if (incoming.expected !== void 0 && bytes !== incoming.expected) traceError({
					stage: "network_or_zip",
					material,
					urlHost: source.info.host,
					errorCode: "SHORT_READ",
					diagnosis: {
						verdict: "NETWORK_PROBLEM",
						short: "file may be truncated",
						cause: `Received ${bytes} bytes but Content-Length said ${incoming.expected}.`,
						fix: "Retry; the connection was cut mid-file."
					}
				});
				else if (bytes === 0) traceError({
					stage: "content_type",
					material,
					urlHost: source.info.host,
					errorCode: "EMPTY_FILE",
					diagnosis: {
						verdict: familyVerdict(source.info),
						short: "file is empty",
						cause: "The server answered 200 with 0 bytes.",
						fix: "Check that the file really has content in Drive."
					}
				});
				else traceOk(material, {
					path,
					bytes,
					ms: Date.now() - t0
				});
				run.ok++;
				this.progress = {
					done: ++count,
					total: materials.length
				};
			}
			if (count === 0) {
				await writable.abort().catch(() => {});
				closed = true;
				await this.discardEmpty(handle);
				await pre?.done;
				this.reportFailed(run);
				return;
			}
			zip.end();
			if (zipError) throw zipError;
			await sink.finish();
			await writable.close();
			closed = true;
		} catch (e) {
			const d = diagnoseZipError(e);
			traceError({
				stage: "network_or_zip",
				errorCode: "ZIP_PIPELINE_FAILED",
				diagnosis: d,
				detail: {
					zipName,
					completedFiles: count,
					totalFiles: materials.length
				}
			}, e);
			run.fail(`${zipName}.zip`, d);
			if (writable && !closed) {
				await writable.abort().catch(() => {});
				closed = true;
			}
			this.showError(`Download stopped: ${d.short} (${errMsg(e) || "connection lost"})`);
			return;
		} finally {
			this.busy = false;
			if (tXfer) run.transferMs = Date.now() - tXfer;
			await pre?.done;
			run.summary();
		}
		this.reportFailed(run);
		await this.record([{
			title: `${zipName}.zip (${count} files)`,
			course: zipName,
			at: Date.now()
		}]);
	}
	/**
	* Answers "token problem or API problem?" BEFORE any file is requested:
	*   1. environment (permissions / picker)   2. token exists and is a real Google token
	*   3. tokeninfo: not expired + has the right scopes   4. Drive / Classroom API reachable
	* Returns false (and tells the user why) when a definite blocker is found.
	*/
	/**
	* Starts the preflight and returns as soon as transfers may begin (token ready, API probes launched
	* and nothing definitive blocking). `done` settles when ALL probes have been evaluated and logged.
	*/
	startPreflight(run, sources) {
		let ready;
		return {
			gate: new Promise((r) => ready = r),
			done: this.preflight(run, sources, () => ready(true)).then((ok) => {
				ready(ok);
				return ok;
			})
		};
	}
	async preflight(run, sources, onReady) {
		const checks = [];
		const add = (name, status, detail) => checks.push({
			name,
			status,
			detail
		});
		const state = {};
		const block = (d) => {
			state.blocker ??= d;
		};
		const call = async (url, headers) => {
			try {
				const res = await fetch(url, {
					headers,
					signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
				});
				const raw = await res.text().catch(() => "");
				return {
					ok: res.ok,
					status: res.status,
					raw,
					err: void 0
				};
			} catch (err) {
				return {
					ok: false,
					status: 0,
					raw: "",
					err
				};
			}
		};
		const mf = readManifest();
		if (run.mode === "native" && mf) {
			const hasPerm = (mf.permissions ?? []).includes("downloads");
			add("manifest.downloads", hasPerm ? "pass" : "fail");
			if (!hasPerm) block({
				verdict: "ENVIRONMENT_PROBLEM",
				short: "missing downloads permission",
				cause: "The manifest does not list \"downloads\" in permissions.",
				fix: "Add it to manifest.json and reload the extension.",
				fatal: true
			});
		}
		add("manifest.hostPermissions", "pass", {
			hostPermissions: mf?.host_permissions ?? null,
			note: coversGoogleApis(mf) ? "googleapis.com covered" : "no googleapis.com entry: not required, Google allows CORS for bearer requests"
		});
		add("online", typeof navigator === "undefined" || navigator.onLine !== false ? "pass" : "fail");
		const byFamily = {};
		for (const s of sources) byFamily[s.info.apiFamily] = (byFamily[s.info.apiFamily] ?? 0) + 1;
		const unresolved = sources.filter((s) => s.info.looksLikeViewPage).length;
		add("urls", unresolved ? "warn" : "pass", {
			byFamily,
			rewrittenToApi: sources.filter((s) => s.rewritten).length,
			unresolvableWebLinks: unresolved
		});
		const authed = sources.filter((s) => needsAuth(s.info.host));
		if (authed.length === 0) add("token", "skip", "no googleapis.com URLs in this batch");
		else {
			let token = "";
			try {
				token = await this.getAuthToken();
				const meta = tokenMeta(token);
				add("token.acquire", meta.shape === "google-oauth-access-token" ? "pass" : "warn", meta);
			} catch (err) {
				const d = diagnoseTokenError(err);
				add("token.acquire", "fail", { message: errMsg(err) });
				block(d);
			}
			const needsDrive = authed.some((s) => s.info.apiFamily === "drive");
			const needsClassroom = authed.some((s) => s.info.apiFamily === "classroom");
			const skipProbes = Date.now() - this.preflightOkAt < PREFLIGHT_TTL_MS;
			const bearer = token ? { Authorization: `Bearer ${token}` } : void 0;
			const run1 = token && !skipProbes;
			const tiP = run1 ? call(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`) : void 0;
			const driveP = run1 && needsDrive ? call("https://www.googleapis.com/drive/v3/about?fields=user", bearer) : void 0;
			const classP = run1 && needsClassroom ? call("https://classroom.googleapis.com/v1/courses?pageSize=1", bearer) : void 0;
			if (token && skipProbes) add("probes", "skip", "passed less than 60s ago");
			if (!state.blocker) onReady();
			if (tiP) {
				const ti = await tiP;
				if (ti.err) add("token.validate", "warn", { couldNotVerify: diagnoseNetwork(ti.err).short });
				else if (!ti.ok) {
					if (ti.status === 400 || ti.status === 401) {
						const e = parseGoogleError(ti.raw);
						add("token.validate", "fail", {
							status: ti.status,
							reason: e.reason,
							message: e.message
						});
						block({
							verdict: "TOKEN_PROBLEM",
							short: "token expired or revoked",
							cause: `Google's tokeninfo endpoint rejected the token (HTTP ${ti.status}, ${e.reason ?? "invalid_token"}).`,
							fix: "Drop the cached token (chrome.identity.removeCachedAuthToken) and request a new one; if it persists sign out and in again.",
							fatal: true
						});
					} else add("token.validate", "warn", { status: ti.status });
				} else {
					let data = {};
					try {
						data = JSON.parse(ti.raw);
					} catch {}
					const scopes = (data.scope ?? "").split(/\s+/).filter(Boolean);
					const expiresIn = Number(data.expires_in);
					add("token.validate", Number.isFinite(expiresIn) && expiresIn < 60 ? "warn" : "pass", {
						expiresInSec: expiresIn,
						clientId: data.azp ?? data.aud,
						scopes
					});
					if (needsDrive) {
						const full = scopes.includes(DRIVE_SCOPE_FULL) || scopes.includes(DRIVE_SCOPE_READONLY);
						const onlyFile = !full && scopes.includes(DRIVE_SCOPE_FILE);
						if (full) add("scope.drive", "pass");
						else if (onlyFile) add("scope.drive", "warn", "only drive.file: Drive can only serve files this app created/opened, Classroom attachments will 403/404");
						else {
							add("scope.drive", "fail", { have: scopes });
							block({
								verdict: "TOKEN_PROBLEM",
								short: "token has no Drive scope",
								cause: `The token's scopes (${scopes.join(", ") || "none"}) do not include drive or drive.readonly, so every Drive download will fail with 403.`,
								fix: `Add "${DRIVE_SCOPE_READONLY}" to oauth2.scopes in the manifest, then sign out and in again.`,
								fatal: true
							});
						}
					}
					if (needsClassroom) {
						const ok = scopes.some((s) => s.includes("/auth/classroom."));
						add("scope.classroom", ok ? "pass" : "fail", { have: scopes });
						if (!ok) block({
							verdict: "TOKEN_PROBLEM",
							short: "token has no Classroom scope",
							cause: "No https://www.googleapis.com/auth/classroom.* scope on the token.",
							fix: "Add the classroom scopes to oauth2.scopes and sign in again.",
							fatal: true
						});
					}
				}
			}
			if (driveP && !state.blocker) {
				const probeUrl = "https://www.googleapis.com/drive/v3/about?fields=user";
				const p = await driveP;
				if (p.err) add("api.drive", "warn", { couldNotReach: diagnoseNetwork(p.err).cause });
				else if (!p.ok) {
					const e = parseGoogleError(p.raw);
					const d = diagnoseHttp(p.status, e, classifyUrl(probeUrl));
					add("api.drive", d.fatal ? "fail" : "warn", {
						status: p.status,
						reason: e.reason,
						short: d.short
					});
					if (d.fatal) block(d);
				} else add("api.drive", "pass", { status: p.status });
			}
			if (classP && !state.blocker) {
				const probeUrl = "https://classroom.googleapis.com/v1/courses?pageSize=1";
				const p = await classP;
				if (p.err) add("api.classroom", "warn", { couldNotReach: diagnoseNetwork(p.err).cause });
				else if (!p.ok) {
					const e = parseGoogleError(p.raw);
					const d = diagnoseHttp(p.status, e, classifyUrl(probeUrl));
					add("api.classroom", d.fatal ? "fail" : "warn", {
						status: p.status,
						reason: e.reason,
						short: d.short
					});
					if (d.fatal) block(d);
				} else add("api.classroom", "pass", { status: p.status });
			}
		}
		const blocker = state.blocker;
		console.log(`[Downloads:diag][${run.id}] PREFLIGHT ${blocker ? "BLOCKED" : "OK"}`, {
			env: snapshotEnv(),
			checks,
			verdict: blocker?.verdict,
			cause: blocker?.cause,
			fix: blocker?.fix
		});
		if (!blocker && !checks.some((c) => c.status === "skip" && c.name === "probes") && checks.some((c) => c.name === "token.validate")) this.preflightOkAt = Date.now();
		if (blocker) {
			if (blocker.verdict === "TOKEN_PROBLEM") this.dropToken();
			run.blocker = blocker;
			this.showError(`Downloads blocked: ${blocker.short}. ${blocker.fix}`);
			return false;
		}
		return true;
	}
	dropToken() {
		this.tokenCache = void 0;
		this.preflightOkAt = 0;
	}
	async getAuthToken() {
		if (this.tokenCache && Date.now() - this.tokenCache.at < TOKEN_CACHE_MS) return this.tokenCache.value;
		if (!this.tokenPromise) this.tokenPromise = (async () => {
			let raw;
			try {
				raw = await auth.getToken();
			} catch (err) {
				traceError({
					stage: "token",
					tokenMeta: tokenMeta(void 0),
					errorCode: "AUTH_GET_TOKEN_FAILED",
					diagnosis: diagnoseTokenError(err)
				}, err);
				throw err;
			}
			const token = normalizeToken(raw);
			if (!token) {
				traceError({
					stage: "token",
					tokenMeta: tokenMeta(raw),
					errorCode: "EMPTY_TOKEN",
					diagnosis: diagnoseTokenError(/* @__PURE__ */ new Error("EMPTY_TOKEN"))
				});
				throw new Error("EMPTY_TOKEN");
			}
			this.tokenCache = {
				value: token,
				at: Date.now()
			};
			return token;
		})().finally(() => {
			this.tokenPromise = void 0;
		});
		return this.tokenPromise;
	}
	nativePath(m, ext) {
		return `Classy/${cleanSegment(m.course) || "Course"}/${cleanSegment(m.title) || "material"}.${cleanExt(ext)}`;
	}
	async nativeDownload(src) {
		const { material, info } = src;
		const t0 = Date.now();
		if (info.looksLikeViewPage) {
			const d = viewPageDiagnosis(src);
			traceError({
				stage: "url_shape",
				material,
				urlHost: info.host,
				apiFamily: info.apiFamily,
				errorCode: "NATIVE_VIEW_URL",
				diagnosis: d,
				detail: src.original
			});
			return d;
		}
		let token = "";
		if (needsAuth(info.host)) try {
			token = await this.getAuthToken();
		} catch (err) {
			return diagnoseTokenError(err);
		}
		try {
			const options = {
				url: src.url,
				filename: this.nativePath(material, src.ext),
				conflictAction: "uniquify"
			};
			if (token) options.headers = [{
				name: "Authorization",
				value: `Bearer ${token}`
			}];
			const id = await chrome.downloads.download(options);
			if (typeof id !== "number") {
				const d = {
					verdict: "CHROME_DOWNLOAD_PROBLEM",
					short: "invalid download id",
					cause: `chrome.downloads.download resolved with ${String(id)} instead of a number (Chrome refused to start it, see chrome.runtime.lastError).`,
					fix: "Check the filename and URL in the log."
				};
				traceError({
					stage: "chrome_dl",
					material,
					urlHost: info.host,
					apiFamily: info.apiFamily,
					tokenMeta: tokenMeta(token),
					errorCode: "INVALID_DOWNLOAD_ID",
					diagnosis: d,
					detail: {
						id,
						resolvedUrl: src.url,
						filename: options.filename
					}
				});
				return d;
			}
			return await this.waitFor(id, src, token, {
				t0,
				startedMs: Date.now() - t0
			});
		} catch (e) {
			const d = diagnoseChromeThrow(e);
			traceError({
				stage: "chrome_dl",
				material,
				urlHost: info.host,
				apiFamily: info.apiFamily,
				tokenMeta: tokenMeta(token),
				errorCode: "CHROME_DOWNLOAD_THREW",
				diagnosis: d,
				detail: { resolvedUrl: src.url }
			}, e);
			return d;
		}
	}
	waitFor(id, src, token, timing) {
		return new Promise((resolve) => {
			let settled = false;
			const settle = (compute) => {
				if (settled) return;
				settled = true;
				chrome.downloads.onChanged.removeListener(onChanged);
				compute().then(resolve, (err) => {
					traceError({
						stage: "chrome_dl",
						material: src.material,
						errorCode: "VERIFY_THREW"
					}, err);
					resolve(null);
				});
			};
			const onChanged = (delta) => {
				if (delta.id !== id) return;
				const state = delta.state?.current;
				if (state === "complete") settle(() => this.verifyCompleted(id, src, timing));
				else if (state === "interrupted") settle(() => this.explainInterrupted(delta.error?.current, id, src, token));
			};
			chrome.downloads.onChanged.addListener(onChanged);
			chrome.downloads.search({ id }).then(([item]) => {
				if (!item) return;
				if (item.state === "complete") settle(() => this.verifyCompleted(id, src, timing));
				else if (item.state === "interrupted") settle(() => this.explainInterrupted(item.error, id, src, token));
			}).catch(() => {});
		});
	}
	/** Chrome says "complete" even when the server sent an HTML/JSON error page: check what landed. */
	async verifyCompleted(id, src, timing) {
		const [item] = await chrome.downloads.search({ id });
		if (!item) return null;
		const { material, info } = src;
		const mime = (item.mime ?? "").toLowerCase();
		const common = {
			stage: "content_type",
			material,
			urlHost: info.host,
			apiFamily: info.apiFamily,
			contentType: item.mime
		};
		const detail = {
			downloadId: id,
			file: item.filename,
			bytes: item.fileSize,
			finalUrl: item.finalUrl
		};
		if (mime.includes("text/html") && !HTML_EXT.has(src.ext)) {
			const d = diagnoseWrongBody("html", "", info);
			traceError({
				...common,
				errorCode: "HTML_INSTEAD_OF_FILE",
				diagnosis: d,
				detail
			});
			return d;
		}
		if (mime.includes("application/json") && !JSON_EXT.has(src.ext)) {
			const d = diagnoseWrongBody("json", "", info);
			traceError({
				...common,
				errorCode: "JSON_INSTEAD_OF_FILE",
				diagnosis: d,
				detail
			});
			return d;
		}
		if (item.fileSize === 0) {
			const d = {
				verdict: familyVerdict(info),
				short: "file is empty",
				cause: "Chrome saved a 0-byte file.",
				fix: "Check that the file really has content in Drive."
			};
			traceError({
				...common,
				errorCode: "EMPTY_FILE",
				diagnosis: d,
				detail
			});
			return d;
		}
		const total = Date.now() - timing.t0;
		traceOk(material, {
			...detail,
			mime: item.mime,
			timing: {
				totalMs: total,
				startedMs: timing.startedMs,
				downloadMs: total - timing.startedMs
			}
		});
		return null;
	}
	/** Chrome only reports "SERVER_FORBIDDEN": re-request one byte ourselves to read Google's real reason. */
	async explainInterrupted(code, id, src, token) {
		let d = null;
		let probe = "not needed";
		if (!code || code.startsWith("SERVER_")) try {
			const res = await fetch(src.url, {
				headers: {
					...token ? { Authorization: `Bearer ${token}` } : {},
					Range: "bytes=0-0"
				},
				signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
			});
			if (res.ok || res.status === 416) {
				await res.body?.cancel().catch(() => {});
				probe = `HTTP ${res.status}: server serves the file fine now, so the failure was transient`;
			} else {
				const e = parseGoogleError(await res.text().catch(() => ""));
				d = diagnoseHttp(res.status, e, src.info);
				probe = {
					status: res.status,
					reason: e.reason,
					message: e.message,
					activationUrl: e.activationUrl
				};
			}
		} catch (err) {
			d = diagnoseNetwork(err);
			probe = { networkError: errMsg(err) };
		}
		d ??= diagnoseChromeCode(code, src.info);
		if (d.verdict === "TOKEN_PROBLEM") this.dropToken();
		traceError({
			stage: "chrome_dl",
			material: src.material,
			urlHost: src.info.host,
			apiFamily: src.info.apiFamily,
			tokenMeta: tokenMeta(token),
			errorCode: code ?? "INTERRUPTED",
			diagnosis: d,
			detail: {
				downloadId: id,
				chromeCode: code,
				resolvedUrl: src.url,
				probe
			}
		});
		return d;
	}
	async *fetchInOrder(sources, run) {
		const pending = /* @__PURE__ */ new Map();
		const start = (i) => {
			if (i < sources.length) pending.set(i, this.open(sources[i], run));
		};
		const initial = Math.min(ZIP_PARALLEL, sources.length);
		for (let i = 0; i < initial; i++) start(i);
		try {
			for (let i = 0; i < sources.length; i++) {
				const incoming = await pending.get(i);
				pending.delete(i);
				start(i + ZIP_PARALLEL);
				if (incoming) yield {
					source: sources[i],
					incoming
				};
			}
		} finally {
			const leftovers = [...pending.values()];
			pending.clear();
			await Promise.allSettled(leftovers.map(async (p) => {
				await (await p.catch(() => null))?.cancel();
			}));
		}
	}
	async open(src, run) {
		const { material, info } = src;
		const base = {
			material,
			urlHost: info.host,
			apiFamily: info.apiFamily
		};
		if (info.looksLikeViewPage) {
			const d = viewPageDiagnosis(src);
			traceError({
				...base,
				stage: "url_shape",
				errorCode: "VIEW_URL_NOT_BINARY",
				diagnosis: d,
				detail: src.original
			});
			run.fail(material.title, d);
			return null;
		}
		let token = "";
		if (needsAuth(info.host)) try {
			token = await this.getAuthToken();
		} catch (err) {
			run.fail(material.title, diagnoseTokenError(err));
			return null;
		}
		try {
			const response = await fetch(src.url, token ? { headers: { Authorization: `Bearer ${token}` } } : void 0);
			const contentType = response.headers.get("content-type");
			const ct = (contentType ?? "").toLowerCase();
			const common = {
				...base,
				status: response.status,
				contentType,
				tokenMeta: tokenMeta(token)
			};
			if (response.ok) {
				if (!response.body) {
					const d = {
						verdict: familyVerdict(info),
						short: "empty response body",
						cause: `HTTP ${response.status} with no body stream.`,
						fix: "Retry; if it repeats check the URL in the log."
					};
					traceError({
						...common,
						stage: "content_type",
						errorCode: "EMPTY_BODY",
						diagnosis: d,
						detail: { resolvedUrl: src.url }
					});
					run.fail(material.title, d);
					return null;
				}
				if (ct.includes("text/html") && !HTML_EXT.has(src.ext)) {
					const head = (await response.text().catch(() => "")).slice(0, 400);
					const d = diagnoseWrongBody("html", head, info);
					traceError({
						...common,
						stage: "content_type",
						errorCode: "HTML_INSTEAD_OF_FILE",
						diagnosis: d,
						detail: {
							head,
							resolvedUrl: src.url,
							finalUrl: response.url,
							redirected: response.redirected
						}
					});
					run.fail(material.title, d);
					return null;
				}
				if (ct.includes("application/json") && !JSON_EXT.has(src.ext)) {
					const head = (await response.text().catch(() => "")).slice(0, 400);
					const d = diagnoseWrongBody("json", head, info);
					traceError({
						...common,
						stage: "content_type",
						errorCode: "JSON_INSTEAD_OF_FILE",
						diagnosis: d,
						detail: {
							head,
							resolvedUrl: src.url
						}
					});
					run.fail(material.title, d);
					return null;
				}
				return new Incoming(response, run.budget);
			}
			const rawText = await response.text().catch(() => "");
			const parsed = parseGoogleError(rawText);
			const d = diagnoseHttp(response.status, parsed, info);
			if (d.verdict === "TOKEN_PROBLEM") this.dropToken();
			traceError({
				...common,
				stage: d.verdict === "TOKEN_PROBLEM" ? "http_auth" : "api_endpoint",
				errorCode: parsed.reason ?? `HTTP_${response.status}`,
				diagnosis: d,
				detail: {
					message: parsed.message,
					googleStatus: parsed.status,
					detailReasons: parsed.detailReasons,
					activationUrl: parsed.activationUrl,
					resolvedUrl: src.url,
					rewrittenFrom: src.rewritten ? src.original : void 0,
					bodyHead: rawText.slice(0, 300)
				}
			});
			run.fail(material.title, d);
		} catch (err) {
			const d = diagnoseNetwork(err);
			traceError({
				...base,
				stage: "network_or_zip",
				tokenMeta: tokenMeta(token),
				errorCode: "FETCH_THREW",
				diagnosis: d,
				detail: { resolvedUrl: src.url }
			}, err);
			run.fail(material.title, d);
		}
		return null;
	}
	async pool(items, size, work) {
		let next = 0;
		const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
			while (true) {
				const index = next++;
				if (index >= items.length) return;
				await work(items[index]);
			}
		});
		await Promise.all(workers);
	}
	unique(used, folder, name, extension) {
		let path = `${folder}${name}.${extension}`;
		for (let n = 2; used.has(path); n++) path = `${folder}${name} (${n}).${extension}`;
		used.add(path);
		return path;
	}
	async pick(picker) {
		try {
			return await picker();
		} catch (e) {
			if (isAbort(e)) return null;
			throw e;
		}
	}
	/** The save dialog already created an empty .zip on disk; remove it when nothing was written. */
	async discardEmpty(handle) {
		try {
			await handle.remove?.();
		} catch (e) {
			traceError({
				stage: "disk",
				errorCode: "EMPTY_ZIP_LEFT_BEHIND"
			}, e);
		}
	}
	async record(entries) {
		if (entries.length === 0) return;
		this.history = [...entries, ...this.history].slice(0, 50);
		await save("history", this.history);
	}
	reportFailed(run) {
		if (run.blocker) {
			this.showError(`Downloads blocked: ${run.blocker.short}. ${run.blocker.fix}`);
			return;
		}
		if (run.failures.length) this.showError(`Couldn't download: ${run.failedLabels.join("; ")}`);
	}
	clearError() {
		clearTimeout(this.errorTimer);
		this.error = "";
	}
	showError(message) {
		this.error = message;
		clearTimeout(this.errorTimer);
		this.errorTimer = setTimeout(() => {
			this.error = "";
		}, ERROR_TTL_MS);
	}
};
var downloads = new Downloads();
export { Icon as n, downloads as t };

//# sourceMappingURL=downloads.svelte.js.map