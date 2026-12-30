import Link from "next/link";
import { redirect } from "next/navigation";
import { getAccessState } from "@/lib/access";
import { parseId } from "@/lib/board";
import { ensureQuotePdfs } from "@/lib/quote-pdfs";
import { ClosedBoard } from "../../../../closed-board";

export const dynamic = "force-dynamic";

export default async function QuotePdfPage({
  params,
}: {
  params: Promise<{ quoteId: string }>;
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

  const { quoteId: rawId } = await params;
  const quoteId = parseId(rawId);
  if (!quoteId) {
    return (
      <main className="shell intake-shell">
        <p className="status">That quote could not be found.</p>
        <Link className="names-link" href="/intake">
          Household mail
        </Link>
      </main>
    );
  }

  const pdfs = await ensureQuotePdfs(quoteId);
  if (pdfs.length === 1) {
    redirect(`/intake/pdfs/${pdfs[0].id}`);
  }

  return (
    <main className="shell intake-shell">
      <header className="top">
        <p className="eyebrow">Quote PDF</p>
        <h1>{pdfs.length > 1 ? "Choose a PDF" : "No PDF stored"}</h1>
        <p className="week-label">
          {pdfs.length > 1
            ? "This quote arrived with more than one PDF. Open the one you want to review."
            : "This quote has no PDF in the app. The original mail may have had no PDF, or the attachment can no longer be read."}
        </p>
        <div className="header-meta">
          <Link className="names-link" href="/intake">
            Household mail
          </Link>
        </div>
      </header>
      {pdfs.length > 1 ? (
        <section className="stack">
          {pdfs.map((pdf) => (
            <p key={pdf.id}>
              <Link className="message-link" href={`/intake/pdfs/${pdf.id}`}>
                Open {pdf.filename}
              </Link>
            </p>
          ))}
        </section>
      ) : null}
    </main>
  );
}
