import { cookies } from "next/headers";
import {
  UNLOCK_COOKIE,
  isPassphraseConfigured,
  passphraseMatches,
  unlockCookieOptions,
  unlockToken,
  householdPassphrase,
} from "@/lib/auth";
import { badRequest, json, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isPassphraseConfigured()) {
    return json(
      { error: "This board is locked until the household passphrase is configured." },
      503,
    );
  }

  const body = await readJson(request);
  if (!body || typeof body !== "object") {
    return badRequest("Enter the household passphrase.");
  }
  const passphrase = (body as Record<string, unknown>).passphrase;
  if (typeof passphrase !== "string" || passphrase.trim() === "") {
    return badRequest("Enter the household passphrase.");
  }

  if (!(await passphraseMatches(passphrase.trim()))) {
    return json({ error: "That passphrase did not unlock the board." }, 401);
  }

  const token = await unlockToken(householdPassphrase());
  (await cookies()).set(UNLOCK_COOKIE, token, unlockCookieOptions(request.url));
  return json({ ok: true });
}
