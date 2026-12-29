import { requireApiAccess } from "@/lib/access";
import { cleanTitle, createItem, getHousehold, parseOptionalDate, parseOwner } from "@/lib/board";
import { badRequest, json, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await requireApiAccess();
  if (denied) return denied;

  const household = await getHousehold();
  if (!household.personBName) {
    return badRequest("Name both people before adding this week's items.");
  }

  const body = await readJson(request);
  if (!body || typeof body !== "object") {
    return badRequest("Add a title and one owner.");
  }
  const record = body as Record<string, unknown>;
  const title = cleanTitle(record.title);
  const owner = parseOwner(record.owner);
  const date = "date" in record ? parseOptionalDate(record.date) : null;
  if (!title) {
    return badRequest("Give this item a short title.");
  }
  if (!owner) {
    return badRequest("Each item needs one named owner.");
  }
  if (date === undefined) {
    return badRequest("Use a date from this week, or leave the date blank.");
  }

  const item = await createItem(title, owner, date);
  return json({ item }, 201);
}
