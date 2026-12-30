"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PageRenderer } from "@/components/page/PageRenderer";
import { useEditorStore } from "@/editor/store";
import { designOf, visibleItems, type ItemRow } from "@/lib/page-view";
import { GOOGLE_FONTS } from "@/styles/fonts";
import { allSelectableSlots } from "@/styles/registry";
import { contrastRatio } from "@/styles/css";
import { LAYOUTS } from "@/styles/types";
import { shuffleTheme, THEMES, themeById } from "@/styles/themes";
import type { DesignDoc, SlotStyles } from "@/styles/types";

type Bundle = {
  page: {
    id: string;
    keywords: string;
    whatYouDo: string;
    kind: string;
    plan: string;
    status: string;
    handle: string | null;
    searchStatus: string;
    searchMessage: string;
    design: unknown;
    themeId: string;
    layout: string;
    profile: { name?: string; bio?: string; avatarUrl?: string };
    customCss: string;
    hideBadge: boolean;
    approveNewItems: boolean;
  };
  items: ItemRow[];
  blocks: { id: string; type: string; content: unknown }[];
  sources: { id: string; sourceType: string; input: string; paused: boolean; lastError: string | null; sampleData: boolean; pendingSignup: boolean }[];
};

export function EditorApp({ pageId }: { pageId: string }) {
  const { design, setDesign, undo } = useEditorStore();
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<"add" | "style" | "sources" | null>(null);
  const [preview, setPreview] = useState<"desktop" | "mobile">("desktop");
  const [selected, setSelected] = useState<{ owner: string; slot: string; blockId?: string } | null>(null);
  const [scope, setScope] = useState<"one" | "type" | "page">("type");
  const [more, setMore] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [proOpen, setProOpen] = useState(false);
  const [hint, setHint] = useState(true);
  const [copied, setCopied] = useState<SlotStyles | null>(null);

  const load = useCallback(async () => {
    const response = await fetch(`/api/pages/${pageId}`);
    if (!response.ok) {
      setError(response.status === 404 ? "This draft is not yours." : "Could not load the page.");
      return;
    }
    const json = (await response.json()) as Bundle;
    setBundle(json);
    setDesign(designOf(json.page), false);
  }, [pageId, setDesign]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!bundle || bundle.page.searchStatus === "done") return;
    const timer = setInterval(() => void load(), 700);
    return () => clearInterval(timer);
  }, [bundle, load]);

  useEffect(() => {
    if (!bundle) return;
    const timer = setTimeout(() => {
      void fetch(`/api/pages/${pageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ design, layout: design.layout, themeId: design.themeId }),
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [bundle, design, pageId]);

  const items = useMemo(() => (bundle ? visibleItems(bundle.items, false) : []), [bundle]);
  const review = bundle?.items.filter((item) => item.placement === "review") ?? [];

  function patchSlot(partial: Record<string, string | number>) {
    if (!selected) return;
    const next: DesignDoc = structuredClone(design);
    const apply = (target: Record<string, SlotStyles>, slot: string) => {
      target[slot] = { ...(target[slot] ?? {}), base: { ...(target[slot]?.base ?? {}), ...partial } };
    };
    const write = (target: Record<string, SlotStyles>, slot: string) => {
      if (preview === "mobile") {
        target[slot] = { ...(target[slot] ?? {}), mobile: { ...(target[slot]?.mobile ?? {}), ...partial } };
      } else apply(target, slot);
    };
    if (scope === "page" || selected.owner === "page") write(next.page, selected.slot);
    else if (scope === "one" && selected.blockId) {
      next.blocks[selected.blockId] = next.blocks[selected.blockId] ?? {};
      write(next.blocks[selected.blockId]!, selected.slot);
    } else {
      next.types[selected.owner] = next.types[selected.owner] ?? {};
      write(next.types[selected.owner]!, selected.slot);
    }
    setDesign(next);
  }

  function resetSlot() {
    if (!selected) return;
    const next: DesignDoc = structuredClone(design);
    if (selected.owner === "page") delete next.page[selected.slot];
    else if (selected.blockId && next.blocks[selected.blockId]) delete next.blocks[selected.blockId]![selected.slot];
    if (next.types[selected.owner]) delete next.types[selected.owner]![selected.slot];
    setDesign(next);
  }

  if (error) {
    return <main className="p-8">{error}</main>;
  }
  if (!bundle) {
    return <main className="p-8 text-sm text-[var(--muted)]">Opening page</main>;
  }

  const nameColor = String(design.page.name?.base?.color ?? themeById(design.themeId).slots["page.name"]?.base?.color ?? "#111111");
  const bg = String(design.page.background?.base?.background ?? themeById(design.themeId).slots["page.background"]?.base?.background ?? "#f4f1ea");
  const contrast = nameColor.startsWith("#") && bg.startsWith("#") ? contrastRatio(nameColor, bg) : 7;

  return (
    <div className="relative min-h-screen">
      <div className="mx-auto min-h-screen" style={{ width: preview === "mobile" ? 390 : "100%", maxWidth: preview === "mobile" ? 390 : "100%" }}>
        <PageRenderer
          design={design}
          profile={bundle.page.profile ?? { name: bundle.page.keywords }}
          items={items}
          blocks={bundle.blocks}
          kind={bundle.page.kind}
          plan={bundle.page.plan}
          hideBadge={bundle.page.hideBadge}
          customCss={bundle.page.customCss}
          mode="editor"
          selected={selected}
          onSelect={(next) => {
            setPanel(null);
            setSelected(next);
          }}
          onEditItem={(itemId, field, value) => {
            void fetch(`/api/pages/${pageId}/items/${itemId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ [field]: value }),
            }).then(() => load());
          }}
          onReorder={(fromId, toId) => {
            const ids = items.map((item) => item.id);
            const from = ids.indexOf(fromId);
            const to = ids.indexOf(toId);
            if (from < 0 || to < 0) return;
            ids.splice(to, 0, ids.splice(from, 1)[0]!);
            void Promise.all(
              ids.map((id, order) =>
                fetch(`/api/pages/${pageId}/items/${id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ order }),
                }),
              ),
            ).then(() => load());
          }}
        />
      </div>

      <div className="pointer-events-none absolute left-4 top-3 max-w-[46vw] text-sm text-[var(--muted)]">
        <p>{bundle.page.searchMessage}</p>
      </div>

      {hint && bundle.page.searchStatus === "done" && bundle.page.kind === "keyword" ? (
        <button
          className="absolute right-4 top-3 z-10 max-w-[46vw] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-left text-sm"
          onClick={() => {
            setHint(false);
            setPanel("sources");
          }}
        >
          Add your socials to bring in your own posts.
        </button>
      ) : null}

      {review.length ? (
        <aside className="fixed right-4 top-4 w-64 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-3 text-sm">
          <p className="mb-2">Is this you?</p>
          {review.map((item) => (
            <div key={item.id} className="mb-2 border-t border-[var(--line)] pt-2">
              <p>{item.title}</p>
              <div className="mt-1 flex gap-2">
                <button onClick={() => void answerReview(pageId, item.id, "yes", load)}>Yes</button>
                <button onClick={() => void answerReview(pageId, item.id, "no", load)}>No</button>
              </div>
            </div>
          ))}
        </aside>
      ) : null}

      {selected ? (
        <div className="fixed bottom-24 left-1/2 z-40 w-[min(420px,92vw)] -translate-x-1/2 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-3 shadow-none">
          <div className="mb-2 flex gap-2 text-xs">
            {(["one", "type", "page"] as const).map((value) => (
              <button key={value} className={scope === value ? "underline" : ""} onClick={() => setScope(value)}>
                {value === "one" ? "This one" : value === "type" ? "All like this" : "Whole page"}
              </button>
            ))}
            <button className="ml-auto" onClick={resetSlot}>
              Reset
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <label>
              Size
              <input type="range" min={12} max={84} onChange={(event) => patchSlot({ fontSize: Number(event.target.value) })} />
            </label>
            <label>
              Color
              <input type="color" onChange={(event) => patchSlot({ color: event.target.value })} />
            </label>
            <label>
              Radius
              <input type="range" min={0} max={40} onChange={(event) => patchSlot({ borderRadius: Number(event.target.value) })} />
            </label>
            <label>
              Padding
              <input type="range" min={0} max={48} onChange={(event) => patchSlot({ padding: Number(event.target.value) })} />
            </label>
          </div>
          <button className="mt-2 text-sm underline" onClick={() => setMore((value) => !value)}>
            More
          </button>
          {more ? (
            <div className="mt-2 grid max-h-48 grid-cols-2 gap-2 overflow-auto text-sm">
              <label>
                Font
                <select onChange={(event) => patchSlot({ fontFamily: event.target.value })}>
                  {GOOGLE_FONTS.map((font) => (
                    <option key={font}>{font}</option>
                  ))}
                </select>
              </label>
              <label>
                Weight
                <input type="range" min={400} max={700} step={100} onChange={(event) => patchSlot({ fontWeight: Number(event.target.value) })} />
              </label>
              <label>
                Line height
                <input type="range" min={1} max={2} step={0.05} onChange={(event) => patchSlot({ lineHeight: Number(event.target.value) })} />
              </label>
              <label>
                Tracking
                <input type="range" min={-2} max={8} onChange={(event) => patchSlot({ letterSpacing: Number(event.target.value) })} />
              </label>
              <label>
                Background
                <input type="color" onChange={(event) => patchSlot({ background: event.target.value })} />
              </label>
              <label>
                Opacity
                <input type="range" min={0.2} max={1} step={0.05} onChange={(event) => patchSlot({ opacity: Number(event.target.value) })} />
              </label>
              <label>
                Shadow
                <input defaultValue="0 8px 24px rgba(0,0,0,.12)" onBlur={(event) => patchSlot({ boxShadow: event.target.value })} />
              </label>
              <label>
                Align
                <select onChange={(event) => patchSlot({ textAlign: event.target.value })}>
                  <option>left</option>
                  <option>center</option>
                  <option>right</option>
                </select>
              </label>
              <button onClick={() => setCopied(selected.blockId ? design.blocks[selected.blockId]?.[selected.slot] ?? null : design.page[selected.slot] ?? null)}>Copy style</button>
              <button
                onClick={() => {
                  if (copied) patchSlot((copied.base ?? {}) as Record<string, string | number>);
                }}
              >
                Paste style
              </button>
            </div>
          ) : null}
          {selected.owner === "item" && selected.blockId ? (
            <div className="mt-2 flex gap-3 text-sm">
              <button
                onClick={() => {
                  const item = bundle.items.find((row) => row.id === selected.blockId);
                  void fetch(`/api/pages/${pageId}/items/${selected.blockId}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ hidden: true }),
                  }).then(() => {
                    setSelected(null);
                    void load();
                  });
                  void item;
                }}
              >
                Hide
              </button>
              <button
                onClick={() => {
                  void fetch(`/api/pages/${pageId}/items/${selected.blockId}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ pinned: true }),
                  }).then(() => load());
                }}
              >
                Pin
              </button>
            </div>
          ) : null}
          {contrast < 4.5 ? (
            <button className="mt-2 text-xs" onClick={() => patchSlot({ color: "#111111" })}>
              Contrast is low. Fix
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="fixed bottom-3 left-2 right-2 z-30 mx-auto flex max-w-xl flex-nowrap justify-center gap-0.5 overflow-x-auto rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-1 text-xs sm:text-sm">
        <button className="px-2 py-2 sm:px-3" onClick={() => setPanel(panel === "add" ? null : "add")}>Add</button>
        <button className="px-2 py-2 sm:px-3" onClick={() => setPanel(panel === "style" ? null : "style")}>Style</button>
        <button className="px-2 py-2 sm:px-3" onClick={() => setPanel(panel === "sources" ? null : "sources")}>Sources</button>
        <button className="px-2 py-2 sm:px-3" onClick={() => setPreview(preview === "desktop" ? "mobile" : "desktop")}>
          {preview === "desktop" ? "Mobile" : "Desktop"}
        </button>
        <button className="px-2 py-2 sm:px-3" onClick={undo}>Undo</button>
        <button className="px-2 py-2 font-medium sm:px-3" onClick={() => setPublishOpen(true)}>Publish</button>
      </div>

      {panel === "add" ? (
        <AddPanel
          pageId={pageId}
          onDone={() => {
            setPanel(null);
            void load();
          }}
        />
      ) : null}
      {panel === "style" ? (
        <StylePanel
          design={design}
          onTheme={(themeId) => {
            const theme = themeById(themeId);
            setDesign({ ...design, themeId, layout: theme.layout });
          }}
          onLayout={(layout) => setDesign({ ...design, layout })}
          onShuffle={() => {
            const theme = shuffleTheme(Date.now(), design.locks);
            setDesign({ ...design, themeId: theme.id, layout: theme.layout });
          }}
          onLocks={(locks) => setDesign({ ...design, locks })}
          onMatch={async () => {
            const avatar = bundle.page.profile?.avatarUrl;
            if (!avatar) return;
            setDesign({
              ...design,
              page: {
                ...design.page,
                background: { base: { background: "#f3efe4", color: "#2c3328" } },
              },
            });
          }}
          onPro={() => setProOpen(true)}
          plan={bundle.page.plan}
          pageId={pageId}
        />
      ) : null}
      {panel === "sources" ? (
        <SourcesPanel pageId={pageId} bundle={bundle} onReload={load} />
      ) : null}

      {publishOpen ? (
        <PublishSheet
          pageId={pageId}
          onClose={() => setPublishOpen(false)}
        />
      ) : null}
      {proOpen ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/20 p-4">
          <div className="w-full max-w-sm rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-4">
            <p className="text-sm">Pro is $12 a month or $120 a year. It adds a custom domain, faster refreshes, X, custom fonts and CSS, and no badge.</p>
            <button
              className="btn-primary mt-3 rounded-[var(--radius)] px-3 py-2 text-sm"
              onClick={async () => {
                const response = await fetch("/api/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "checkout", interval: "month" }) });
                const json = (await response.json()) as { url?: string; error?: string };
                if (json.url) window.location.href = json.url;
                else setError(json.error ?? "Upgrade needs an account.");
              }}
            >
              Upgrade
            </button>
            <button className="mt-2 block text-sm" onClick={() => setProOpen(false)}>Close</button>
          </div>
        </div>
      ) : null}

      <span className="sr-only">{allSelectableSlots().length} slots</span>
    </div>
  );
}

async function answerReview(pageId: string, itemId: string, answer: "yes" | "no", load: () => Promise<void>) {
  await fetch(`/api/pages/${pageId}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemId, answer }),
  });
  await load();
}

