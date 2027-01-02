"use client";

import { useState } from "react";
import { MAIN_PLATFORMS, PLATFORMS, accountLabel, readAccount, type Account } from "@/config/accounts";
import { Favicon } from "./Favicon";

export type PageAccountRow = { platform: string; handle: string; error?: string };

/** One field per network. Names are checked here first, so a typo is caught before anything is looked up. */
export function Accounts({ accounts, onHome, busy, error, updating, onSave, onAddPost }: { accounts: PageAccountRow[]; onHome: boolean; busy: boolean; error: string; /** The page updates itself. */ updating: boolean; onSave: (accounts: Account[]) => void; onAddPost: () => void }) {
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries(accounts.map((row) => [row.platform, row.platform === "site" ? row.handle : `@${row.handle}`])));
  const [wrong, setWrong] = useState<Record<string, string>>({});
  const [all, setAll] = useState(() => accounts.some((row) => PLATFORMS.findIndex((item) => item.id === row.platform) >= MAIN_PLATFORMS));
  const check = (id: string) => setWrong((prev) => ({ ...prev, [id]: readAccount(id, names[id] ?? "").error ?? "" }));
  const filled = Object.values(names).some((name) => name.trim());

  return (
    <form
      id="accounts"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const read = PLATFORMS.map((row) => ({ id: row.id, ...readAccount(row.id, names[row.id] ?? "") }));
        setWrong(Object.fromEntries(read.map((row) => [row.id, row.error ?? ""])));
        const bad = read.find((row) => row.error);
        if (bad) document.getElementById(`account-${bad.id}`)?.focus();
        else onSave(read.flatMap((row) => row.account ?? []));
      }}
    >
      <h2>{onHome ? "Start with your accounts" : "Your accounts"}</h2>
      <p>Your YouTube videos, Bluesky, Mastodon and blog posts become cards. Other networks get a card that links to your profile. No passwords needed.</p>
      <div className="nets">
        {PLATFORMS.slice(0, all ? undefined : MAIN_PLATFORMS).map((row) => {
          const saved = accounts.find((account) => account.platform === row.id);
          const same = saved && readAccount(row.id, names[row.id] ?? "").account?.handle === saved.handle;
          const problem = wrong[row.id] || (same && saved.error) || "";
          return (
            <div key={row.id} className="net">
              <Favicon host={row.host || (saved ? accountLabel(saved).split("/")[0]! : "")} className="look-fav" />
              <label htmlFor={`account-${row.id}`}>{row.label}</label>
              <input
                id={`account-${row.id}`}
                value={names[row.id] ?? ""}
                placeholder={row.hint}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                inputMode={row.id === "site" ? "url" : undefined}
                aria-invalid={Boolean(problem)}
                aria-describedby={problem ? `account-${row.id}-note` : undefined}
                onChange={(event) => {
                  setNames((prev) => ({ ...prev, [row.id]: event.target.value }));
                  setWrong((prev) => ({ ...prev, [row.id]: "" }));
                }}
                onBlur={() => check(row.id)}
              />
              {problem ? <small id={`account-${row.id}-note`}>{problem}</small> : !row.posts && names[row.id]?.trim() ? <small className="hint">Links to your profile. Single posts can be added later.</small> : null}
            </div>
          );
        })}
      </div>
      {!all && <button className="wide" type="button" onClick={() => setAll(true)}>More networks</button>}
      {!onHome && <button className="wide" type="button" onClick={onAddPost}>Add one post by its link</button>}
      {error && <p className="err" role="alert">{error}</p>}
      <button className="cta" type="submit" disabled={busy || (onHome && !filled)}>{busy ? "Looking" : onHome ? "Make my page" : "Save"}</button>
      {!onHome && <p className="after">{updating ? "New posts are added with each update." : "Turn on self-updating to have new posts added for you."}</p>}
    </form>
  );
}
