import { unauthorized } from "next/navigation";
import { getAccessState } from "@/lib/access";
import { WeekBoardScreen } from "./week-board";

export const dynamic = "force-dynamic";

export default async function Home() {
  const access = await getAccessState();
  if (access === "unconfigured") {
    return (
      <main className="shell unlock-shell">
        <header className="top">
          <p className="eyebrow">This week</p>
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
  return <WeekBoardScreen />;
}