function AddPanel({ pageId, onDone }: { pageId: string; onDone: () => void }) {
  const types = ["text", "link", "quote", "divider", "spacer", "gallery", "video", "stats", "social", "embed"];
  return (
    <div className="fixed bottom-20 left-1/2 z-20 w-64 -translate-x-1/2 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-3">
      {types.map((type) => (
        <button
          key={type}
          className="block w-full px-2 py-1 text-left text-sm"
          onClick={async () => {
            await fetch(`/api/pages/${pageId}/blocks`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ type }),
            });
            onDone();
          }}
        >
          {type}
        </button>
      ))}
    </div>
  );
}

function StylePanel({
  design,
  onTheme,
  onLayout,
  onShuffle,
  onLocks,
  onMatch,
  onPro,
  plan,
  pageId,
}: {
  design: DesignDoc;
  onTheme: (id: string) => void;
  onLayout: (layout: string) => void;
  onShuffle: () => void;
  onLocks: (locks: string[]) => void;
  onMatch: () => void;
  onPro: () => void;
  plan: string;
  pageId: string;
}) {
  return (
    <div className="fixed bottom-20 left-1/2 z-20 max-h-[50vh] w-[min(520px,92vw)] -translate-x-1/2 overflow-auto rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-3">
      <div className="mb-2 flex flex-wrap gap-2 text-sm">
        <button onClick={onShuffle}>Shuffle</button>
        {(["theme", "color", "layout", "type"] as const).map((lock) => (
          <button
            key={lock}
            className={design.locks?.includes(lock) ? "underline" : ""}
            onClick={() => {
              const locks = new Set(design.locks ?? []);
              if (locks.has(lock)) locks.delete(lock);
              else locks.add(lock);
              onLocks([...locks]);
            }}
          >
            Lock {lock}
          </button>
        ))}
        <button onClick={onMatch}>Match my photo</button>
        <button
          onClick={() => {
            if (plan !== "pro") onPro();
            else {
              const css = prompt("Custom CSS") ?? "";
              void fetch(`/api/pages/${pageId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customCss: css }) });
            }
          }}
        >
          Custom CSS
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {THEMES.map((theme) => (
          <button key={theme.id} className="border border-[var(--line)] p-2 text-left text-sm" onClick={() => onTheme(theme.id)}>
            {theme.name}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        {LAYOUTS.map((layout) => (
          <button key={layout} className={design.layout === layout ? "underline" : ""} onClick={() => onLayout(layout)}>
            {layout}
          </button>
        ))}
      </div>
    </div>
  );
}

function SourcesPanel({ pageId, bundle, onReload }: { pageId: string; bundle: Bundle; onReload: () => Promise<void> }) {
  const [keywords, setKeywords] = useState(bundle.page.keywords);
  const [handle, setHandle] = useState("");
  const [what, setWhat] = useState(bundle.page.whatYouDo);
  const [message, setMessage] = useState("");
  return (
    <div className="fixed bottom-20 left-1/2 z-20 w-[min(420px,92vw)] -translate-x-1/2 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-3 text-sm">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          await fetch(`/api/pages/${pageId}/search`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keywords }) });
          await onReload();
        }}
      >
        <input className="w-full border-b border-[var(--line)] bg-transparent py-2" value={keywords} onChange={(event) => setKeywords(event.target.value)} />
        <button className="mt-2" type="submit">Search again</button>
      </form>
      <form
        className="mt-3"
        onSubmit={async (event) => {
          event.preventDefault();
          const response = await fetch(`/api/pages/${pageId}/sources`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input: handle }) });
          const json = (await response.json()) as { error?: string; linkOnly?: boolean; pendingSignup?: boolean };
          setMessage(json.linkOnly ? "We link to this one. Paste a post to feature it." : json.pendingSignup ? "Saved. It will fetch after you sign up." : json.error ?? "");
          setHandle("");
          await onReload();
        }}
      >
        <input className="w-full border-b border-[var(--line)] bg-transparent py-2" placeholder="Handle or URL" value={handle} onChange={(event) => setHandle(event.target.value)} />
      </form>
      <div className="mt-2 flex flex-wrap gap-2">
        {bundle.sources.map((source) => (
          <span key={source.id} className="rounded-full border border-[var(--line)] px-2 py-1">
            {source.sourceType}: {source.input}
            {source.paused ? (
              <button
                className="ml-2 underline"
                onClick={async () => {
                  await fetch(`/api/pages/${pageId}/refresh`, { method: "POST" });
                  await onReload();
                }}
              >
                Reconnect
              </button>
            ) : null}
          </span>
        ))}
      </div>
      <div className="mt-2 flex gap-2 text-xs">
        {["youtube", "github", "bluesky", "instagram", "tiktok", "x"].map((name) => (
          <button key={name} onClick={() => setHandle(name === "youtube" ? "https://youtube.com/@" : `@`)}>{name}</button>
        ))}
      </div>
      <input
        className="mt-3 w-full border-b border-[var(--line)] bg-transparent py-2"
        placeholder="What do you do?"
        value={what}
        onChange={(event) => setWhat(event.target.value)}
        onBlur={() => void fetch(`/api/pages/${pageId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ whatYouDo: what }) })}
      />
      {message ? <p className="mt-2">{message}</p> : null}
      {bundle.items.length === 0 && bundle.page.searchStatus === "done" ? (
        <p className="mt-2">Nothing found. Edit the keywords or add a handle.</p>
      ) : null}
    </div>
  );
}

