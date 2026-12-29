import { cleanTitle, createItem, getHousehold, parseOwner } from "@/lib/board";
import { badRequest, json, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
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
  if (!title) {
    return badRequest("Give this item a short title.");
  }
  if (!owner) {
    return badRequest("Each item needs one named owner.");
  }

  const item = await createItem(title, owner);
  return json({ item }, 201);
}
