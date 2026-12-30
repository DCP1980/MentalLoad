import { sql } from "./db";
import { gmailConnection, readQuotePdfFiles } from "./gmail";
import type { IncomingPdfFile } from "./classify";
import {
  asPdfBytes,
  isPdfBytes,
  MAX_QUOTE_PDF_BYTES,
  safePdfFilename,
} from "./pdf-file";
import type { QuotePdf } from "./types";

export { MAX_QUOTE_PDF_BYTES, isPdfBytes, safePdfFilename, asPdfBytes };

type QuotePdfRow = {
  id: string | number | bigint;
  quote_id: string | number | bigint;
  filename: string;
  content_type: string;
  byte_size: number;
  pdf_bytes: unknown;
};

type MissingPdfRow = {
  id: string | number | bigint;
  gmail_message_id: string;
};

function keepPdfFile(file: IncomingPdfFile): IncomingPdfFile | null {
  if (!isPdfBytes(file.bytes)) return null;
  if (file.bytes.byteLength === 0 || file.bytes.byteLength > MAX_QUOTE_PDF_BYTES) return null;
  return {
    filename: safePdfFilename(file.filename),
    bytes: file.bytes,
  };
}

export async function storeQuotePdfs(
  quoteId: string,
  files: IncomingPdfFile[],
): Promise<number> {
  let stored = 0;
  for (const file of files) {
    const kept = keepPdfFile(file);
    if (!kept) continue;
    await sql(
      `insert into quote_pdfs (quote_id, filename, content_type, byte_size, pdf_bytes)
       values ($1, $2, 'application/pdf', $3, $4)`,
      [quoteId, kept.filename, kept.bytes.byteLength, Buffer.from(kept.bytes)],
    );
    stored += 1;
  }
  await sql("update quotes set pdf_checked_at = now() where id = $1", [quoteId]);
  return stored;
}

export async function listQuotePdfs(): Promise<Map<string, QuotePdf[]>> {
  const rows = await sql<Pick<QuotePdfRow, "id" | "quote_id" | "filename">>(
    "select id, quote_id, filename from quote_pdfs order by id asc",
  );
  const byQuote = new Map<string, QuotePdf[]>();
  for (const row of rows) {
    const quoteId = String(row.quote_id);
    const list = byQuote.get(quoteId) ?? [];
    list.push({ id: String(row.id), filename: row.filename });
    byQuote.set(quoteId, list);
  }
  return byQuote;
}

export async function listQuotePdfsForQuote(quoteId: string): Promise<QuotePdf[]> {
  const rows = await sql<Pick<QuotePdfRow, "id" | "filename">>(
    "select id, filename from quote_pdfs where quote_id = $1 order by id asc",
    [quoteId],
  );
  return rows.map((row) => ({ id: String(row.id), filename: row.filename }));
}

export async function getStoredQuotePdf(
  id: string,
): Promise<{ id: string; quoteId: string; filename: string; bytes: Uint8Array } | null> {
  const rows = await sql<QuotePdfRow>(
    `select id, quote_id, filename, content_type, byte_size, pdf_bytes
     from quote_pdfs
     where id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  const bytes = asPdfBytes(row.pdf_bytes);
  if (!bytes || !isPdfBytes(bytes)) return null;
  return {
    id: String(row.id),
    quoteId: String(row.quote_id),
    filename: row.filename,
    bytes,
  };
}

export async function getQuotePdfMeta(
  id: string,
): Promise<{ id: string; quoteId: string; filename: string; vendor: string; jobTitle: string } | null> {
  const rows = await sql<{
    id: string | number | bigint;
    quote_id: string | number | bigint;
    filename: string;
    vendor: string;
    title: string;
  }>(
    `select p.id, p.quote_id, p.filename, q.vendor, j.title
     from quote_pdfs p
     join quotes q on q.id = p.quote_id
     join quote_jobs j on j.id = q.quote_job_id
     where p.id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    quoteId: String(row.quote_id),
    filename: row.filename,
    vendor: row.vendor,
    jobTitle: row.title,
  };
}

async function quoteMailId(quoteId: string): Promise<string | null> {
  const rows = await sql<{ gmail_message_id: string }>(
    `select m.gmail_message_id
     from quotes q
     join mail_messages m on m.id = q.mail_message_id
     where q.id = $1`,
    [quoteId],
  );
  return rows[0]?.gmail_message_id ?? null;
}

export async function ensureQuotePdfs(quoteId: string): Promise<QuotePdf[]> {
  const existing = await listQuotePdfsForQuote(quoteId);
  if (existing.length > 0) return existing;

  const checked = await sql<{ pdf_checked_at: string | Date | null }>(
    "select pdf_checked_at from quotes where id = $1",
    [quoteId],
  );
  if (!checked[0]) return [];
  if (checked[0].pdf_checked_at) return [];

  const connection = gmailConnection();
  if (!connection.connected) return [];

  const gmailMessageId = await quoteMailId(quoteId);
  if (!gmailMessageId) return [];

  try {
    const result = await readQuotePdfFiles(gmailMessageId);
    if (!result.found) {
      await sql("update quotes set pdf_checked_at = now() where id = $1", [quoteId]);
      return [];
    }
    await storeQuotePdfs(quoteId, result.files);
    return listQuotePdfsForQuote(quoteId);
  } catch {
    return [];
  }
}

export async function backfillMissingQuotePdfs(): Promise<void> {
  const connection = gmailConnection();
  if (!connection.connected) return;

  const rows = await sql<MissingPdfRow>(
    `select q.id, m.gmail_message_id
     from quotes q
     join mail_messages m on m.id = q.mail_message_id
     where q.pdf_checked_at is null
       and not exists (select 1 from quote_pdfs p where p.quote_id = q.id)
     order by q.id asc`,
  );

  for (const row of rows) {
    await ensureQuotePdfs(String(row.id));
  }
}

export { contentDisposition } from "./pdf-file";
