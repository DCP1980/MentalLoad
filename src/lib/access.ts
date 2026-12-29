import { cookies } from "next/headers";
import {
  UNLOCK_COOKIE,
  isPassphraseConfigured,
  isValidUnlockCookie,
} from "./auth";
import { json } from "./http";

export type AccessState = "unconfigured" | "locked" | "open";

export async function getAccessState(): Promise<AccessState> {
  if (!isPassphraseConfigured()) return "unconfigured";
  const cookie = (await cookies()).get(UNLOCK_COOKIE)?.value;
  return (await isValidUnlockCookie(cookie)) ? "open" : "locked";
}

export async function requireApiAccess(): Promise<Response | null> {
  const state = await getAccessState();
  if (state === "unconfigured") {
    return json(
      { error: "This board is locked until the household passphrase is configured." },
      503,
    );
  }
  if (state === "locked") {
    return json({ error: "Unlock this household board first." }, 401);
  }
  return null;
}
