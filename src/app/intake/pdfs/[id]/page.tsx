import Link from "next/link";
import { redirect } from "next/navigation";
import { getAccessState } from "@/lib/access";
import { parseId } from "@/lib/board";
import { getQuotePdfMeta } from "@/lib/quote-pdfs";
import { ClosedBoard } from "../../../closed-board";
import { QuotePdfViewer } from "../../../quote-pdf-viewer";

export const dynamic = "force-dynamic";

export default async function StoredQuotePdfPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const access = await getAccessState();
  if (access === "auth_unconfigured") {
    return (
      <ClosedBoard
        eyebrow="Household mail"
        message="This household board stays closed until Google sign-in is configured."
      />
    );
  }
  if (access === "signed_out") {
    redirect("/sign-in");
  }

  const { id: rawId } = await params;
  const id = parseId(rawId);
  const pdf = id ? await getQuotePdfMeta(id) : null;
  if (!pdf) {
    return (
      <main className="shell intake-shell">
        <p className="status">That quote PDF could not be found.</p>
        <Link className="names-link" href="/intake">
          Household mail
        </Link>
      </main>
    );
  }

  return (
    <QuotePdfViewer
      filename={pdf.filename}
      pdfId={pdf.id}
      vendor={pdf.vendor}
      jobTitle={pdf.jobTitle}
    />
  );
}
