"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import type { IntakeProposal, IntakeState, MailCategory, OwnerId, QuoteJob } from "@/lib/types";
import { MAIL_CATEGORIES } from "@/lib/types";
import { formatItemDate } from "@/lib/week";

type LoadState = "loading" | "ready" | "error";

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error || "Something went wrong. Try again.";
  } catch {
    return "Something went wrong. Try again.";
  }
}

export function IntakeScreen() {
  const [state, setState] = useState<LoadState>("loading");
  const [intake, setIntake] = useState<IntakeState | null>(null);
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  async function loadIntake() {
    const response = await fetch("/api/intake", { cache: "no-store" });
    if (response.status === 401 || response.status === 503) {
      window.location.reload();
      return;
    }
    if (!response.ok) throw new Error(await readError(response));
    setIntake((await response.json()) as IntakeState);
    setState("ready");
  }

  useEffect(() => {
    loadIntake().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Could not load household mail.");
      setState("error");
    });
  }, []);

  async function checkMail() {
    setSyncing(true);
    setError("");
    try {
      const response = await fetch("/api/intake/sync", { method: "POST" });
      const body = (await response.json()) as IntakeState & { error?: string | null };
      if (response.status === 401) {
        window.location.reload();
        return;
      }
      setIntake(body);
      setState("ready");
      if (!response.ok) {
        setError(body.error || body.connectionLabel || "Household Gmail could not be read.");
      }
    } catch {
      setError("Household Gmail could not be read.");
    } finally {
      setSyncing(false);
    }
  }

  async function patchProposal(id: string, patch: Record<string, unknown>) {
    setError("");
    const response = await fetch(`/api/intake/proposals/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!response.ok) {
      setError(await readError(response));
      return false;
    }
    await loadIntake();
    return true;
  }

  async function act(id: string, action: "confirm" | "dismiss", owner?: OwnerId | null) {
    setError("");
    const response = await fetch(`/api/intake/proposals/${id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, owner: owner ?? null }),
    });
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    setEditingId(null);
    await loadIntake();
  }

  if (state === "loading") {
    return (
      <main className="shell intake-shell">
        <p className="status">Loading household mail…</p>
      </main>
    );
  }

  if (state === "error" || !intake) {
    return (
      <main className="shell intake-shell">
        <p className="status">{error || "Could not load household mail."}</p>
        <button className="text-button" type="button" onClick={() => window.location.reload()}>
          Try again
        </button>
      </main>
    );
  }

  return (
    <main className="shell intake-shell">
      <header className="top">
        <p className="eyebrow">Household mail</p>
        <h1>What needs a decision?</h1>
        <p className="week-label">
          Mail is read into proposals. Nothing becomes held work until one of you confirms it.
        </p>
        <div className="header-meta">
          <Link className="names-link" href="/">
            This week
          </Link>
          <form className="sign-out" action="/api/auth/logout" method="post">
            <button className="text-button" type="submit">
              Sign out
            </button>
          </form>
        </div>
      </header>

      {error ? <p className="banner">{error}</p> : null}

      <section className={`connection ${intake.connected ? "connected" : "disconnected"}`}>
        <p className="status-pill">{intake.connected ? "Connected" : "Not connected"}</p>
        <h2>{intake.connected ? "Gmail connected" : "Gmail not connected"}</h2>
        <p>{intake.connectionLabel}</p>
        {intake.lastSyncedAt ? (
          <p className="muted">Last checked {new Date(intake.lastSyncedAt).toLocaleString("en-AU")}</p>
        ) : null}
        <button className="primary" type="button" onClick={() => void checkMail()} disabled={syncing}>
          {syncing ? "Checking mail…" : "Check household mail"}
        </button>
      </section>

      <section className="stack">
        <h2>Waiting for one of you</h2>
        {intake.proposals.length === 0 ? (
          <p className="empty empty-panel">
            No proposals waiting. Check mail when you want the board to look.
          </p>
        ) : (
          intake.proposals.map((proposal) => (
            <ProposalCard
              key={proposal.id}
              proposal={proposal}
              household={intake.household}
              quoteJob={
                proposal.quoteJobId
                  ? intake.quoteJobs.find((job) => job.id === proposal.quoteJobId) ?? null
                  : null
              }
              editing={editingId === proposal.id}
              onEdit={() => setEditingId(proposal.id)}
              onCancel={() => setEditingId(null)}
              onSave={async (patch) => {
                const saved = await patchProposal(proposal.id, patch);
                if (saved) setEditingId(null);
              }}
              onConfirm={(owner) => act(proposal.id, "confirm", owner)}
              onDismiss={() => act(proposal.id, "dismiss")}
            />
          ))
        )}
      </section>

      <section className="stack">
        <h2>Quote log</h2>
        <p className="muted">
          Quotes stay here as notes for manual action. This board never accepts a quote or contacts a
          vendor.
        </p>
        {intake.quoteJobs.length === 0 ? (
          <p className="empty empty-panel">No quotes logged yet.</p>
        ) : (
          intake.quoteJobs.map((job) => (
            <article key={job.id} className="note-card">
              <h3>{job.title}</h3>
              <QuotePdfLinks job={job} />
              <pre>{job.comparisonNote}</pre>
            </article>
          ))
        )}
      </section>
    </main>
  );
}

