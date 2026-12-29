"use client";

import { FormEvent, useState } from "react";

export function UnlockForm() {
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function unlock(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/unlock", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ passphrase }),
      });
      if (!response.ok) {
        try {
          const body = (await response.json()) as { error?: string };
          setError(body.error || "That passphrase did not unlock the board.");
        } catch {
          setError("That passphrase did not unlock the board.");
        }
        return;
      }
      window.location.reload();
    } catch {
      setError("Could not unlock the board. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="shell unlock-shell">
      <header className="top">
        <p className="eyebrow">This week</p>
        <h1>Household board</h1>
        <p className="week-label">Enter the shared passphrase to open this week.</p>
      </header>
      <form className="setup" onSubmit={unlock}>
        <h2>Unlock</h2>
        <p>Both of you use the same passphrase on your phones. This phone will stay unlocked.</p>
        {error ? <p className="banner">{error}</p> : null}
        <label>
          Household passphrase
          <input
            type="password"
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        <div className="setup-actions">
          <button className="primary" type="submit" disabled={saving || !passphrase.trim()}>
            Unlock
          </button>
        </div>
      </form>
    </main>
  );
}
