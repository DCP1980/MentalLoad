import { afterEach, describe, expect, it, vi } from "vitest";
import { gmailConnection, gmailReadonlyScope, readNewHouseholdMail } from "./gmail";

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
  vi.unstubAllGlobals();
});

describe("gmailConnection", () => {
  it("fails closed when credentials are missing", () => {
    delete process.env.GMAIL_CLIENT_ID;
    delete process.env.GMAIL_CLIENT_SECRET;
    delete process.env.GMAIL_REFRESH_TOKEN;
    expect(gmailConnection()).toEqual({
      connected: false,
      reason: expect.stringContaining("not connected"),
    });
  });

  it("uses the read-only Gmail scope", () => {
    expect(gmailReadonlyScope()).toBe("https://www.googleapis.com/auth/gmail.readonly");
  });

  it("reads mail with GET only and never calls send or modify", async () => {
    process.env.GMAIL_CLIENT_ID = "client";
    process.env.GMAIL_CLIENT_SECRET = "secret";
    process.env.GMAIL_REFRESH_TOKEN = "refresh";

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
      if (url.includes("/messages?")) {
        return new Response(JSON.stringify({ messages: [{ id: "abc", threadId: "t1" }] }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({
          id: "abc",
          threadId: "t1",
          internalDate: "1767052800000",
          payload: {
            mimeType: "text/plain",
            headers: [
              { name: "Subject", value: "Hello" },
              { name: "From", value: "Sam <sam@example.test>" },
            ],
            body: { data: Buffer.from("Need a hand this week.").toString("base64url") },
          },
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const mail = await readNewHouseholdMail(new Set());
    expect(mail).toHaveLength(1);
    expect(mail[0].gmailMessageId).toBe("abc");
    expect(mail[0].bodyText).toMatch(/Need a hand/);
  });

  it("keeps PDF bytes from a quote attachment and still uses GET only", async () => {
    process.env.GMAIL_CLIENT_ID = "client";
    process.env.GMAIL_CLIENT_SECRET = "secret";
    process.env.GMAIL_REFRESH_TOKEN = "refresh";
    const pdfBytes = new TextEncoder().encode("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");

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
      if (url.includes("/messages?")) {
        return new Response(JSON.stringify({ messages: [{ id: "quote-1", threadId: "t1" }] }), {
          status: 200,
        });
      }
      if (url.includes("/attachments/")) {
        return new Response(
          JSON.stringify({ data: Buffer.from(pdfBytes).toString("base64url"), size: pdfBytes.byteLength }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          id: "quote-1",
          threadId: "t1",
          internalDate: "1767052800000",
          payload: {
            mimeType: "multipart/mixed",
            headers: [
              { name: "Subject", value: "Quote for backyard trees" },
              { name: "From", value: "North Trees <quotes@north-trees.test>" },
            ],
            parts: [
              {
                mimeType: "text/plain",
                body: { data: Buffer.from("Please find the quote attached.").toString("base64url") },
              },
              {
                mimeType: "application/pdf",
                filename: "north-trees-quote.pdf",
                body: { attachmentId: "att-1", size: pdfBytes.byteLength },
              },
            ],
          },
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const mail = await readNewHouseholdMail(new Set());
    expect(mail).toHaveLength(1);
    expect(mail[0].pdfFiles).toHaveLength(1);
    expect(mail[0].pdfFiles?.[0].filename).toBe("north-trees-quote.pdf");
    expect(new TextDecoder().decode(mail[0].pdfFiles?.[0].bytes.subarray(0, 5))).toBe("%PDF-");
  });
});
