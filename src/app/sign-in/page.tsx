import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  GOOGLE_SESSION_COOKIE,
  isGoogleAuthConfigured,
  readGoogleSessionEmail,
} from "@/lib/google-auth";
import { ClosedBoard } from "../closed-board";

export const dynamic = "force-dynamic";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  if (!isGoogleAuthConfigured()) {
    return (
      <ClosedBoard
        eyebrow="This week"
        message="This household board stays closed until Google sign-in is configured."
      />
    );
  }

  const sessionEmail = await readGoogleSessionEmail(
    (await cookies()).get(GOOGLE_SESSION_COOKIE)?.value,
  );
  if (sessionEmail) {
    redirect("/");
  }

  const refused = params.error === "refused";
  const failed = params.error === "failed";

  return (
    <main className="shell unlock-shell">
      <header className="top">
        <p className="eyebrow">This week</p>
        <h1>Household board</h1>
        <p className="week-label">
          Sign in with Google to open this household board. This phone will stay signed in.
        </p>
      </header>
      <section className="setup">
        <h2>Google sign-in</h2>
        {refused ? (
          <p className="banner">This Google account cannot open this household board.</p>
        ) : null}
        {failed ? <p className="banner">Google sign-in did not finish. Try again.</p> : null}
        <p>Only the household Google accounts can get in. No household data is shown before that.</p>
        <div className="setup-actions">
          <a className="primary google-signin" href="/api/auth/google">
            Continue with Google
          </a>
        </div>
      </section>
    </main>
  );
}
