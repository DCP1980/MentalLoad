import { NextResponse } from "next/server";
import {
  GOOGLE_OAUTH_MAX_AGE_SECONDS,
  GOOGLE_OAUTH_STATE_COOKIE,
  GOOGLE_OAUTH_VERIFIER_COOKIE,
  createOauthState,
  createPkcePair,
  googleAuthConfig,
  googleAuthorizationUrl,
  googleCookieOptions,
  googleRedirectUri,
} from "@/lib/google-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const config = googleAuthConfig();
  if (!config.configured) {
    return NextResponse.redirect(new URL("/sign-in?error=unconfigured", request.url));
  }

  const state = createOauthState();
  const pkce = await createPkcePair();
  const redirectUri = googleRedirectUri(request.url);
  const response = NextResponse.redirect(
    googleAuthorizationUrl({
      clientId: config.clientId,
      redirectUri,
      state,
      challenge: pkce.challenge,
    }),
  );
  const cookie = googleCookieOptions(request.url, GOOGLE_OAUTH_MAX_AGE_SECONDS);
  response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, state, cookie);
  response.cookies.set(GOOGLE_OAUTH_VERIFIER_COOKIE, pkce.verifier, cookie);
  response.headers.set("cache-control", "private, no-store");
  return response;
}
