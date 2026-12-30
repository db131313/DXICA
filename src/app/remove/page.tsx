"use client";

import { useState } from "react";

export default function RemovePage() {
  const [pageUrl, setPageUrl] = useState("");
  const [reason, setReason] = useState("");
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  return (
    <main className="legal">
      <h1>Request removal</h1>
      <p>Ask for a page to be taken down.</p>
      {done ? (
        <p>Request received.</p>
      ) : (
        <form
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
          <label className="field">Page URL<input value={pageUrl} onChange={(event) => setPageUrl(event.target.value)} /></label>
          <label className="field">Reason<textarea value={reason} onChange={(event) => setReason(event.target.value)} /></label>
          <label className="field">Email (optional)<input value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <button className="pill dark" type="submit">Send</button>
          {error ? <p>{error}</p> : null}
        </form>
      )}
    </main>
  );
}
