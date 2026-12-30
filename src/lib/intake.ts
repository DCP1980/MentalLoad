import { sql } from "./db";
import {
  classifyMail,
  extractRelevantDate,
  gmailMessageLink,
  mailText,
  originalSender,
  proposeOwner,
  proposeTitle,
  type IncomingMail,
} from "./classify";
import { gmailConnection, readNewHouseholdMail } from "./gmail";
import { backfillMissingQuotePdfs, listQuotePdfs, storeQuotePdfs } from "./quote-pdfs";
import { buildComparisonNote, parseQuote, type ParsedQuote } from "./quotes";
import { getHousehold } from "./board";
import type {
  Household,
  IntakeProposal,
  IntakeState,
  MailCategory,
  OwnerId,
  QuoteJob,
  QuoteOption,
  QuoteRecord,
} from "./types";
import { MAIL_CATEGORIES } from "./types";
import { currentWeekStart } from "./week";

type ProposalRow = {
  id: string | number | bigint;
  title: string;
  category: MailCategory;
  relevant_date: string | Date | null;
  proposed_owner: OwnerId | null;
  status: IntakeProposal["status"];
  gmail_link: string;
  gmail_message_id: string;
  quote_job_id: string | number | bigint | null;
  comparison_note: string | null;
};

type QuoteJobRow = {
  id: string | number | bigint;
  title: string;
  comparison_note: string;
};

type QuoteRow = {
  id: string | number | bigint;
  quote_job_id: string | number | bigint;
  vendor: string;
  quote_number: string | null;
  quoted_on: string | Date | null;
  valid_until: string | Date | null;
  total_cents: number | null;
  gst_inclusive: boolean | null;
  timing: string | null;
  options_json: QuoteOption[] | string;
  gaps: string;
  gmail_link: string;
};

type SyncRow = {
  last_synced_at: string | Date | null;
  last_error: string | null;
};

function mapDate(value: string | Date | null): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value.slice(0, 10);
}

function mapTimestamp(value: string | Date | null): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  return value;
}

function parseOptions(value: QuoteOption[] | string): QuoteOption[] {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value) as QuoteOption[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function parseCategory(value: unknown): MailCategory | null {
  return typeof value === "string" && (MAIL_CATEGORIES as readonly string[]).includes(value)
    ? (value as MailCategory)
    : null;
}

export function parseProposalDate(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return undefined;
  }
  return value;
}

function mapProposal(row: ProposalRow): IntakeProposal {
  return {
    id: String(row.id),
    title: row.title,
    category: row.category,
    relevantDate: mapDate(row.relevant_date),
    proposedOwner: row.proposed_owner,
    status: row.status,
    gmailLink: row.gmail_link,
    gmailMessageId: row.gmail_message_id,
    quoteJobId: row.quote_job_id == null ? null : String(row.quote_job_id),
    quoteNote: row.comparison_note,
  };
}

async function storedMessageIds(): Promise<Set<string>> {
  const rows = await sql<{ gmail_message_id: string }>(
    "select gmail_message_id from mail_messages",
  );
  return new Set(rows.map((row) => row.gmail_message_id));
}

async function insertMail(mail: IncomingMail): Promise<string | null> {
  const rows = await sql<{ id: string | number | bigint }>(
    `insert into mail_messages (
       gmail_message_id, gmail_thread_id, received_at, subject, from_header, original_from, body_text
     ) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (gmail_message_id) do nothing
     returning id`,
    [
      mail.gmailMessageId,
      mail.gmailThreadId ?? null,
      mail.receivedAt ?? null,
      mail.subject,
      mail.from,
      originalSender(mail),
      mailText(mail),
    ],
  );
  return rows[0] ? String(rows[0].id) : null;
}

async function upsertQuoteJob(parsed: ParsedQuote): Promise<string> {
  const existing = await sql<QuoteJobRow>(
    "select id, title, comparison_note from quote_jobs where job_key = $1",
    [parsed.jobKey],
  );
  if (existing[0]) return String(existing[0].id);
  const inserted = await sql<QuoteJobRow>(
    `insert into quote_jobs (job_key, title, comparison_note)
     values ($1, $2, '')
     returning id, title, comparison_note`,
    [parsed.jobKey, parsed.jobTitle],
  );
  return String(inserted[0].id);
}

