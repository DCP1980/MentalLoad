import { redirect } from "next/navigation";
import { getAccessState } from "@/lib/access";
import { ClosedBoard } from "./closed-board";
import { WeekBoardScreen } from "./week-board";

export const dynamic = "force-dynamic";

export default async function Home() {
  const access = await getAccessState();
  if (access === "auth_unconfigured") {
    return (
      <ClosedBoard
        eyebrow="This week"
        message="This household board stays closed until Google sign-in is configured."
      />
    );
  }
  if (access === "signed_out") {
    redirect("/sign-in");
  }
  return <WeekBoardScreen />;
}
