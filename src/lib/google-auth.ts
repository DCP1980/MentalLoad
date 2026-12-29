export const GOOGLE_SESSION_COOKIE = "mentalload_google";
export const GOOGLE_OAUTH_STATE_COOKIE = "mentalload_google_state";
export const GOOGLE_OAUTH_VERIFIER_COOKIE = "mentalload_google_verifier";
export const GOOGLE_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
export const GOOGLE_OAUTH_MAX_AGE_SECONDS = 60 * 10;
export const GOOGLE_SIGN_IN_SCOPES = "openid email profile";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const SESSION_VERSION = "v1";

type GoogleJwk = {
  kid?: string;
  kty?: string;
  n?: string;
  e?: string;
  alg?: string;
};

type JwksCache = { keys: GoogleJwk[]; expiresAt: number };

const jwksCache = globalThis as unknown as { googleJwks?: JwksCache };

export type GoogleAuthConfig =
  | { configured: true; clientId: string; clientSecret: string; sessionSecret: string }
  | { configured: false; reason: string };

export type GoogleAccountDecision = "allow" | "refuse";

function env(name: string): string {
  return process.env[name]?.trim() ?? "";
}

export function googleAuthConfig(): GoogleAuthConfig {
  const clientId = env("GOOGLE_CLIENT_ID");
  const clientSecret = env("GOOGLE_CLIENT_SECRET");
  const sessionSecret = env("AUTH_SECRET");
  if (!clientId || !clientSecret || !sessionSecret || allowedGoogleEmails().length === 0) {
    return {
      configured: false,
      reason:
        "This household board stays closed until Google sign-in is configured.",
    };
  }
  return { configured: true, clientId, clientSecret, sessionSecret };
}

export function isGoogleAuthConfigured(): boolean {
  return googleAuthConfig().configured;
}

export function allowedGoogleEmails(): string[] {
  return env("ALLOWED_GOOGLE_EMAILS")
    .split(",")
    .map((value) => normalizeEmail(value))
    .filter((value) => value !== "");
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isAllowedGoogleEmail(email: string | undefined): boolean {
  const normalized = normalizeEmail(email ?? "");
  if (!normalized) return false;
  return allowedGoogleEmails().includes(normalized);
}

export function googleAccountDecision(
  email: string | undefined,
  emailVerified: boolean,
): GoogleAccountDecision {
  if (!emailVerified) return "refuse";
  return isAllowedGoogleEmail(email) ? "allow" : "refuse";
}

export function googleRedirectUri(requestUrl: string): string {
  const configured = env("GOOGLE_REDIRECT_URI");
  if (configured) return configured;
  return new URL("/api/auth/google/callback", requestUrl).toString();
}

export function googleCookieOptions(requestUrl: string, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: new URL(requestUrl).protocol === "https:",
    path: "/",
    maxAge,
  };
}

export async function createGoogleSessionCookie(email: string): Promise<string> {
  const config = googleAuthConfig();
  if (!config.configured) {
    throw new Error("Google sign-in is not configured.");
  }
  const normalized = normalizeEmail(email);
  if (!isAllowedGoogleEmail(normalized)) {
    throw new Error("That Google account cannot open this household board.");
  }
  const expiresAt = Math.floor(Date.now() / 1000) + GOOGLE_SESSION_MAX_AGE_SECONDS;
  const payload = `${SESSION_VERSION}|${normalized}|${expiresAt}`;
  const signature = await hmacHex(config.sessionSecret, payload);
  return `${bytesToBase64Url(new TextEncoder().encode(payload))}.${signature}`;
}

export async function readGoogleSessionEmail(
  cookieValue: string | undefined,
): Promise<string | null> {
  const config = googleAuthConfig();
  if (!config.configured || !cookieValue) return null;
  const separator = cookieValue.lastIndexOf(".");
  if (separator <= 0) return null;
  const encodedPayload = cookieValue.slice(0, separator);
  const signature = cookieValue.slice(separator + 1);
  let payload = "";
  try {
    payload = new TextDecoder().decode(base64UrlToBytes(encodedPayload));
  } catch {
    return null;
  }
  const expected = await hmacHex(config.sessionSecret, payload);
  if (!timingSafeEqualHex(signature, expected)) return null;
  const [version, email, expiresRaw] = payload.split("|");
  const expiresAt = Number(expiresRaw);
  if (version !== SESSION_VERSION || !email || !Number.isFinite(expiresAt)) return null;
  if (expiresAt <= Math.floor(Date.now() / 1000)) return null;
  if (!isAllowedGoogleEmail(email)) return null;
  return email;
}

