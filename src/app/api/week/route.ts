import { getWeekBoard } from "@/lib/board";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const board = await getWeekBoard();
  return json(board);
}
