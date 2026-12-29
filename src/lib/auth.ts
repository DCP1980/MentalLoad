export const UNLOCK_COOKIE = "mentalload_unlock";
export const UNLOCK_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

const TOKEN_MESSAGE = "mentalload-household-unlock";

export function householdPassphrase(): string {
  const unlockKey = process.env.HOUSEHOLD_UNLOCK_KEY?.trim() ?? "";
  if (unlockKey) return unlockKey;
  return process.env.HOUSEHOLD_PASSPHRASE?.trim() ?? "";
}

export function isPassphraseConfigured(): boolean {
  return householdPassphrase() !== "";
}

export async function unlockToken(passphrase: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(TOKEN_MESSAGE),
  );
  return bytesToHex(new Uint8Array(signature));
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return bytesToHex(new Uint8Array(digest));
}

export function timingSafeEqualHex(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

export async function passphraseMatches(candidate: string): Promise<boolean> {
  const expected = householdPassphrase();
  if (!expected) return false;
  const [left, right] = await Promise.all([sha256Hex(candidate), sha256Hex(expected)]);
  return timingSafeEqualHex(left, right);
}

export async function isValidUnlockCookie(value: string | undefined): Promise<boolean> {
  const passphrase = householdPassphrase();
  if (!passphrase || !value) return false;
  const expected = await unlockToken(passphrase);
  return timingSafeEqualHex(value, expected);
}

export function unlockCookieOptions(requestUrl: string) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: new URL(requestUrl).protocol === "https:",
    path: "/",
    maxAge: UNLOCK_MAX_AGE_SECONDS,
  };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
