import { requireApiAccess } from "@/lib/access";
import { cleanTitle, parseId, parseOptionalOwner } from "@/lib/board";
import { badRequest, json, readJson } from "@/lib/http";
import {
  confirmProposal,
  dismissProposal,
  getProposal,
  parseCategory,
  parseProposalDate,
  updateProposal,
} from "@/lib/intake";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const denied = await requireApiAccess();
  if (denied) return denied;

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) return badRequest("That proposal could not be found.");

  const existing = await getProposal(id);
  if (!existing) return json({ error: "That proposal could not be found." }, 404);
  if (existing.status !== "pending") {
    return badRequest("Only a waiting proposal can be edited.");
  }

  const body = await readJson(request);
  if (!body || typeof body !== "object") {
    return badRequest("Send the change to save.");
  }
  const record = body as Record<string, unknown>;
  const patch: {
    title?: string;
    category?: NonNullable<ReturnType<typeof parseCategory>>;
    relevantDate?: string | null;
    proposedOwner?: "a" | "b" | null;
  } = {};

  if ("title" in record) {
    const title = cleanTitle(record.title);
    if (!title) return badRequest("Give this proposal a short title.");
    patch.title = title;
  }
  if ("category" in record) {
    const category = parseCategory(record.category);
    if (!category) return badRequest("Choose one of the mail categories.");
    patch.category = category;
  }
  if ("relevantDate" in record) {
    const date = parseProposalDate(record.relevantDate);
    if (date === undefined) return badRequest("Use a real date, or leave the date blank.");
    patch.relevantDate = date;
  }
  if ("proposedOwner" in record) {
    const owner = parseOptionalOwner(record.proposedOwner);
    if (owner === undefined) return badRequest("Choose a person, or leave this unassigned.");
    patch.proposedOwner = owner;
  }
  if (
    patch.title === undefined &&
    patch.category === undefined &&
    patch.relevantDate === undefined &&
    patch.proposedOwner === undefined
  ) {
    return badRequest("Nothing to update.");
  }

  const proposal = await updateProposal(id, patch);
  return json({ proposal });
}

export async function POST(request: Request, context: RouteContext) {
  const denied = await requireApiAccess();
  if (denied) return denied;

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) return badRequest("That proposal could not be found.");

  const body = await readJson(request);
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const action = record.action;
  if (action === "dismiss") {
    const proposal = await dismissProposal(id);
    if (!proposal) return json({ error: "That proposal could not be found." }, 404);
    return json({ proposal });
  }
  if (action !== "confirm") {
    return badRequest("Confirm or dismiss this proposal.");
  }

  const owner = "owner" in record ? parseOptionalOwner(record.owner) : null;
  if (owner === undefined) {
    return badRequest("Choose a person, or leave this unassigned.");
  }
  const result = await confirmProposal(id, owner ?? null);
  if (!result) return json({ error: "That proposal could not be confirmed." }, 404);
  return json(result);
}
