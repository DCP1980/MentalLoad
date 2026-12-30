import type { MailCategory } from "./types";

export type IncomingPdfFile = {
  filename: string;
  bytes: Uint8Array;
};

export type IncomingMail = {
  gmailMessageId: string;
  gmailThreadId?: string | null;
  subject: string;
  from: string;
  receivedAt?: string | null;
  bodyText: string;
  attachmentTexts?: string[];
  // undefined means this mail was not checked for PDF files yet.
  pdfFiles?: IncomingPdfFile[];
};

const SCHOOL_HINTS = [
  "school",
  "college",
  "kindy",
  "kindergarten",
  "edu.au",
  "education",
  "p&c",
  "p and c",
  "scout",
  "guides",
  "little athletics",
  "swimming club",
  "football club",
  "netball",
  "cricket club",
];

const FARE_ALERT_HINTS = [
  "google flights",
  "google.com/travel",
  "kayak",
  "skyscanner",
  "webjet",
  "hopper",
  "expedia",
  "jetstar",
  "qantas",
  "virgin australia",
  "fare alert",
  "airfare",
];

export function mailText(mail: IncomingMail): string {
  return [mail.subject, mail.bodyText, ...(mail.attachmentTexts ?? [])]
    .filter(Boolean)
    .join("\n");
}

export function isForwarded(mail: IncomingMail): boolean {
  return (
    /^(fwd?|fw)\s*:/i.test(mail.subject.trim()) ||
    /begin forwarded message/i.test(mail.bodyText) ||
    /^-+\s*forwarded message\s*-+/im.test(mail.bodyText)
  );
}

export function originalSender(mail: IncomingMail): string {
  if (!isForwarded(mail)) return mail.from;
  const match = mail.bodyText.match(/^(?:>\s*)*From:\s*(.+)$/im);
  return match?.[1]?.trim() || mail.from;
}

export function displaySenderName(fromHeader: string): string {
  const named = fromHeader.match(/^\s*"?([^"<]+?)"?\s*</);
  if (named?.[1]) return named[1].trim();
  const email = fromHeader.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (email) return email[0];
  return fromHeader.trim() || "Unknown sender";
}

function configuredSchoolSenders(): string[] {
  return (process.env.SCHOOL_SENDERS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export function isSchoolOrClubSender(sender: string): boolean {
  const haystack = sender.toLowerCase();
  if (configuredSchoolSenders().some((entry) => haystack.includes(entry))) {
    return true;
  }
  return SCHOOL_HINTS.some((hint) => haystack.includes(hint));
}

export function isFareAlertSender(sender: string): boolean {
  const haystack = sender.toLowerCase();
  return FARE_ALERT_HINTS.some((hint) => haystack.includes(hint));
}

function hasWord(text: string, pattern: RegExp): boolean {
  return pattern.test(text);
}

export function classifyMail(mail: IncomingMail): MailCategory {
  const text = mailText(mail).toLowerCase();
  const sender = originalSender(mail);

  if (hasWord(text, /\b(quote|quotation|estimate)\b/i)) {
    return "Quotes";
  }
  if (isSchoolOrClubSender(sender) || isSchoolOrClubSender(mail.from)) {
    return "School";
  }
  if (hasWord(text, /\b(birthday|party|rsvp|invitation)\b/i)) {
    return "Parties";
  }
  if (hasWord(text, /\b(renewal|policy|premium|expiry|expires|expiration)\b/i)) {
    return "Renewals";
  }
  if (
    isFareAlertSender(sender) ||
    isFareAlertSender(mail.from) ||
    hasWord(text, /\bfare\b/i) ||
    /flight deal/i.test(text) ||
    (/\bsale\b/i.test(text) && /\b(flight|fare|airline|airfare)\b/i.test(text))
  ) {
    return "Flights";
  }
  return "Needs review";
}

export function proposeTitle(mail: IncomingMail, category: MailCategory): string {
  const subject = mail.subject.replace(/^(fwd?|fw)\s*:\s*/i, "").trim();
  if (category === "Quotes") {
    const vendor = displaySenderName(originalSender(mail));
    return `Decide whether to accept the ${vendor} quote and which option`;
  }
  if (subject) return subject.slice(0, 120);
  return "Review household mail";
}

const MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function ymd(year: number, month: number, day: number): string | null {
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return utc.toISOString().slice(0, 10);
}

export function extractRelevantDate(text: string): string | null {
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];

  const named = text.match(
    /\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+(20\d{2})\b/i,
  );
  if (named) {
    const month = MONTHS[named[2].toLowerCase()];
    if (month) return ymd(Number(named[3]), month, Number(named[1]));
  }

  const au = text.match(/\b(\d{1,2})[\/.](\d{1,2})[\/.](20\d{2})\b/);
  if (au) return ymd(Number(au[3]), Number(au[2]), Number(au[1]));

  return null;
}

export function gmailMessageLink(gmailMessageId: string): string {
  return `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(gmailMessageId)}`;
}

// Standing responsibilities are not built yet, so intake never proposes an owner.
export function proposeOwner(): null {
  return null;
}
