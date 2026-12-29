import { unauthorized } from "next/navigation";
import { getAccessState } from "@/lib/access";
import { IntakeScreen } from "../intake-screen";

export const dynamic = "force-dynamic";

export default async function IntakePage() {
  const access = await getAccessState();
  if (access === "unconfigured") {
    return (
      <main className="shell unlock-shell">
        <header className="top">
          <p className="eyebrow">Household mail</p>
          <h1>Board locked</h1>
          <p className="week-label">
            This household board stays closed until HOUSEHOLD_UNLOCK_KEY is set.
          </p>
        </header>
      </main>
    );
  }
  if (access === "locked") {
    unauthorized();
  }
  return <IntakeScreen />;
}
