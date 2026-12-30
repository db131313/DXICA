import { cookies, headers } from "next/headers";
import { getAuth } from "./auth";
import { draftSecret } from "./env";
import { newId, readSignedValue, sha256, signValue } from "./ids";

export const DRAFT_COOKIE = "dxica_draft";

export type Owner =
  | { kind: "user"; userId: string; email: string }
  | { kind: "draft"; token: string; tokenHash: string };

export async function getSessionUser() {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session?.user) return null;
  return { userId: session.user.id, email: session.user.email, name: session.user.name };
}

export async function readDraftToken(): Promise<string | null> {
  const store = await cookies();
  const raw = store.get(DRAFT_COOKIE)?.value;
  if (!raw) return null;
  return readSignedValue(raw, draftSecret());
}

export async function ensureDraftToken(): Promise<string> {
  const existing = await readDraftToken();
  if (existing) return existing;
  const token = newId("draft");
  const store = await cookies();
  store.set(DRAFT_COOKIE, signValue(token, draftSecret()), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
  });
  return token;
}

export async function getOwner(): Promise<Owner | null> {
  const user = await getSessionUser();
  if (user) return { kind: "user", userId: user.userId, email: user.email };
  const token = await readDraftToken();
  if (!token) return null;
  return { kind: "draft", token, tokenHash: sha256(token) };
}

export function ownsPage(
  page: { ownerUserId: string | null; draftTokenHash: string | null },
  owner: Owner,
): boolean {
  if (owner.kind === "user") return page.ownerUserId === owner.userId;
  return Boolean(page.draftTokenHash && page.draftTokenHash === owner.tokenHash);
}
