import { requireApiAccess } from "@/lib/access";
import { getWeekBoard } from "@/lib/board";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireApiAccess();
  if (denied) return denied;
  const board = await getWeekBoard();
  return json(board);
}
