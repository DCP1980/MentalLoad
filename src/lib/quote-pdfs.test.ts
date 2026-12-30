import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IncomingMail } from "./classify";
import { sql } from "./db";
import { ingestMail, getIntakeState } from "./intake";
import {
  backfillMissingQuotePdfs,
  ensureQuotePdfs,
  getStoredQuotePdf,
} from "./quote-pdfs";

const originalEnv = { ...process.env };

const MINIMAL_QUOTE_PDF = new TextEncoder().encode(`%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
trailer
<< /Root 1 0 R >>
%%EOF
`);

const quote: IncomingMail = {
  gmailMessageId: "gmail-quote-existing",
  subject: "Fwd: Quote for backyard trees",
  from: "Pat <pat@example.test>",
  receivedAt: "2026-12-20T00:00:00.000Z",
  bodyText: [
    "Begin forwarded message:",
    "From: North Trees <quotes@north-trees.test>",
    "This quote is valid for 60 days.",
    "Total cost: $400.00 GST inclusive.",
  ].join("\n"),
  attachmentTexts: ["Quote #1001 dated 1 December 2026"],
};

async function resetDb() {
  await sql("delete from quote_pdfs");
  await sql("delete from intake_proposals");
  await sql("delete from quotes");
  await sql("delete from quote_jobs");
  await sql("delete from mail_messages");
  await sql("delete from week_items");
}

function configureGmail() {
  process.env.GMAIL_CLIENT_ID = "client";
  process.env.GMAIL_CLIENT_SECRET = "secret";
  process.env.GMAIL_REFRESH_TOKEN = "refresh";
}

afterEach(() => {
  process.env = { ...originalEnv };
  vi.unstubAllGlobals();
});

describe("quote PDF backfill", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("stores the PDF for a quote that was logged before the file was kept", async () => {
    await ingestMail(quote);
    const before = await getIntakeState();
    expect(before.quoteJobs[0].quotes[0].pdfs).toEqual([]);

    configureGmail();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.includes("oauth2.googleapis.com/token")) {
        expect(method).toBe("POST");
        return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), {
          status: 200,
        });
      }
      expect(method).toBe("GET");
      expect(url).not.toMatch(/\/send|\/modify|\/trash|\/batchModify/);
      if (url.includes("/attachments/")) {
        return new Response(
          JSON.stringify({
            data: Buffer.from(MINIMAL_QUOTE_PDF).toString("base64url"),
            size: MINIMAL_QUOTE_PDF.byteLength,
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          id: "gmail-quote-existing",
          threadId: "t1",
          payload: {
            mimeType: "multipart/mixed",
            parts: [
              {
                mimeType: "application/pdf",
                filename: "north-trees-quote.pdf",
                body: { attachmentId: "att-1", size: MINIMAL_QUOTE_PDF.byteLength },
              },
            ],
          },
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    await backfillMissingQuotePdfs();
    const after = await getIntakeState();
    expect(after.quoteJobs[0].quotes[0].pdfs[0]?.filename).toBe("north-trees-quote.pdf");
    const stored = await getStoredQuotePdf(after.quoteJobs[0].quotes[0].pdfs[0].id);
    expect(new TextDecoder().decode(stored?.bytes.subarray(0, 5))).toBe("%PDF-");
  });

  it("leaves a quote without a PDF when the original mail can no longer be read", async () => {
    await ingestMail(quote);
    configureGmail();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("oauth2.googleapis.com/token")) {
          return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }), {
            status: 200,
          });
        }
        return new Response("missing", { status: 404 });
      }),
    );

    const quoteId = (await getIntakeState()).quoteJobs[0].quotes[0].id;
    expect(await ensureQuotePdfs(quoteId)).toEqual([]);
    const checked = await sql<{ pdf_checked_at: string | Date | null }>(
      "select pdf_checked_at from quotes where id = $1",
      [quoteId],
    );
    expect(checked[0].pdf_checked_at).not.toBeNull();
  });
});
