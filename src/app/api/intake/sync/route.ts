import { requireApiAccess } from "@/lib/access";
import { json } from "@/lib/http";
import { getIntakeState, syncHouseholdMail } from "@/lib/intake";

export const dynamic = "force-dynamic";

export async function POST() {
  const denied = await requireApiAccess();
  if (denied) return denied;
  const result = await syncHouseholdMail();
  const state = await getIntakeState();
  if (!result.connected) {
    return json({ ...state, created: 0, skipped: 0, error: result.error }, 503);
  }
  if (result.error) {
    return json({ ...state, created: result.created, skipped: result.skipped, error: result.error }, 502);
  }
  return json({ ...state, created: result.created, skipped: result.skipped, error: null });
}