function QuotePdfLinks({ job }: { job: QuoteJob }) {
  if (job.quotes.length === 0) return null;
  return (
    <ul className="quote-pdf-list">
      {job.quotes.map((quote) => (
        <li key={quote.id}>
          <span>{quote.vendor}</span>
          {quote.pdfs.length > 0 ? (
            quote.pdfs.map((pdf) => (
              <Link key={pdf.id} className="message-link" href={`/intake/pdfs/${pdf.id}`}>
                Open {pdf.filename}
              </Link>
            ))
          ) : (
            <Link className="message-link" href={`/intake/quotes/${quote.id}/pdf`}>
              Open quote PDF
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

function ProposalCard({
  proposal,
  household,
  quoteJob,
  editing,
  onEdit,
  onCancel,
  onSave,
  onConfirm,
  onDismiss,
}: {
  proposal: IntakeProposal;
  household: IntakeState["household"];
  quoteJob: QuoteJob | null;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: (patch: Record<string, unknown>) => Promise<void>;
  onConfirm: (owner: OwnerId | null) => Promise<void>;
  onDismiss: () => Promise<void>;
}) {
  const [title, setTitle] = useState(proposal.title);
  const [category, setCategory] = useState<MailCategory>(proposal.category);
  const [date, setDate] = useState(proposal.relevantDate ?? "");
  const [owner, setOwner] = useState<OwnerId | "">(proposal.proposedOwner ?? "");

  useEffect(() => {
    setTitle(proposal.title);
    setCategory(proposal.category);
    setDate(proposal.relevantDate ?? "");
    setOwner(proposal.proposedOwner ?? "");
  }, [proposal]);

  async function save(event: FormEvent) {
    event.preventDefault();
    await onSave({
      title,
      category,
      relevantDate: date || null,
      proposedOwner: owner || null,
    });
  }

  return (
    <article className="proposal-card">
      <p className="category-pill">{proposal.category}</p>
      {editing ? (
        <form className="edit-proposal" onSubmit={(event) => void save(event)}>
          <label>
            Title
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} />
          </label>
          <label>
            Category
            <select value={category} onChange={(event) => setCategory(event.target.value as MailCategory)}>
              {MAIL_CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            Relevant date
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          <label>
            Owner, if you already know
            <select value={owner} onChange={(event) => setOwner(event.target.value as OwnerId | "")}>
              <option value="">Unassigned</option>
              <option value="a">{household.personAName || "First person"}</option>
              <option value="b">{household.personBName || "Second person"}</option>
            </select>
          </label>
          <div className="item-actions">
            <button className="chip" type="submit">
              Save
            </button>
            <button className="chip quiet" type="button" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <h3>{proposal.title}</h3>
          <p className="muted">
            {proposal.proposedOwner
              ? `Proposed for ${proposal.proposedOwner === "a" ? household.personAName : household.personBName}`
              : "Unassigned until one of you takes it"}
            {proposal.relevantDate ? ` · ${formatItemDate(proposal.relevantDate)}` : ""}
          </p>
          <p>
            <a className="message-link" href={proposal.gmailLink} target="_blank" rel="noreferrer">
              Open the message
            </a>
          </p>
          {quoteJob ? <QuotePdfLinks job={quoteJob} /> : null}
          {proposal.quoteNote ? <pre className="quote-note">{proposal.quoteNote}</pre> : null}
          <div className="item-actions">
            <button className="chip" type="button" onClick={() => void onConfirm(proposal.proposedOwner)}>
              Confirm as held work
            </button>
            <button className="chip" type="button" onClick={onEdit}>
              Edit
            </button>
            <button className="chip quiet" type="button" onClick={() => void onDismiss()}>
              Dismiss
            </button>
          </div>
          <div className="owner-picks">
            <button className="pick pick-a" type="button" onClick={() => void onConfirm("a")}>
              Confirm for {household.personAName || "first person"}
            </button>
            <button className="pick pick-b" type="button" onClick={() => void onConfirm("b")}>
              Confirm for {household.personBName || "second person"}
            </button>
          </div>
        </>
      )}
    </article>
  );
}
