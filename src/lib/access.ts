import { cookies } from "next/headers";
import {
  GOOGLE_SESSION_COOKIE,
  isGoogleAuthConfigured,
  readGoogleSessionEmail,
} from "./google-auth";
import { json } from "./http";

export type AccessState = "auth_unconfigured" | "signed_out" | "open";

export async function getGoogleSessionEmail(): Promise<string | null> {
  if (!isGoogleAuthConfigured()) return null;
  const cookie = (await cookies()).get(GOOGLE_SESSION_COOKIE)?.value;
  return readGoogleSessionEmail(cookie);
}

export async function getAccessState(): Promise<AccessState> {
  if (!isGoogleAuthConfigured()) return "auth_unconfigured";
  if (!(await getGoogleSessionEmail())) return "signed_out";
  return "open";
}

export async function requireApiAccess(): Promise<Response | null> {
  if (!isGoogleAuthConfigured()) {
    return json(
      { error: "This board is locked until Google sign-in is configured." },
      503,
    );
  }
  if (!(await getGoogleSessionEmail())) {
    return json({ error: "Sign in with Google first." }, 401);
  }
  return null;
}
