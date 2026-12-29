import { NextResponse } from "next/server";
import {
  GOOGLE_OAUTH_STATE_COOKIE,
  GOOGLE_OAUTH_VERIFIER_COOKIE,
  GOOGLE_SESSION_COOKIE,
  GOOGLE_SESSION_MAX_AGE_SECONDS,
  createGoogleSessionCookie,
  exchangeGoogleAuthCode,
  googleAccountDecision,
  googleAuthConfig,
  googleCookieOptions,
  googleRedirectUri,
  verifyGoogleIdToken,
} from "@/lib/google-auth";

export const dynamic = "force-dynamic";

function clearOauthCookies(response: NextResponse, requestUrl: string) {
  const expired = googleCookieOptions(requestUrl, 0);
  response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, "", expired);
  response.cookies.set(GOOGLE_OAUTH_VERIFIER_COOKIE, "", expired);
}

function signInRedirect(request: Request, error: string) {
  const response = NextResponse.redirect(new URL(`/sign-in?error=${error}`, request.url));
  clearOauthCookies(response, request.url);
  response.cookies.set(GOOGLE_SESSION_COOKIE, "", googleCookieOptions(request.url, 0));
  response.headers.set("cache-control", "private, no-store");
  return response;
}

export async function GET(request: Request) {
  const config = googleAuthConfig();
  if (!config.configured) {
    return signInRedirect(request, "unconfigured");
  }

  const url = new URL(request.url);
  if (url.searchParams.get("error")) {
    return signInRedirect(request, "failed");
  }

  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const cookieHeader = request.headers.get("cookie") ?? "";
  const cookies = parseCookies(cookieHeader);
  const expectedState = cookies[GOOGLE_OAUTH_STATE_COOKIE] ?? "";
  const verifier = cookies[GOOGLE_OAUTH_VERIFIER_COOKIE] ?? "";
  if (!code || !state || !expectedState || state !== expectedState || !verifier) {
    return signInRedirect(request, "failed");
  }

  try {
    const { idToken } = await exchangeGoogleAuthCode({
      code,
      redirectUri: googleRedirectUri(request.url),
      verifier,
    });
    const identity = await verifyGoogleIdToken(idToken, config.clientId);
    if (googleAccountDecision(identity.email, identity.emailVerified) !== "allow") {
      return signInRedirect(request, "refused");
    }

    const session = await createGoogleSessionCookie(identity.email);
    const response = NextResponse.redirect(new URL("/", request.url));
    clearOauthCookies(response, request.url);
    response.cookies.set(
      GOOGLE_SESSION_COOKIE,
      session,
      googleCookieOptions(request.url, GOOGLE_SESSION_MAX_AGE_SECONDS),
    );
    response.headers.set("cache-control", "private, no-store");
    return response;
  } catch {
    return signInRedirect(request, "failed");
  }
}

function parseCookies(header: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    cookies[name] = decodeURIComponent(value);
  }
  return cookies;
}
