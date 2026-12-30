import { requireApiAccess } from "@/lib/access";
import { parseId } from "@/lib/board";
import { json } from "@/lib/http";
import { contentDisposition, getStoredQuotePdf } from "@/lib/quote-pdfs";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const denied = await requireApiAccess();
  if (denied) return denied;

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) return json({ error: "That quote PDF could not be found." }, 404);

  const pdf = await getStoredQuotePdf(id);
  if (!pdf) return json({ error: "That quote PDF could not be found." }, 404);

  return new Response(Buffer.from(pdf.bytes), {
    status: 200,
    headers: {
      "content-type": "application/pdf",
      "content-disposition": contentDisposition(pdf.filename),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
