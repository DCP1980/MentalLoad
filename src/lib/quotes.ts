import {
  displaySenderName,
  extractRelevantDate,
  mailText,
  originalSender,
  type IncomingMail,
} from "./classify";
import type { QuoteOption } from "./types";

export type ParsedQuote = {
  vendor: string;
  jobTitle: string;
  jobKey: string;
  quoteNumber: string | null;
  quotedOn: string | null;
  validUntil: string | null;
  totalCents: number | null;
  gstInclusive: boolean | null;
  timing: string | null;
  options: QuoteOption[];
  gaps: string[];
};

function parseMoneyToCents(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "");
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100);
}

export function formatAud(cents: number | null): string {
  if (cents == null) return "price not stated";
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

function addDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function cleanJobTitle(subject: string): string {
  return subject
    .replace(/^(fwd?|fw)\s*:\s*/i, "")
    .replace(/^(quote|quotation|estimate)\s*(for|:)?\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function extractOptions(text: string): QuoteOption[] {
  const options: QuoteOption[] = [];
  const optionPattern =
    /(?:option\s*(\d+)|(?:^|\n)\s*(\d+)[.)])\s*[:.\-]?\s*([^\n$]{3,120}?)\s*(?:for\s*)?\$?\s*([0-9][0-9,]*(?:\.\d{2})?)/gi;
  let match: RegExpExecArray | null;
  while ((match = optionPattern.exec(text))) {
    const number = match[1] || match[2];
    const label = match[3].replace(/\s+/g, " ").trim();
    options.push({
      label: number ? `Option ${number}: ${label}` : label,
      amountCents: parseMoneyToCents(match[4]),
      inclusions: label,
    });
  }

  const extraPattern =
    /(?:extra|additional|optional)[^\n$]{0,80}?([^\n$]{3,80}?)\s*(?:for\s*)?\$\s*([0-9][0-9,]*(?:\.\d{2})?)/gi;
  while ((match = extraPattern.exec(text))) {
    const label = match[1].replace(/\s+/g, " ").trim();
    if (options.some((option) => option.inclusions.toLowerCase() === label.toLowerCase())) {
      continue;
    }
    options.push({
      label: `Extra: ${label}`,
      amountCents: parseMoneyToCents(match[2]),
      inclusions: label,
    });
  }
  return options;
}

function extractTiming(text: string): string | null {
  const match = text.match(
    /\b(?:timing|available|availability|can start|start date|lead time|within)\b[:\s-]*([^\n.]{3,80})/i,
  );
  if (!match) return null;
  if (/not stated|tba|to be advised/i.test(match[1])) return null;
  return match[1].trim();
}

export function parseQuote(mail: IncomingMail): ParsedQuote {
  const text = mailText(mail);
  const vendor = displaySenderName(originalSender(mail));
  const jobTitle = cleanJobTitle(mail.subject) || `${vendor} quote`;
  const quoteNumber =
    text.match(/\bquote\s*#\s*([A-Z0-9-]+)/i)?.[1] ??
    text.match(/\b(?:quote|quotation)\s*(?:number|no\.?)\s*[:#]?\s*([A-Z0-9-]+)/i)?.[1] ??
    null;
  const quotedOn = extractRelevantDate(text);
  const validDays = text.match(/\bvalid(?:\s+for)?\s+(\d+)\s+days\b/i);
  const validUntil =
    quotedOn && validDays ? addDays(quotedOn, Number(validDays[1])) : extractRelevantDate(
      text.match(/\bvalid(?:\s+until|\s+to)\s+([^\n.]{6,40})/i)?.[1] ?? "",
    );
  const totalMatch =
    text.match(/\btotal(?:\s+cost)?\s*:\s*\$?\s*([0-9][0-9,]*(?:\.\d{2})?)/i) ??
    text.match(/\$\s*([0-9][0-9,]*(?:\.\d{2})?)\s*(?:gst inclusive|inc(?:luding)? gst)/i);
  const totalCents = totalMatch ? parseMoneyToCents(totalMatch[1]) : null;
  const gstInclusive = /gst inclusive|inc(?:luding)? gst/i.test(text)
    ? true
    : /plus gst|ex(?:cluding)? gst/i.test(text)
      ? false
      : null;
  const options = extractOptions(text);
  const timing = extractTiming(text);
  const gaps: string[] = [];
  if (!timing) gaps.push("Timing is not stated.");
  if (options.length === 0 && totalCents == null) gaps.push("No price was found.");
  if (options.length === 0 && totalCents != null) {
    gaps.push("No separate options were listed.");
  }
  if (gstInclusive == null) gaps.push("GST treatment is not stated.");

  return {
    vendor,
    jobTitle,
    jobKey: slug(jobTitle) || slug(vendor) || mail.gmailMessageId,
    quoteNumber,
    quotedOn,
    validUntil,
    totalCents,
    gstInclusive,
    timing,
    options,
    gaps,
  };
}

export function buildComparisonNote(
  jobTitle: string,
  quotes: Array<ParsedQuote & { gmailLink?: string }>,
): string {
  const lines = [
    `Quote log for ${jobTitle}. Manual action only. Do not accept a quote or contact the vendor from this board.`,
    "",
  ];

  for (const quote of quotes) {
    const bits = [
      quote.vendor,
      quote.quoteNumber ? `#${quote.quoteNumber}` : null,
      quote.quotedOn ? `dated ${quote.quotedOn}` : null,
      quote.validUntil ? `valid until ${quote.validUntil}` : null,
      quote.totalCents != null
        ? `total ${formatAud(quote.totalCents)}${quote.gstInclusive ? " GST inclusive" : ""}`
        : "total not stated",
    ].filter(Boolean);
    lines.push(`- ${bits.join(", ")}`);
    if (quote.options.length > 0) {
      for (const option of quote.options) {
        lines.push(`  - ${option.label}: ${formatAud(option.amountCents)}`);
      }
    }
    lines.push(`  - Timing: ${quote.timing ?? "not stated"}`);
    if (quote.gaps.length > 0) {
      lines.push(`  - Gaps: ${quote.gaps.join(" ")}`);
    }
  }

  if (quotes.length > 1) {
    lines.push("");
    lines.push("Comparison:");
    const priced = quotes
      .filter((quote) => quote.totalCents != null)
      .sort((a, b) => (a.totalCents ?? 0) - (b.totalCents ?? 0));
    if (priced.length > 0) {
      lines.push(
        `- Lowest stated total: ${priced[0].vendor} at ${formatAud(priced[0].totalCents)}.`,
      );
    }
    const missingTiming = quotes.filter((quote) => !quote.timing).map((quote) => quote.vendor);
    if (missingTiming.length > 0) {
      lines.push(`- Timing missing from: ${missingTiming.join(", ")}.`);
    }
    const optionCounts = quotes.map((quote) => `${quote.vendor} lists ${quote.options.length} option(s)`);
    lines.push(`- Inclusions: ${optionCounts.join("; ")}.`);
  }

  return lines.join("\n");
}
