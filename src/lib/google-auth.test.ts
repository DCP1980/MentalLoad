import { afterEach, describe, expect, it } from "vitest";
import {
  GOOGLE_SIGN_IN_SCOPES,
  allowedGoogleEmails,
  createGoogleSessionCookie,
  googleAccountDecision,
  googleAuthConfig,
  googleAuthorizationUrl,
  isAllowedGoogleEmail,
  isGoogleAuthConfigured,
  readGoogleSessionEmail,
} from "./google-auth";

const originalEnv = { ...process.env };

function configureGoogleAuth(allowlist: string) {
  process.env.GOOGLE_CLIENT_ID = "test-google-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
  process.env.AUTH_SECRET = "test-auth-secret-value";
  process.env.ALLOWED_GOOGLE_EMAILS = allowlist;
}

afterEach(() => {
  process.env = { ...originalEnv };
});

describe("Google sign-in allowlist", () => {
  it("reads allowed accounts from ALLOWED_GOOGLE_EMAILS", () => {
    configureGoogleAuth(" Allowed.One@Example.test , allowed.two@example.test ");
    expect(allowedGoogleEmails()).toEqual([
      "allowed.one@example.test",
      "allowed.two@example.test",
    ]);
    expect(isAllowedGoogleEmail("ALLOWED.ONE@example.test")).toBe(true);
    expect(googleAccountDecision("allowed.two@example.test", true)).toBe("allow");
  });

  it("refuses a Google account that is not on the allowlist", () => {
    configureGoogleAuth("allowed.one@example.test,allowed.two@example.test");
    expect(isAllowedGoogleEmail("someone.else@example.test")).toBe(false);
    expect(googleAccountDecision("someone.else@example.test", true)).toBe("refuse");
  });

  it("refuses an unverified Google email even when the address is listed", () => {
    configureGoogleAuth("allowed.one@example.test");
    expect(googleAccountDecision("allowed.one@example.test", false)).toBe("refuse");
  });

  it("fails closed when the allowlist or Google sign-in secrets are missing", () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.AUTH_SECRET;
    delete process.env.ALLOWED_GOOGLE_EMAILS;
    expect(isGoogleAuthConfigured()).toBe(false);
    expect(googleAuthConfig()).toEqual({
      configured: false,
      reason: expect.stringContaining("Google sign-in"),
    });
    expect(isAllowedGoogleEmail("allowed.one@example.test")).toBe(false);
    expect(googleAccountDecision("allowed.one@example.test", true)).toBe("refuse");
  });
});

describe("Google session cookie", () => {
  it("keeps an allowed Google account signed in", async () => {
    configureGoogleAuth("allowed.one@example.test,allowed.two@example.test");
    const cookie = await createGoogleSessionCookie("Allowed.One@Example.test");
    expect(await readGoogleSessionEmail(cookie)).toBe("allowed.one@example.test");
  });

  it("does not keep a refused Google account signed in", async () => {
    configureGoogleAuth("allowed.one@example.test,allowed.two@example.test");
    await expect(createGoogleSessionCookie("someone.else@example.test")).rejects.toThrow(
      /cannot open/,
    );

    process.env.ALLOWED_GOOGLE_EMAILS = "someone.else@example.test";
    const foreignCookie = await createGoogleSessionCookie("someone.else@example.test");
    process.env.ALLOWED_GOOGLE_EMAILS = "allowed.one@example.test,allowed.two@example.test";
    expect(await readGoogleSessionEmail(foreignCookie)).toBeNull();
  });

  it("rejects a tampered session cookie", async () => {
    configureGoogleAuth("allowed.one@example.test");
    const cookie = await createGoogleSessionCookie("allowed.one@example.test");
    expect(await readGoogleSessionEmail(`${cookie}x`)).toBeNull();
    expect(await readGoogleSessionEmail("not-a-session")).toBeNull();
  });
});

describe("Google sign-in scopes", () => {
  it("asks only for identity scopes and never Gmail access", () => {
    expect(GOOGLE_SIGN_IN_SCOPES).toBe("openid email profile");
    expect(GOOGLE_SIGN_IN_SCOPES).not.toMatch(/gmail/i);
    const url = googleAuthorizationUrl({
      clientId: "test-google-client-id",
      redirectUri: "http://localhost:3000/api/auth/google/callback",
      state: "state",
      challenge: "challenge",
    });
    expect(url).toContain("scope=openid+email+profile");
    expect(url).not.toMatch(/gmail/i);
  });
});