function PublishSheet({ pageId, onClose }: { pageId: string; onClose: () => void }) {
  const [handle, setHandle] = useState("");
  const [rights, setRights] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [needAuth, setNeedAuth] = useState(false);
  const [error, setError] = useState("");

  async function publish() {
    const response = await fetch(`/api/pages/${pageId}/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ handle, rights }),
    });
    const json = (await response.json()) as { error?: string; needAuth?: boolean; url?: string };
    if (json.needAuth) {
      setNeedAuth(true);
      return;
    }
    if (!response.ok) {
      setError(json.error ?? "Publish failed.");
      return;
    }
    if (json.url) window.location.href = json.url;
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/20 p-4">
      <div className="w-full max-w-sm rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-4 text-sm">
        <label className="block">
          Handle
          <input className="mt-1 w-full border-b border-[var(--line)] bg-transparent py-2" value={handle} onChange={(event) => setHandle(event.target.value)} />
        </label>
        <label className="mt-3 flex gap-2">
          <input type="checkbox" checked={rights} onChange={(event) => setRights(event.target.checked)} />
          I have the right to publish this page.
        </label>
        {needAuth ? (
          <div className="mt-3 grid gap-2">
            <input className="border-b border-[var(--line)] bg-transparent py-2" placeholder="Email" value={email} onChange={(event) => setEmail(event.target.value)} />
            <input className="border-b border-[var(--line)] bg-transparent py-2" placeholder="Password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            <button
              onClick={async () => {
                const { authClient } = await import("@/lib/auth-client");
                const signed = await authClient.signUp.email({ email, password, name: handle || "DXICA" });
                if (signed.error) {
                  const login = await authClient.signIn.email({ email, password });
                  if (login.error) {
                    setError(login.error.message ?? "Could not sign in.");
                    return;
                  }
                }
                await publish();
              }}
            >
              Create account and publish
            </button>
          </div>
        ) : (
          <button className="btn-primary mt-3 rounded-[var(--radius)] px-3 py-2" onClick={() => void publish()}>
            Publish
          </button>
        )}
        {error ? <p className="mt-2">{error}</p> : null}
        <button className="mt-2 block" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
