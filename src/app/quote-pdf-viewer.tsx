import Link from "next/link";

export function QuotePdfViewer({
  filename,
  pdfId,
  vendor,
  jobTitle,
  missing = false,
}: {
  filename: string;
  pdfId: string;
  vendor?: string;
  jobTitle?: string;
  missing?: boolean;
}) {
  if (missing) {
    return null;
  }

  const fileUrl = `/api/quote-pdfs/${pdfId}`;

  return (
    <main className="shell intake-shell pdf-shell">
      <header className="top">
        <p className="eyebrow">Quote PDF</p>
        <h1>{vendor || "Quote"}</h1>
        <p className="week-label">
          {jobTitle ? `${jobTitle}. ` : ""}
          Review the PDF here. This board never accepts a quote or contacts a vendor.
        </p>
        <div className="header-meta">
          <Link className="names-link" href="/intake">
            Household mail
          </Link>
          <a className="mail-link" href={fileUrl} target="_blank" rel="noreferrer">
            Open PDF
          </a>
        </div>
      </header>
      <p className="muted pdf-filename">{filename}</p>
      <iframe className="pdf-frame" title={filename} src={fileUrl} />
    </main>
  );
}
