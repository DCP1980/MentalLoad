import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  UNLOCK_COOKIE,
  isPassphraseConfigured,
  isValidUnlockCookie,
} from "@/lib/auth";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/api/unlock") {
    return NextResponse.next();
  }

  const configured = isPassphraseConfigured();
  const unlocked =
    configured && (await isValidUnlockCookie(request.cookies.get(UNLOCK_COOKIE)?.value));

  if (!configured) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "This board is locked until the household passphrase is configured." },
        { status: 503, headers: { "cache-control": "private, no-store" } },
      );
    }
    return new NextResponse(
      "This household board stays closed until HOUSEHOLD_PASSPHRASE is set.",
      {
        status: 503,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "private, no-store",
        },
      },
    );
  }

  if (pathname.startsWith("/api/") && !unlocked) {
    return NextResponse.json(
      { error: "Unlock this household board first." },
      { status: 401, headers: { "cache-control": "private, no-store" } },
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
