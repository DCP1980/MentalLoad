import { requireApiAccess } from "@/lib/access";
import {
  cleanTitle,
  deleteItem,
  getItem,
  parseId,
  parseOptionalDate,
  parseOptionalOwner,
  updateItem,
} from "@/lib/board";
import { badRequest, json, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const denied = await requireApiAccess();
  if (denied) return denied;

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) {
    return badRequest("That item could not be found.");
  }

  const existing = await getItem(id);
  if (!existing) {
    return json({ error: "That item could not be found." }, 404);
  }

  const body = await readJson(request);
  if (!body || typeof body !== "object") {
    return badRequest("Send the change to save.");
  }
  const record = body as Record<string, unknown>;
  const patch: { title?: string; owner?: "a" | "b" | null; done?: boolean; date?: string | null } = {};

  if ("title" in record) {
    const title = cleanTitle(record.title);
    if (!title) return badRequest("Give this item a short title.");
    patch.title = title;
  }
  if ("owner" in record) {
    const owner = parseOptionalOwner(record.owner);
    if (owner === undefined) return badRequest("Choose one person, or leave this unassigned.");
    patch.owner = owner;
  }
  if ("done" in record) {
    if (typeof record.done !== "boolean") {
      return badRequest("Done must be true or false.");
    }
    patch.done = record.done;
  }
  if ("date" in record) {
    const date = parseOptionalDate(record.date, {
      allowDate: existing.date,
      allowAnyValidDate: true,
    });
    if (date === undefined) {
      return badRequest("Use a date from this week, or leave the date blank.");
    }
    patch.date = date;
  }
  if (
    patch.title === undefined &&
    patch.owner === undefined &&
    patch.done === undefined &&
    patch.date === undefined
  ) {
    return badRequest("Nothing to update.");
  }

  const item = await updateItem(id, patch);
  if (!item) {
    return json({ error: "That item could not be found." }, 404);
  }
  return json({ item });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const denied = await requireApiAccess();
  if (denied) return denied;

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) {
    return badRequest("That item could not be found.");
  }
  const removed = await deleteItem(id);
  if (!removed) {
    return json({ error: "That item could not be found." }, 404);
  }
  return new Response(null, {
    status: 204,
    headers: { "cache-control": "private, no-store" },
  });
}
