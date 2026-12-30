"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

type Info = {
  domain: { domain: string; status: string; dnsRecords: { type: string; name: string; value: string }[] } | null;
  plan: string;
  handle: string | null;
  pageId?: string;
  graceEndsAt?: string | null;
};

export function SettingsApp() {
  const [info, setInfo] = useState<Info | null>(null);
  const [domain, setDomain] = useState("");
  const [handle, setHandle] = useState("");
  const [message, setMessage] = useState("");
  const router = useRouter();

  async function load() {
    const response = await fetch("/api/domains");
    if (response.status === 401) {
      router.push("/sign-in");
      return;
    }
    const json = (await response.json()) as Info;
    setInfo(json);
    setHandle(json.handle ?? "");
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
    // Load once when the settings page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!info) return <main className="legal">Loading settings…</main>;

  return (
    <main className="legal">
      <h1>Settings</h1>
      <p>Your page address is {info.handle ? `/${info.handle}` : "not published yet"}.</p>
      <label className="field">
        Address
        <input value={handle} onChange={(event) => setHandle(event.target.value.toLowerCase())} />
      </label>
      <button
        className="wide"
        type="button"
        onClick={async () => {
          if (!info.pageId) return;
          const res = await fetch(`/api/pages/${info.pageId}/publish`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ handle, rights: true }),
          });
          const data = (await res.json()) as { error?: string };
          setMessage(data.error ?? "Address saved.");
          await load();
        }}
      >
        Save address
      </button>
      <h2>Plan</h2>
      <p>{info.plan === "pro" ? "Pro. This page updates itself." : "Free. The published page stays as it was."}</p>
      {info.graceEndsAt && <p>Pro ends after a 7 day grace period.</p>}
      {info.plan !== "pro" ? (
        <button className="wide" type="button" onClick={async () => {
          const res = await fetch("/api/billing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ interval: "month" }) });
          const data = (await res.json()) as { url?: string; error?: string };
          if (data.url) window.location.href = data.url;
          else setMessage(data.error ?? "Could not upgrade.");
        }}>Upgrade for $12 a month</button>
      ) : null}
      {info.plan !== "pro" ? (
        <button className="wide" type="button" onClick={async () => {
          const res = await fetch("/api/billing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ interval: "year" }) });
          const data = (await res.json()) as { url?: string; error?: string };
          if (data.url) window.location.href = data.url;
          else setMessage(data.error ?? "Could not upgrade.");
        }}>Upgrade for $120 a year</button>
      ) : (
        <button className="wide" type="button" onClick={async () => {
          const res = await fetch("/api/billing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "portal" }) });
          const data = (await res.json()) as { url?: string };
          if (data.url) window.location.href = data.url;
        }}>Manage billing</button>
      )}
      <h2>Domain</h2>
      {info.plan !== "pro" ? <p>Your own domain is part of Pro.</p> : (
        <>
          <label className="field">Domain<input value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="example.com" /></label>
          <button className="wide" type="button" onClick={async () => {
            const res = await fetch("/api/domains", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "add", domain }) });
            const data = (await res.json()) as { error?: string };
            setMessage(data.error ?? "Domain added. Point DNS at the records below, then check.");
            await load();
          }}>Add domain</button>
          {info.domain && (
            <>
              <p>{info.domain.domain}: {label(info.domain.status)}</p>
              <ul>
                {info.domain.dnsRecords.map((record) => (
                  <li key={`${record.type}-${record.name}-${record.value}`}>
                    {record.type} {record.name} {record.value}{" "}
                    <button type="button" onClick={() => void navigator.clipboard.writeText(record.value)}>Copy</button>
                  </li>
                ))}
              </ul>
              <button className="wide" type="button" onClick={async () => {
                await fetch("/api/domains", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "check" }) });
                await load();
              }}>Check DNS</button>
            </>
          )}
        </>
      )}
      {message && <p>{message}</p>}
      <p><Link href="/">Back to DXICA</Link></p>
      <button className="wide" type="button" onClick={() => void authClient.signOut().then(() => router.push("/"))}>Sign out</button>
      <button className="wide" type="button" onClick={async () => {
        if (!window.confirm("Delete this account and its pages?")) return;
        await fetch("/api/account", { method: "DELETE" });
        router.push("/");
      }}>Delete account</button>
    </main>
  );
}

function label(status: string) {
  if (status === "live") return "Live";
  if (status === "verifying") return "Verifying";
  return "Waiting";
}