async function refreshQuoteNote(jobId: string): Promise<string> {
  const job = await sql<QuoteJobRow>(
    "select id, title, comparison_note from quote_jobs where id = $1",
    [jobId],
  );
  const quotes = await sql<QuoteRow>(
    `select q.id, q.quote_job_id, q.vendor, q.quote_number, q.quoted_on, q.valid_until,
            q.total_cents, q.gst_inclusive, q.timing, q.options_json, q.gaps, p.gmail_link
     from quotes q
     join intake_proposals p on p.mail_message_id = q.mail_message_id
     where q.quote_job_id = $1
     order by q.created_at asc, q.id asc`,
    [jobId],
  );
  // Quotes are inserted before the proposal, so join through mail_messages if needed.
  const fallback =
    quotes.length > 0
      ? quotes
      : await sql<QuoteRow>(
          `select q.id, q.quote_job_id, q.vendor, q.quote_number, q.quoted_on, q.valid_until,
                  q.total_cents, q.gst_inclusive, q.timing, q.options_json, q.gaps,
                  '' as gmail_link
           from quotes q
           where q.quote_job_id = $1
           order by q.created_at asc, q.id asc`,
          [jobId],
        );

  const parsed: Array<ParsedQuote & { gmailLink?: string }> = fallback.map((row) => ({
    vendor: row.vendor,
    jobTitle: job[0]?.title ?? "Quote",
    jobKey: "",
    quoteNumber: row.quote_number,
    quotedOn: mapDate(row.quoted_on),
    validUntil: mapDate(row.valid_until),
    totalCents: row.total_cents,
    gstInclusive: row.gst_inclusive,
    timing: row.timing,
    options: parseOptions(row.options_json),
    gaps: row.gaps ? row.gaps.split(/(?<=\.)\s+/).filter(Boolean) : [],
    gmailLink: row.gmail_link,
  }));
  const note = buildComparisonNote(job[0]?.title ?? "Quote", parsed);
  await sql(
    "update quote_jobs set comparison_note = $2, updated_at = now() where id = $1",
    [jobId, note],
  );
  return note;
}

async function pendingProposalForJob(jobId: string): Promise<string | null> {
  const rows = await sql<{ id: string | number | bigint }>(
    `select id from intake_proposals
     where quote_job_id = $1 and status = 'pending'
     order by id asc
     limit 1`,
    [jobId],
  );
  return rows[0] ? String(rows[0].id) : null;
}

export async function ingestMail(mail: IncomingMail): Promise<{ created: boolean }> {
  const mailId = await insertMail(mail);
  if (!mailId) {
    return { created: false };
  }

  const category = classifyMail(mail);
  const link = gmailMessageLink(mail.gmailMessageId);
  const owner = proposeOwner();
  let quoteJobId: string | null = null;
  let relevantDate = extractRelevantDate(mailText(mail));
  let title = proposeTitle(mail, category);
  let skipProposal = false;

  if (category === "Quotes") {
    const parsed = parseQuote(mail);
    quoteJobId = await upsertQuoteJob(parsed);
    relevantDate = parsed.validUntil ?? parsed.quotedOn ?? relevantDate;
    const insertedQuote = await sql<{ id: string | number | bigint }>(
      `insert into quotes (
         quote_job_id, mail_message_id, vendor, quote_number, quoted_on, valid_until,
         total_cents, gst_inclusive, timing, options_json, gaps
       ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
       returning id`,
      [
        quoteJobId,
        mailId,
        parsed.vendor,
        parsed.quoteNumber,
        parsed.quotedOn,
        parsed.validUntil,
        parsed.totalCents,
        parsed.gstInclusive,
        parsed.timing,
        JSON.stringify(parsed.options),
        parsed.gaps.join(" "),
      ],
    );
    if (mail.pdfFiles) {
      await storeQuotePdfs(String(insertedQuote[0].id), mail.pdfFiles);
    }
    const pendingId = await pendingProposalForJob(quoteJobId);
    if (pendingId) {
      skipProposal = true;
      await refreshQuoteNote(quoteJobId);
    } else {
      title = proposeTitle(mail, "Quotes");
    }
  }

  if (!skipProposal) {
    await sql(
      `insert into intake_proposals (
         mail_message_id, quote_job_id, title, category, relevant_date, proposed_owner, gmail_link
       ) values ($1, $2, $3, $4, $5, $6, $7)`,
      [mailId, quoteJobId, title, category, relevantDate, owner, link],
    );
  } else {
    // Keep a record of the later quote message without opening a second task.
    await sql(
      `insert into intake_proposals (
         mail_message_id, quote_job_id, title, category, relevant_date, proposed_owner, status, gmail_link
       ) values ($1, $2, $3, $4, $5, $6, 'dismissed', $7)`,
      [
        mailId,
        quoteJobId,
        `Logged extra quote for the same job`,
        "Quotes",
        relevantDate,
        null,
        link,
      ],
    );
  }

  if (quoteJobId) {
    await refreshQuoteNote(quoteJobId);
  }

  return { created: true };
}

