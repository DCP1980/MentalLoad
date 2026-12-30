"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import type { Household, OwnerId, WeekBoard, WeekItem } from "@/lib/types";
import { addDays, formatItemDate } from "@/lib/week";

type LoadState = "loading" | "ready" | "error";

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error || "Something went wrong. Try again.";
  } catch {
    return "Something went wrong. Try again.";
  }
}

export function WeekBoardScreen() {
  const [state, setState] = useState<LoadState>("loading");
  const [board, setBoard] = useState<WeekBoard | null>(null);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingNames, setEditingNames] = useState(false);
  const [nameA, setNameA] = useState("Dave");
  const [nameB, setNameB] = useState("");
  const [date, setDate] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDate, setEditDate] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);
  const editingNamesRef = useRef(editingNames);
  const savingRef = useRef(saving);
  const titleInputRef = useRef<HTMLInputElement>(null);

  editingNamesRef.current = editingNames;
  savingRef.current = saving;

  async function loadBoard(options?: { quiet?: boolean }) {
    const response = await fetch("/api/week", { cache: "no-store" });
    if (response.status === 401 || response.status === 503) {
      window.location.reload();
      return;
    }
    if (!response.ok) {
      throw new Error(await readError(response));
    }
    const next = (await response.json()) as WeekBoard;
    setBoard(next);
    if (!editingNamesRef.current) {
      setNameA(next.household.personAName);
      setNameB(next.household.personBName);
    }
    setState("ready");
    if (!options?.quiet) {
      setError("");
    }
  }

  useEffect(() => {
    loadBoard().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Could not load this week.");
      setState("error");
    });
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function refreshBoard() {
      if (document.visibilityState !== "visible" || savingRef.current) return;
      try {
        await loadBoard({ quiet: true });
      } catch {
        if (!cancelled) {
          setError("Could not refresh this week. The board still shows the last load.");
        }
      }
    }

    function onReturn() {
      void refreshBoard();
    }

    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("pageshow", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("pageshow", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, []);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    function syncBrowserChrome() {
      const visible = window.visualViewport;
      if (!visible) return;
      const inset = Math.max(0, window.innerHeight - visible.height - visible.offsetTop);
      document.documentElement.style.setProperty("--browser-chrome-bottom", `${inset}px`);
    }

    syncBrowserChrome();
    viewport.addEventListener("resize", syncBrowserChrome);
    viewport.addEventListener("scroll", syncBrowserChrome);
    window.addEventListener("resize", syncBrowserChrome);
    return () => {
      viewport.removeEventListener("resize", syncBrowserChrome);
      viewport.removeEventListener("scroll", syncBrowserChrome);
      window.removeEventListener("resize", syncBrowserChrome);
      document.documentElement.style.removeProperty("--browser-chrome-bottom");
    };
  }, []);

  useEffect(() => {
    if (!composerOpen) return;
    titleInputRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setComposerOpen(false);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [composerOpen]);

  const namesReady = Boolean(board?.household.personBName);
  const grouped = useMemo(() => {
    const items = board?.items ?? [];
    return {
      a: items.filter((item) => item.owner === "a"),
      b: items.filter((item) => item.owner === "b"),
      unassigned: items.filter((item) => item.owner == null),
    };
  }, [board]);

  async function saveNames(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/household", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ personAName: nameA, personBName: nameB }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const body = (await response.json()) as { household: Household };
      setBoard((current) => (current ? { ...current, household: body.household } : current));
      setEditingNames(false);
    } finally {
      setSaving(false);
    }
  }

  function dateIsAllowed(value: string, existingDate?: string | null) {
    if (!value || !board) return true;
    if (existingDate) return true;
    return value >= board.weekStart && value <= addDays(board.weekStart, 6);
  }

  async function addItem(owner: OwnerId) {
    if (!title.trim() || saving) return;
    if (!dateIsAllowed(date)) {
      setError("Use a date from this week, or leave the date blank.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/items", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, owner, date: date || null }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const body = (await response.json()) as { item: WeekItem };
      setBoard((current) =>
        current ? { ...current, items: [...current.items, body.item] } : current,
      );
      setTitle("");
      setDate("");
      setComposerOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function patchItem(
    id: string,
    patch: Partial<Pick<WeekItem, "title" | "owner" | "done" | "date">>,
  ) {
    setError("");
    const response = await fetch(`/api/items/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    const body = (await response.json()) as { item: WeekItem };
    setBoard((current) => {
      if (!current) return current;
      if (body.item.carriedOver && body.item.done) {
        return { ...current, items: current.items.filter((item) => item.id !== id) };
      }
      return {
        ...current,
        items: current.items.map((item) => (item.id === id ? body.item : item)),
      };
    });
    if (editingId === id && body.item.carriedOver && body.item.done) {
      setEditingId(null);
    }
  }

  async function removeItem(id: string) {
    setError("");
    const response = await fetch(`/api/items/${id}`, { method: "DELETE" });
    if (!response.ok && response.status !== 204) {
      setError(await readError(response));
      return;
    }
    setBoard((current) =>
      current ? { ...current, items: current.items.filter((item) => item.id !== id) } : current,
    );
    if (editingId === id) setEditingId(null);
  }

  if (state === "loading") {
    return (
      <main className="shell shell-compact">
        <p className="status">Loading this week…</p>
      </main>
    );
  }

  if (state === "error" || !board) {
    return (
      <main className="shell shell-compact">
        <p className="status">{error || "Could not load this week."}</p>
        <button className="text-button" type="button" onClick={() => window.location.reload()}>
          Try again
        </button>
      </main>
    );
  }

  const showSetup = !namesReady || editingNames;

  return (
    <main
      className={
        showSetup
          ? "shell shell-compact"
          : composerOpen
            ? "shell shell-composer-open"
            : "shell"
      }
    >
      <header className="top">
        <p className="eyebrow">This week</p>
        <h1>Who is holding what?</h1>
        <p className="week-label">{board.weekLabel}</p>
        <div className="header-meta">
          {namesReady && !editingNames ? (
            <>
              <button className="names-link" type="button" onClick={() => setEditingNames(true)}>
                {board.household.personAName} and {board.household.personBName}
              </button>
              <Link
                className={board.pendingMailCount === 0 ? "mail-link quiet" : "mail-link"}
                href="/intake"
              >
                {board.pendingMailCount === 0
                  ? "Household mail"
                  : board.pendingMailCount === 1
                    ? "1 mail proposal waiting"
                    : `${board.pendingMailCount} mail proposals waiting`}
              </Link>
            </>
          ) : null}
          <form className="sign-out" action="/api/auth/logout" method="post">
            <button className="text-button" type="submit">
              Sign out
            </button>
          </form>
        </div>
      </header>

      {error ? <p className="banner">{error}</p> : null}

      {showSetup ? (
        <form className="setup" onSubmit={saveNames}>
          <h2>{namesReady ? "Names" : "Who shares this week?"}</h2>
          <p>
            Each item needs one named owner. Put the two of you here so the week stays clear on a
            phone.
          </p>
          <label>
            First person
            <input
              value={nameA}
              onChange={(event) => setNameA(event.target.value)}
              autoComplete="given-name"
              maxLength={40}
              required
            />
          </label>
          <label>
            Second person
            <input
              value={nameB}
              onChange={(event) => setNameB(event.target.value)}
              autoComplete="given-name"
              maxLength={40}
              required
              placeholder="Their name"
            />
          </label>
          <div className="setup-actions">
            <button className="primary" type="submit" disabled={saving}>
              Save names
            </button>
            {namesReady ? (
              <button className="text-button" type="button" onClick={() => setEditingNames(false)}>
                Cancel
              </button>
            ) : null}
          </div>
        </form>
      ) : (
        <>
          <section className="columns">
            {grouped.unassigned.length > 0 ? (
              <OwnerColumn
                owner={null}
                name="Unassigned"
                items={grouped.unassigned}
                otherName={board.household.personAName}
                secondName={board.household.personBName}
                editingId={editingId}
                editTitle={editTitle}
                onEditTitle={setEditTitle}
                weekStart={board.weekStart}
                editDate={editDate}
                onEditDate={setEditDate}
                onStartEdit={(item) => {
                  setEditingId(item.id);
                  setEditTitle(item.title);
                  setEditDate(item.date ?? "");
                }}
                onCancelEdit={() => setEditingId(null)}
                onSaveTitle={async (item) => {
                  await patchItem(item.id, { title: editTitle, date: editDate || null });
                  setEditingId(null);
                }}
                onToggle={(item) => patchItem(item.id, { done: !item.done })}
                onReassign={(item) => patchItem(item.id, { owner: "a" })}
                onAssignSecond={(item) => patchItem(item.id, { owner: "b" })}
                onDelete={(item) => removeItem(item.id)}
              />
            ) : null}
            <OwnerColumn
              owner="a"
              name={board.household.personAName}
              items={grouped.a}
              otherName={board.household.personBName}
              secondName={null}
              editingId={editingId}
              editTitle={editTitle}
              onEditTitle={setEditTitle}
              weekStart={board.weekStart}
              editDate={editDate}
              onEditDate={setEditDate}
              onStartEdit={(item) => {
                setEditingId(item.id);
                setEditTitle(item.title);
                setEditDate(item.date ?? "");
              }}
              onCancelEdit={() => setEditingId(null)}
              onSaveTitle={async (item) => {
                if (!dateIsAllowed(editDate, item.date)) {
                  setError("Use a date from this week, or leave the date blank.");
                  return;
                }
                await patchItem(item.id, { title: editTitle, date: editDate || null });
                setEditingId(null);
              }}
              onToggle={(item) => patchItem(item.id, { done: !item.done })}
              onReassign={(item) => patchItem(item.id, { owner: item.owner === "a" ? "b" : "a" })}
              onDelete={(item) => removeItem(item.id)}
            />
            <OwnerColumn
              owner="b"
              name={board.household.personBName}
              items={grouped.b}
              otherName={board.household.personAName}
              secondName={null}
              editingId={editingId}
              editTitle={editTitle}
              onEditTitle={setEditTitle}
              weekStart={board.weekStart}
              editDate={editDate}
              onEditDate={setEditDate}
              onStartEdit={(item) => {
                setEditingId(item.id);
                setEditTitle(item.title);
                setEditDate(item.date ?? "");
              }}
              onCancelEdit={() => setEditingId(null)}
              onSaveTitle={async (item) => {
                if (!dateIsAllowed(editDate, item.date)) {
                  setError("Use a date from this week, or leave the date blank.");
                  return;
                }
                await patchItem(item.id, { title: editTitle, date: editDate || null });
                setEditingId(null);
              }}
              onToggle={(item) => patchItem(item.id, { done: !item.done })}
              onReassign={(item) => patchItem(item.id, { owner: item.owner === "a" ? "b" : "a" })}
              onDelete={(item) => removeItem(item.id)}
            />
          </section>

          {board.items.length === 0 ? (
            <p className="empty empty-panel">
              Nothing on this week yet. Add the first thing one of you is holding.
            </p>
          ) : null}

          <div className={composerOpen ? "add-bar add-bar-hidden" : "add-bar"}>
            <button
              className="primary add-toggle"
              type="button"
              aria-expanded={composerOpen}
              aria-controls="week-composer"
              onClick={() => setComposerOpen(true)}
            >
              Add something
            </button>
          </div>

          {composerOpen ? (
            <button
              className="composer-backdrop"
              type="button"
              aria-label="Close add form"
              onClick={() => setComposerOpen(false)}
            />
          ) : null}

          <form
            id="week-composer"
            className={composerOpen ? "composer composer-open" : "composer"}
            onSubmit={(event) => {
              event.preventDefault();
            }}
          >
            <div className="composer-toolbar">
              <p className="composer-title">Add to this week</p>
              <button
                className="text-button composer-cancel"
                type="button"
                onClick={() => setComposerOpen(false)}
              >
                Cancel
              </button>
            </div>
            <label className="sr-only" htmlFor="new-item">
              What is on this week
            </label>
            <input
              ref={titleInputRef}
              id="new-item"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="What is on this week?"
              maxLength={120}
              autoComplete="off"
            />
            <div className="date-row">
              <label className="date-field" htmlFor="new-item-date">
                Date (optional)
                <input
                  id="new-item-date"
                  type="date"
                  value={date}
                  min={board.weekStart}
                  max={addDays(board.weekStart, 6)}
                  onChange={(event) => setDate(event.target.value)}
                />
              </label>
              {date ? (
                <button className="chip quiet" type="button" onClick={() => setDate("")}>
                  Clear date
                </button>
              ) : null}
            </div>
            <p className="composer-hint">Who is holding this?</p>
            <div className="owner-picks">
              <button
                className="pick pick-a"
                type="button"
                disabled={saving || !title.trim()}
                onClick={() => addItem("a")}
              >
                {board.household.personAName}
              </button>
              <button
                className="pick pick-b"
                type="button"
                disabled={saving || !title.trim()}
                onClick={() => addItem("b")}
              >
                {board.household.personBName}
              </button>
            </div>
          </form>
        </>
      )}
    </main>
  );
}

function OwnerColumn({
  owner,
  name,
  items,
  otherName,
  secondName,
  editingId,
  editTitle,
  weekStart,
  editDate,
  onEditTitle,
  onEditDate,
  onStartEdit,
  onCancelEdit,
  onSaveTitle,
  onToggle,
  onReassign,
  onAssignSecond,
  onDelete,
}: {
  owner: OwnerId | null;
  name: string;
  items: WeekItem[];
  otherName: string;
  secondName: string | null;
  editingId: string | null;
  editTitle: string;
  weekStart: string;
  editDate: string;
  onEditTitle: (value: string) => void;
  onEditDate: (value: string) => void;
  onStartEdit: (item: WeekItem) => void;
  onCancelEdit: () => void;
  onSaveTitle: (item: WeekItem) => Promise<void>;
  onToggle: (item: WeekItem) => void;
  onReassign: (item: WeekItem) => void;
  onAssignSecond?: (item: WeekItem) => void;
  onDelete: (item: WeekItem) => void;
}) {
  const openCount = items.filter((item) => !item.done).length;
  const weekEnd = addDays(weekStart, 6);
  return (
    <section className={`column column-${owner ?? "none"}`}>
      <header>
        <h2>{name}</h2>
        <p className="count-badge">{openCount === 1 ? "1 open" : `${openCount} open`}</p>
      </header>
      {items.length === 0 ? <p className="column-empty empty-panel">Nothing held right now</p> : null}
      <ul>
        {items.map((item) => {
          const dateMin = item.date && item.date < weekStart ? item.date : weekStart;
          const dateMax = item.date && item.date > weekEnd ? item.date : weekEnd;
          return (
            <li key={item.id} className={item.done ? "done" : undefined}>
              <button
                className="check"
                type="button"
                aria-pressed={item.done}
                aria-label={item.done ? `Mark ${item.title} not done` : `Mark ${item.title} done`}
                onClick={() => onToggle(item)}
              >
                {item.done ? "✓" : ""}
              </button>
              {editingId === item.id ? (
                <form
                  className="edit-title"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void onSaveTitle(item);
                  }}
                >
                  <input
                    value={editTitle}
                    onChange={(event) => onEditTitle(event.target.value)}
                    maxLength={120}
                    autoFocus
                  />
                  <div className="date-row">
                    <label className="date-field">
                      Date (optional)
                      <input
                        type="date"
                        value={editDate}
                        min={dateMin}
                        max={dateMax}
                        onChange={(event) => onEditDate(event.target.value)}
                      />
                    </label>
                    {editDate ? (
                      <button className="chip quiet" type="button" onClick={() => onEditDate("")}>
                        Clear date
                      </button>
                    ) : null}
                  </div>
                  <button type="submit">Save</button>
                  <button type="button" onClick={onCancelEdit}>
                    Cancel
                  </button>
                </form>
              ) : (
                <button className="item-title" type="button" onClick={() => onStartEdit(item)}>
                  <span>{item.title}</span>
                  {item.carriedOver || item.date ? (
                    <span className="item-meta">
                      {item.carriedOver ? <span className="item-flag">Carried over</span> : null}
                      {item.date ? (
                        <span className={item.overdue ? "item-date overdue" : "item-date"}>
                          {item.overdue ? `Overdue · ${formatItemDate(item.date)}` : formatItemDate(item.date)}
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                </button>
              )}
              <div className="item-actions">
                <button className="chip" type="button" onClick={() => onReassign(item)}>
                  {owner ? `Pass to ${otherName}` : `Give to ${otherName}`}
                </button>
                {secondName && onAssignSecond ? (
                  <button className="chip" type="button" onClick={() => onAssignSecond(item)}>
                    Give to {secondName}
                  </button>
                ) : null}
                <button className="chip quiet" type="button" onClick={() => onDelete(item)}>
                  Remove
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
