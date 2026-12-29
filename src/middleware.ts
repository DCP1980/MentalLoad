import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  GOOGLE_SESSION_COOKIE,
  isGoogleAuthConfigured,
  readGoogleSessionEmail,
} from "@/lib/google-auth";

const GOOGLE_PUBLIC_PATHS = new Set([
  "/sign-in",
  "/api/auth/google",
  "/api/auth/google/callback",
  "/api/auth/logout",
]);

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!isGoogleAuthConfigured()) {
    if (pathname === "/sign-in") {
      return NextResponse.next();
    }
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "This board is locked until Google sign-in is configured." },
        { status: 503, headers: { "cache-control": "private, no-store" } },
      );
    }
    return new NextResponse(
      "This household board stays closed until Google sign-in is configured.",
      {
        status: 503,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "private, no-store",
        },
      },
    );
  }

  if (GOOGLE_PUBLIC_PATHS.has(pathname)) {
    return NextResponse.next();
  }

  const googleEmail = await readGoogleSessionEmail(
    request.cookies.get(GOOGLE_SESSION_COOKIE)?.value,
  );

  if (!googleEmail) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Sign in with Google first." },
        { status: 401, headers: { "cache-control": "private, no-store" } },
      );
    }
    const signIn = request.nextUrl.clone();
    signIn.pathname = "/sign-in";
    signIn.search = "";
    return NextResponse.redirect(signIn);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
