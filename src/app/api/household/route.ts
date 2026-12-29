import { requireApiAccess } from "@/lib/access";
import { cleanName, updateHousehold } from "@/lib/board";
import { badRequest, json, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const denied = await requireApiAccess();
  if (denied) return denied;

  const body = await readJson(request);
  if (!body || typeof body !== "object") {
    return badRequest("Send both names.");
  }
  const record = body as Record<string, unknown>;
  const personAName = cleanName(record.personAName);
  const personBName = cleanName(record.personBName);
  if (!personAName || !personBName) {
    return badRequest("Each person needs a name, up to 40 characters.");
  }
  const household = await updateHousehold(personAName, personBName);
  return json({ household });
}
