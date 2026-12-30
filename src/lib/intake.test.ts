import { beforeEach, describe, expect, it } from "vitest";
import { sql } from "./db";
import { ingestMail, ingestMany, pendingMailCount, confirmProposal, getIntakeState } from "./intake";
import type { IncomingMail } from "./classify";
import { getStoredQuotePdf } from "./quote-pdfs";

const MINIMAL_QUOTE_PDF = new TextEncoder().encode(`%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
trailer
<< /Root 1 0 R >>
%%EOF
`);

const quote: IncomingMail = {
  gmailMessageId: "gmail-quote-1",
  subject: "Fwd: Quote for backyard trees",
  from: "Pat <pat@example.test>",
  receivedAt: "2026-12-20T00:00:00.000Z",
  bodyText: [
    "Begin forwarded message:",
    "From: North Trees <quotes@north-trees.test>",
    "This quote is valid for 60 days.",
    "Total cost: $400.00 GST inclusive.",
  ].join("\n"),
  attachmentTexts: [
    "Quote #1001 dated 1 December 2026\nOption 1: remove a lateral limb for $400.00\nOption 2: remove the tree for $700.00",
  ],
};

async function resetDb() {
  await sql("delete from quote_pdfs");
  await sql("delete from intake_proposals");
  await sql("delete from quotes");
  await sql("delete from quote_jobs");
  await sql("delete from mail_messages");
  await sql("delete from week_items");
  await sql("update intake_sync set last_synced_at = null, last_error = null where id = 1");
}

describe("intake", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("stores a quote as an unassigned proposal and a note", async () => {
    const result = await ingestMail(quote);
    expect(result.created).toBe(true);
    const state = await getIntakeState();
    expect(state.proposals).toHaveLength(1);
    expect(state.proposals[0].category).toBe("Quotes");
    expect(state.proposals[0].proposedOwner).toBeNull();
    expect(state.proposals[0].title).toMatch(/North Trees/);
    expect(state.quoteJobs).toHaveLength(1);
    expect(state.quoteJobs[0].comparisonNote).toMatch(/Manual action only/);
    expect(state.quoteJobs[0].comparisonNote).toMatch(/Option 1/);
    const items = await sql("select id from week_items");
    expect(items).toHaveLength(0);
  });

  it("does not create a second record for the same Gmail message id", async () => {
    await ingestMail(quote);
    const second = await ingestMail(quote);
    expect(second.created).toBe(false);
    const messages = await sql("select id from mail_messages");
    const proposals = await sql("select id from intake_proposals");
    expect(messages).toHaveLength(1);
    expect(proposals).toHaveLength(1);
  });

  it("groups a second quote for the same job as a note, not another task", async () => {
    await ingestMail(quote);
    await ingestMail({
      ...quote,
      gmailMessageId: "gmail-quote-2",
      bodyText: quote.bodyText.replace("North Trees", "South Trees"),
      attachmentTexts: ["Quote #2002 dated 2 December 2026\nOption 1: prune for $520.00"],
    });
    expect(await pendingMailCount()).toBe(1);
    const state = await getIntakeState();
    expect(state.quoteJobs[0].quotes).toHaveLength(2);
    expect(state.quoteJobs[0].comparisonNote).toMatch(/South Trees/);
  });

  it("creates held work only after a person confirms, and allows no owner", async () => {
    await ingestMail(quote);
    const state = await getIntakeState();
    const confirmed = await confirmProposal(state.proposals[0].id, null);
    expect(confirmed?.proposal.status).toBe("confirmed");
    const items = await sql<{ owner: string | null; title: string }>(
      "select owner, title from week_items",
    );
    expect(items).toHaveLength(1);
    expect(items[0].owner).toBeNull();
  });

  it("ingests a batch and skips duplicates", async () => {
    const first = await ingestMany([quote, quote]);
    expect(first.created).toBe(1);
    expect(first.skipped).toBe(1);
  });

  it("keeps a quote PDF with the logged quote", async () => {
    await ingestMail({
      ...quote,
      pdfFiles: [{ filename: "north-trees-quote.pdf", bytes: MINIMAL_QUOTE_PDF }],
    });
    const state = await getIntakeState();
    expect(state.quoteJobs[0].quotes[0].pdfs).toEqual([
      { id: expect.any(String), filename: "north-trees-quote.pdf" },
    ]);
    const stored = await getStoredQuotePdf(state.quoteJobs[0].quotes[0].pdfs[0].id);
    expect(stored?.filename).toBe("north-trees-quote.pdf");
    expect(new TextDecoder().decode(stored?.bytes.subarray(0, 5))).toBe("%PDF-");
    const json = JSON.stringify(state);
    expect(json).not.toMatch(/%PDF-/);
  });
});
