import { describe, expect, it } from "vitest";
import {
  classifyMail,
  originalSender,
  proposeOwner,
  proposeTitle,
  type IncomingMail,
} from "./classify";

function mail(partial: Partial<IncomingMail> & Pick<IncomingMail, "subject" | "from" | "bodyText">): IncomingMail {
  return {
    gmailMessageId: partial.gmailMessageId ?? "msg-1",
    ...partial,
  };
}

describe("classifyMail", () => {
  it("puts quote language in Quotes", () => {
    expect(
      classifyMail(
        mail({
          subject: "Garden estimate",
          from: "Alex <alex@example-tradie.test>",
          bodyText: "Please find our quotation attached.",
        }),
      ),
    ).toBe("Quotes");
  });

  it("puts known school senders in School", () => {
    expect(
      classifyMail(
        mail({
          subject: "Assembly Friday",
          from: "Office <office@west.school.example>",
          bodyText: "Please arrive by 9.",
        }),
      ),
    ).toBe("School");
  });

  it("puts party language in Parties", () => {
    expect(
      classifyMail(
        mail({
          subject: "Saturday gathering",
          from: "Sam <sam@example.test>",
          bodyText: "Please RSVP for the birthday party.",
        }),
      ),
    ).toBe("Parties");
  });

  it("puts renewal language in Renewals", () => {
    expect(
      classifyMail(
        mail({
          subject: "Cover notice",
          from: "Insurer <cover@example.test>",
          bodyText: "Your policy premium and expiry date are enclosed.",
        }),
      ),
    ).toBe("Renewals");
  });

  it("puts fare alerts in Flights", () => {
    expect(
      classifyMail(
        mail({
          subject: "Price drop",
          from: "Google Flights <noreply@google.com>",
          bodyText: "A fare you tracked has changed.",
        }),
      ),
    ).toBe("Flights");
  });

  it("leaves unmatched mail in Needs review", () => {
    expect(
      classifyMail(
        mail({
          subject: "Hello",
          from: "Neighbour <neighbour@example.test>",
          bodyText: "Are you around this afternoon?",
        }),
      ),
    ).toBe("Needs review");
  });

  it("does not treat the forwarder as the original sender or owner", () => {
    const forwarded = mail({
      subject: "Fwd: Quote for backyard trees",
      from: "Pat <pat@example.test>",
      bodyText: [
        "Begin forwarded message:",
        "From: North Trees <quotes@north-trees.test>",
        "Subject: Quote for backyard trees",
        "Total cost: $400.00 GST inclusive.",
      ].join("\n"),
    });
    expect(originalSender(forwarded)).toContain("north-trees.test");
    expect(classifyMail(forwarded)).toBe("Quotes");
    expect(proposeOwner()).toBeNull();
    expect(proposeTitle(forwarded, "Quotes")).toMatch(/North Trees/);
    expect(proposeTitle(forwarded, "Quotes")).not.toMatch(/Pat/);
  });
});