export async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest(
    "SHA-256",
    toArrayBuffer(new TextEncoder().encode(verifier)),
  );
  return { verifier, challenge: bytesToBase64Url(new Uint8Array(digest)) };
}

export function createOauthState(): string {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(16)));
}

export function googleAuthorizationUrl(options: {
  clientId: string;
  redirectUri: string;
  state: string;
  challenge: string;
}): string {
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set("client_id", options.clientId);
  url.searchParams.set("redirect_uri", options.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_SIGN_IN_SCOPES);
  url.searchParams.set("state", options.state);
  url.searchParams.set("code_challenge", options.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export async function exchangeGoogleAuthCode(options: {
  code: string;
  redirectUri: string;
  verifier: string;
}): Promise<{ idToken: string }> {
  const config = googleAuthConfig();
  if (!config.configured) {
    throw new Error(config.reason);
  }
  const body = new URLSearchParams({
    code: options.code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: options.redirectUri,
    grant_type: "authorization_code",
    code_verifier: options.verifier,
  });
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    throw new Error("Google sign-in could not be completed.");
  }
  const json = (await response.json()) as { id_token?: string };
  if (!json.id_token) {
    throw new Error("Google sign-in did not return an identity token.");
  }
  return { idToken: json.id_token };
}

export async function verifyGoogleIdToken(
  idToken: string,
  audience: string,
): Promise<{ email: string; emailVerified: boolean }> {
  const parts = idToken.split(".");
  if (parts.length !== 3) {
    throw new Error("Google identity token was not valid.");
  }
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(encodedHeader))) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== "RS256" || !header.kid) {
    throw new Error("Google identity token was not valid.");
  }
  const jwk = await googleJwk(header.kid);
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    toArrayBuffer(base64UrlToBytes(encodedSignature)),
    toArrayBuffer(new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`)),
  );
  if (!valid) {
    throw new Error("Google identity token was not valid.");
  }
  const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(encodedPayload))) as {
    iss?: string;
    aud?: string | string[];
    exp?: number;
    email?: string;
    email_verified?: boolean | string;
  };
  const audienceMatches = Array.isArray(payload.aud)
    ? payload.aud.includes(audience)
    : payload.aud === audience;
  if (!payload.iss || !GOOGLE_ISSUERS.has(payload.iss) || !audienceMatches) {
    throw new Error("Google identity token was not valid.");
  }
  if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) {
    throw new Error("Google identity token was not valid.");
  }
  const email = normalizeEmail(payload.email ?? "");
  const emailVerified = payload.email_verified === true || payload.email_verified === "true";
  if (!email) {
    throw new Error("Google identity token was not valid.");
  }
  return { email, emailVerified };
}

async function googleJwk(kid: string): Promise<GoogleJwk> {
  const keys = await googleJwks();
  const match = keys.find((key) => key.kid === kid && key.n && key.e);
  if (!match) {
    jwksCache.googleJwks = undefined;
    const refreshed = await googleJwks();
    const retry = refreshed.find((key) => key.kid === kid && key.n && key.e);
    if (!retry) {
      throw new Error("Google identity token was not valid.");
    }
    return retry;
  }
  return match;
}

async function googleJwks(): Promise<GoogleJwk[]> {
  if (jwksCache.googleJwks && jwksCache.googleJwks.expiresAt > Date.now()) {
    return jwksCache.googleJwks.keys;
  }
  const response = await fetch(GOOGLE_JWKS_URL);
  if (!response.ok) {
    throw new Error("Google sign-in keys could not be loaded.");
  }
  const json = (await response.json()) as { keys?: GoogleJwk[] };
  const keys = json.keys ?? [];
  jwksCache.googleJwks = { keys, expiresAt: Date.now() + 60 * 60 * 1000 };
  return keys;
}

async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    toArrayBuffer(new TextEncoder().encode(value)),
  );
  return bytesToHex(new Uint8Array(signature));
}

function timingSafeEqualHex(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}
