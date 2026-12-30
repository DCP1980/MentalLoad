export type OwnerId = "a" | "b";

export type Household = {
  personAName: string;
  personBName: string;
};

export type WeekItem = {
  id: string;
  title: string;
  owner: OwnerId | null;
  done: boolean;
  date: string | null;
  carriedOver: boolean;
  overdue: boolean;
};

export type WeekBoard = {
  weekStart: string;
  weekLabel: string;
  household: Household;
  items: WeekItem[];
  pendingMailCount: number;
};

export const MAIL_CATEGORIES = [
  "School",
  "Family",
  "Parties",
  "Presents",
  "Renewals",
  "Research",
  "Quotes",
  "Flights",
  "Needs review",
] as const;

export type MailCategory = (typeof MAIL_CATEGORIES)[number];

export type ProposalStatus = "pending" | "confirmed" | "dismissed";

export type QuoteOption = {
  label: string;
  amountCents: number | null;
  inclusions: string;
};

export type IntakeProposal = {
  id: string;
  title: string;
  category: MailCategory;
  relevantDate: string | null;
  proposedOwner: OwnerId | null;
  status: ProposalStatus;
  gmailLink: string;
  gmailMessageId: string;
  quoteJobId: string | null;
  quoteNote: string | null;
};

export type QuotePdf = {
  id: string;
  filename: string;
};

export type QuoteRecord = {
  id: string;
  vendor: string;
  quoteNumber: string | null;
  quotedOn: string | null;
  validUntil: string | null;
  totalCents: number | null;
  gstInclusive: boolean | null;
  timing: string | null;
  options: QuoteOption[];
  gaps: string;
  gmailLink: string;
  pdfs: QuotePdf[];
};

export type QuoteJob = {
  id: string;
  title: string;
  comparisonNote: string;
  quotes: QuoteRecord[];
};

export type IntakeState = {
  connected: boolean;
  connectionLabel: string;
  lastSyncedAt: string | null;
  lastError: string | null;
  household: Household;
  proposals: IntakeProposal[];
  quoteJobs: QuoteJob[];
};
