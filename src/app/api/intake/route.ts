import { requireApiAccess } from "@/lib/access";
import { getIntakeState } from "@/lib/intake";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireApiAccess();
  if (denied) return denied;
  const state = await getIntakeState();
  return json(state);
}
