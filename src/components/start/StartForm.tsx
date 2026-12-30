"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function StartForm() {
  const router = useRouter();
  const [keywords, setKeywords] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function generate() {
    const value = keywords.trim();
    if (!value) {
      setError("Type a name, brand or anything.");
      return;
    }
    setBusy(true);
    setError("");
    const response = await fetch("/api/pages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keywords: value }),
    });
    const json = (await response.json()) as { pageId?: string; error?: string };
    setBusy(false);
    if (!response.ok || !json.pageId) {
      setError(json.error ?? "Search failed. Try again.");
      return;
    }
    router.push(`/p/${json.pageId}`);
  }

  return (
    <form
      className="w-full max-w-xl"
      onSubmit={(event) => {
        event.preventDefault();
        void generate();
      }}
    >
      <label className="sr-only" htmlFor="keywords">
        Keywords
      </label>
      <input
        id="keywords"
        value={keywords}
        onChange={(event) => setKeywords(event.target.value)}
        placeholder="Your name, brand or anything"
        className="w-full border-0 border-b border-[var(--line)] bg-transparent px-1 py-4 text-[22px] outline-none sm:text-4xl"
        autoFocus
        suppressHydrationWarning
      />
      <div className="mt-6 flex justify-center">
        <button
          type="submit"
          disabled={busy}
          className="btn-primary rounded-[var(--radius)] px-6 py-2.5 text-sm font-medium"
        >
          Generate
        </button>
      </div>
      {error ? <p className="mt-4 text-center text-sm">{error}</p> : null}
    </form>
  );
}
