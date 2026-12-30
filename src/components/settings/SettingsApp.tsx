"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

export function SettingsApp() {
  const [info, setInfo] = useState<{
    domain: { domain: string; status: string; dnsRecords: { type: string; name: string; value: string }[] } | null;
    plan: string;
    handle: string | null;
    pageId?: string;
    approveNewItems?: boolean;
    hideFromSearch?: boolean;
    hideBadge?: boolean;
    graceEndsAt?: string | null;
  } | null>(null);
  const [versions, setVersions] = useState<{ id: string; createdAt: string }[]>([]);
  const [domain, setDomain] = useState("");
  const [message, setMessage] = useState("");
  const router = useRouter();

  async function load() {
    const response = await fetch("/api/domains");
    if (response.status === 401) {
      router.push("/sign-in");
      return;
    }
    const json = await response.json();
    setInfo(json);
    if (json.pageId) {
      const listed = await fetch(`/api/pages/${json.pageId}/versions`);
      if (listed.ok) setVersions(((await listed.json()) as { versions: { id: string; createdAt: string }[] }).versions);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
    // load closes over the latest router
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!info) return <main className="p-8 text-sm">Loading</main>;

  return (
    <main className="mx-auto max-w-md px-6 py-16 text-sm">
      <h1 className="text-2xl">Settings</h1>
      <section className="mt-8">
        <h2>Address</h2>
        <p className="mt-2 text-[var(--muted)]">{info.handle ? `${info.handle}.localhost:3000` : "Publish a page to get an address."}</p>
        {info.plan === "pro" ? (
          <form
            className="mt-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const response = await fetch("/api/domains", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "add", domain }) });
              const json = await response.json();
              setMessage(json.error ?? "Waiting for DNS");
              await load();
            }}
          >
            <input className="w-full border-b border-[var(--line)] bg-transparent py-2" placeholder="yourdomain.com" value={domain} onChange={(event) => setDomain(event.target.value)} />
            <button className="mt-2" type="submit">Add domain</button>
          </form>
        ) : (
          <button
            className="mt-3 underline"
            onClick={async () => {
              const response = await fetch("/api/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "checkout" }) });
              const json = (await response.json()) as { url?: string };
              if (json.url) window.location.href = json.url;
            }}
          >
            Upgrade for a custom domain
          </button>
        )}
        {info.domain ? (
          <div className="mt-4">
            <p>Status: {info.domain.status === "pending" ? "Waiting for DNS" : info.domain.status === "verifying" ? "Verifying" : "Live"}</p>
            <ul className="mt-2 grid gap-2">
              {info.domain.dnsRecords.map((record) => (
                <li key={`${record.type}-${record.name}`} className="flex items-center justify-between gap-2 border border-[var(--line)] p-2">
                  <span>
                    {record.type} {record.name} {record.value}
                  </span>
                  <button onClick={() => void navigator.clipboard.writeText(record.value)}>Copy</button>
                </li>
              ))}
            </ul>
            <button
              className="mt-2 underline"
              onClick={async () => {
                await fetch("/api/domains", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "check" }) });
                await load();
              }}
            >
              Check DNS
            </button>
            <button
              className="mt-2 ml-3 underline"
              onClick={async () => {
                await fetch("/api/domains", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "remove" }) });
                await load();
              }}
            >
              Remove domain
            </button>
          </div>
        ) : null}
      </section>
      {info.pageId ? (
        <section className="mt-8 grid gap-2">
          <label className="flex gap-2">
            <input
              type="checkbox"
              checked={Boolean(info.approveNewItems)}
              onChange={(event) => {
                void fetch(`/api/pages/${info.pageId}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ approveNewItems: event.target.checked }),
                }).then(() => load());
              }}
            />
            Approve new items first
          </label>
          <label className="flex gap-2">
            <input
              type="checkbox"
              checked={Boolean(info.hideFromSearch)}
              onChange={(event) => {
                void fetch(`/api/pages/${info.pageId}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ hideFromSearch: event.target.checked }),
                }).then(() => load());
              }}
            />
            Hide from search engines
          </label>
          {info.plan === "pro" ? (
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={Boolean(info.hideBadge)}
                onChange={(event) => {
                  void fetch(`/api/pages/${info.pageId}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ hideBadge: event.target.checked }),
                  }).then(() => load());
                }}
              />
              Hide Made with DXICA
            </label>
          ) : null}
          {versions.length ? (
            <div>
              <p>Versions</p>
              {versions.map((version) => (
                <button
                  key={version.id}
                  className="mt-1 block underline"
                  onClick={() => {
                    void fetch(`/api/pages/${info.pageId}/versions`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ versionId: version.id }),
                    });
                  }}
                >
                  Restore {new Date(version.createdAt).toLocaleString()}
                </button>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
      <section className="mt-8">
        <h2>Plan</h2>
        <p className="mt-2">{info.plan === "pro" ? "Pro" : "Free"}</p>
        {info.graceEndsAt ? <p className="mt-2">Pro stays until {new Date(info.graceEndsAt).toLocaleDateString()}.</p> : null}
        {info.plan === "pro" && !info.graceEndsAt ? (
          <button
            className="mt-2 underline"
            onClick={async () => {
              await fetch("/api/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "downgrade" }) });
              await load();
            }}
          >
            Downgrade
          </button>
        ) : null}
      </section>
      <section className="mt-8">
        <h2>Account</h2>
        <button className="mt-2 underline" onClick={() => void authClient.signOut().then(() => router.push("/"))}>
          Sign out
        </button>
        <button
          className="mt-2 block underline"
          onClick={async () => {
            await fetch("/api/account", { method: "DELETE" });
            router.push("/");
          }}
        >
          Delete account
        </button>
      </section>
      {message ? <p className="mt-4">{message}</p> : null}
    </main>
  );
}
