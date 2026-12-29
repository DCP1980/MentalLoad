import { NextResponse } from "next/server";
import {
  GOOGLE_OAUTH_STATE_COOKIE,
  GOOGLE_OAUTH_VERIFIER_COOKIE,
  GOOGLE_SESSION_COOKIE,
  googleCookieOptions,
} from "@/lib/google-auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const response = NextResponse.redirect(new URL("/sign-in", request.url), 303);
  const googleExpired = googleCookieOptions(request.url, 0);
  response.cookies.set(GOOGLE_SESSION_COOKIE, "", googleExpired);
  response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, "", googleExpired);
  response.cookies.set(GOOGLE_OAUTH_VERIFIER_COOKIE, "", googleExpired);
  response.headers.set("cache-control", "private, no-store");
  return response;
}