export async function ingestMany(messages: IncomingMail[]): Promise<{ created: number; skipped: number }> {
  let created = 0;
  let skipped = 0;
  for (const message of messages) {
    const result = await ingestMail(message);
    if (result.created) created += 1;
    else skipped += 1;
  }
  return { created, skipped };
}

async function writeSyncState(error: string | null): Promise<void> {
  await sql(
    `update intake_sync
     set last_synced_at = case when $1::text is null then now() else last_synced_at end,
         last_error = $1,
         updated_at = now()
     where id = 1`,
    [error],
  );
}

export async function syncHouseholdMail(): Promise<{
  connected: boolean;
  created: number;
  skipped: number;
  error: string | null;
}> {
  const connection = gmailConnection();
  if (!connection.connected) {
    await writeSyncState(connection.reason);
    return { connected: false, created: 0, skipped: 0, error: connection.reason };
  }
  try {
    const stored = await storedMessageIds();
    const messages = await readNewHouseholdMail(stored);
    const result = await ingestMany(messages);
    await backfillMissingQuotePdfs();
    await writeSyncState(null);
    return { connected: true, created: result.created, skipped: result.skipped, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Household Gmail could not be read.";
    await writeSyncState(message);
    return { connected: true, created: 0, skipped: 0, error: message };
  }
}

export async function pendingMailCount(): Promise<number> {
  const rows = await sql<{ count: string | number }>(
    "select count(*)::int as count from intake_proposals where status = 'pending'",
  );
  return Number(rows[0]?.count ?? 0);
}

export async function getIntakeState(): Promise<IntakeState> {
  try {
    await backfillMissingQuotePdfs();
  } catch {
    // The quote log still loads if a stored PDF cannot be fetched yet.
  }
  const connection = gmailConnection();
  const household = await getHousehold();
  const sync = await sql<SyncRow>("select last_synced_at, last_error from intake_sync where id = 1");
  const proposals = await sql<ProposalRow>(
    `select p.id, p.title, p.category, p.relevant_date, p.proposed_owner, p.status, p.gmail_link,
            m.gmail_message_id, p.quote_job_id, j.comparison_note
     from intake_proposals p
     join mail_messages m on m.id = p.mail_message_id
     left join quote_jobs j on j.id = p.quote_job_id
     where p.status = 'pending'
     order by p.created_at desc, p.id desc`,
  );
  const jobs = await sql<QuoteJobRow>(
    "select id, title, comparison_note from quote_jobs order by updated_at desc, id desc",
  );
  const quotes = await sql<QuoteRow>(
    `select q.id, q.quote_job_id, q.vendor, q.quote_number, q.quoted_on, q.valid_until,
            q.total_cents, q.gst_inclusive, q.timing, q.options_json, q.gaps, p.gmail_link
     from quotes q
     join mail_messages m on m.id = q.mail_message_id
     join intake_proposals p on p.mail_message_id = m.id
     order by q.created_at asc, q.id asc`,
  );
  const pdfsByQuote = await listQuotePdfs();

  const quoteJobs: QuoteJob[] = jobs.map((job) => ({
    id: String(job.id),
    title: job.title,
    comparisonNote: job.comparison_note,
    quotes: quotes
      .filter((quote) => String(quote.quote_job_id) === String(job.id))
      .map(
        (quote): QuoteRecord => ({
          id: String(quote.id),
          vendor: quote.vendor,
          quoteNumber: quote.quote_number,
          quotedOn: mapDate(quote.quoted_on),
          validUntil: mapDate(quote.valid_until),
          totalCents: quote.total_cents,
          gstInclusive: quote.gst_inclusive,
          timing: quote.timing,
          options: parseOptions(quote.options_json),
          gaps: quote.gaps,
          gmailLink: quote.gmail_link,
          pdfs: pdfsByQuote.get(String(quote.id)) ?? [],
        }),
      ),
  }));

  return {
    connected: connection.connected,
    connectionLabel: connection.connected
      ? "Household Gmail is connected for reading only."
      : connection.reason,
    lastSyncedAt: mapTimestamp(sync[0]?.last_synced_at ?? null),
    lastError: sync[0]?.last_error ?? (connection.connected ? null : connection.reason),
    household,
    proposals: proposals.map(mapProposal),
    quoteJobs,
  };
}

export async function getProposal(id: string): Promise<IntakeProposal | null> {
  const rows = await sql<ProposalRow>(
    `select p.id, p.title, p.category, p.relevant_date, p.proposed_owner, p.status, p.gmail_link,
            m.gmail_message_id, p.quote_job_id, j.comparison_note
     from intake_proposals p
     join mail_messages m on m.id = p.mail_message_id
     left join quote_jobs j on j.id = p.quote_job_id
     where p.id = $1`,
    [id],
  );
  return rows[0] ? mapProposal(rows[0]) : null;
}

export async function updateProposal(
  id: string,
  patch: {
    title?: string;
    category?: MailCategory;
    relevantDate?: string | null;
    proposedOwner?: OwnerId | null;
  },
): Promise<IntakeProposal | null> {
  const current = await getProposal(id);
  if (!current || current.status !== "pending") return current;
  const title = patch.title ?? current.title;
  const category = patch.category ?? current.category;
  const relevantDate = patch.relevantDate === undefined ? current.relevantDate : patch.relevantDate;
  const proposedOwner =
    patch.proposedOwner === undefined ? current.proposedOwner : patch.proposedOwner;
  await sql(
    `update intake_proposals
     set title = $2, category = $3, relevant_date = $4, proposed_owner = $5, updated_at = now()
     where id = $1 and status = 'pending'`,
    [id, title, category, relevantDate, proposedOwner],
  );
  return getProposal(id);
}

export async function confirmProposal(
  id: string,
  owner: OwnerId | null,
): Promise<{ proposal: IntakeProposal; itemId: string } | null> {
  const proposal = await getProposal(id);
  if (!proposal || proposal.status !== "pending") return null;

  const weekStart = currentWeekStart();
  const items = await sql<{ id: string | number | bigint }>(
    `insert into week_items (week_start, title, owner, item_date)
     values ($1, $2, $3, $4)
     returning id`,
    [weekStart, proposal.title, owner, proposal.relevantDate],
  );
  const itemId = String(items[0].id);
  await sql(
    `update intake_proposals
     set status = 'confirmed', proposed_owner = $2, week_item_id = $3, updated_at = now()
     where id = $1`,
    [id, owner, itemId],
  );
  const updated = await getProposal(id);
  if (!updated) return null;
  return { proposal: updated, itemId };
}

export async function dismissProposal(id: string): Promise<IntakeProposal | null> {
  const proposal = await getProposal(id);
  if (!proposal || proposal.status !== "pending") return proposal;
  await sql(
    `update intake_proposals
     set status = 'dismissed', updated_at = now()
     where id = $1 and status = 'pending'`,
    [id],
  );
  return getProposal(id);
}

export type { Household };
