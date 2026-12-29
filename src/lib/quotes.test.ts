import { describe, expect, it } from "vitest";
import { buildComparisonNote, parseQuote } from "./quotes";
import type { IncomingMail } from "./classify";

const quoteMail: IncomingMail = {
  gmailMessageId: "quote-1",
  subject: "Fwd: Quote for backyard trees",
  from: "Pat <pat@example.test>",
  bodyText: [
    "Begin forwarded message:",
    "From: North Trees <quotes@north-trees.test>",
    "Thank you. This quote is valid for 60 days.",
    "Total cost: $400.00 GST inclusive.",
  ].join("\n"),
  attachmentTexts: [
    [
      "Quote #1001 dated 1 December 2026",
      "Option 1: remove a lateral limb for $400.00",
      "Option 2: remove the tree to ground level for $700.00",
      "Extra neighbouring hedge removal for $1800.00",
    ].join("\n"),
  ],
};

describe("parseQuote", () => {
  it("logs price, options, validity, and missing timing", () => {
    const parsed = parseQuote(quoteMail);
    expect(parsed.vendor).toMatch(/North Trees/);
    expect(parsed.quoteNumber).toBe("1001");
    expect(parsed.quotedOn).toBe("2026-12-01");
    expect(parsed.validUntil).toBe("2027-01-30");
    expect(parsed.totalCents).toBe(40000);
    expect(parsed.gstInclusive).toBe(true);
    expect(parsed.timing).toBeNull();
    expect(parsed.options.length).toBeGreaterThanOrEqual(2);
    expect(parsed.gaps.join(" ")).toMatch(/Timing is not stated/);
  });

  it("writes a comparison note for manual action", () => {
    const first = parseQuote(quoteMail);
    const second = parseQuote({
      ...quoteMail,
      gmailMessageId: "quote-2",
      bodyText: quoteMail.bodyText.replace("North Trees", "South Trees").replace("$400.00", "$520.00"),
      attachmentTexts: ["Quote #2002 dated 2 December 2026\nOption 1: prune for $520.00"],
      from: "Pat <pat@example.test>",
    });
    const note = buildComparisonNote(first.jobTitle, [first, second]);
    expect(note).toMatch(/Manual action only/);
    expect(note).toMatch(/Do not accept a quote or contact the vendor/);
    expect(note).toMatch(/Comparison/);
    expect(note).toMatch(/Timing missing/);
  });
});
