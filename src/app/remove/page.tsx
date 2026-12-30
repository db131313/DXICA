"use client";

import { useState } from "react";

export default function RemovePage() {
  const [pageUrl, setPageUrl] = useState("");
  const [reason, setReason] = useState("");
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  return (
    <main className="mx-auto max-w-md px-6 py-16 text-sm">
      <h1 className="text-2xl">Request removal</h1>
      <p className="mt-3 text-[var(--muted)]">Anyone can ask for a page or item to be reviewed.</p>
      {done ? (
        <p className="mt-6">Request received.</p>
      ) : (
        <form
          className="mt-6 grid gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const response = await fetch("/api/reports", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ pageUrl, reason, email: email || undefined }),
            });
            const json = (await response.json()) as { error?: string };
            if (!response.ok) setError(json.error ?? "Could not send.");
            else setDone(true);
          }}
        >
          <input className="border-b border-[var(--line)] bg-transparent py-2" placeholder="Page URL" value={pageUrl} onChange={(event) => setPageUrl(event.target.value)} />
          <textarea className="border border-[var(--line)] bg-transparent p-2" placeholder="Reason" value={reason} onChange={(event) => setReason(event.target.value)} />
          <input className="border-b border-[var(--line)] bg-transparent py-2" placeholder="Email (optional)" value={email} onChange={(event) => setEmail(event.target.value)} />
          <button type="submit">Send</button>
          {error ? <p>{error}</p> : null}
        </form>
      )}
    </main>
  );
}
