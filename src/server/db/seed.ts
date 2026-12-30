import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { requireDb } from "./holder";
import { account, blocks, items, pages, pageVersions, session, sources, user } from "./schema";
import { isProduction } from "../env";
import { newId } from "../ids";

export const DEMO_EMAIL = "demo@dxica.local";
export const DEMO_PASSWORD = "demo-dxica";
export const DEMO_HANDLE = "demo";

export async function seedDemo() {
  const db = requireDb();
  const [existing] = await db.select().from(user).where(eq(user.email, DEMO_EMAIL));
  if (isProduction()) {
    if (existing) {
      await db
        .update(account)
        .set({ password: await hashPassword(randomBytes(24).toString("hex")), updatedAt: new Date() })
        .where(eq(account.userId, existing.id));
      await db.delete(session).where(eq(session.userId, existing.id));
    }
    const [published] = await db.select().from(pages).where(eq(pages.handle, DEMO_HANDLE));
    if (published) return;
  } else if (existing) {
    return;
  }

  const now = new Date();
  const userId = isProduction() ? null : newId("user");
  if (userId) {
    await db.insert(user).values({
      id: userId,
      name: "Demo",
      email: DEMO_EMAIL,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
      lastSignInAt: now,
    });
    await db.insert(account).values({
      id: newId("acct"),
      accountId: userId,
      providerId: "credential",
      userId,
      password: await hashPassword(DEMO_PASSWORD),
      createdAt: now,
      updatedAt: now,
    });
  }

  const pageId = newId("page");
  const design = {
    themeId: "swiss",
    layout: "magazine",
    page: {},
    types: {},
    blocks: {},
  };
  await db.insert(pages).values({
    id: pageId,
    ownerUserId: userId,
    handle: DEMO_HANDLE,
    keywords: "Demo Studio",
    whatYouDo: "design studio",
    kind: "personal",
    plan: "free",
    status: "published",
    layout: "magazine",
    themeId: "swiss",
    design,
    profile: {
      name: "Demo Studio",
      bio: "A sample DXICA page.",
      avatarUrl: "/sample/avatar.webp",
    },
    searchStatus: "done",
    searchMessage: "Sample data",
    createdAt: now,
    updatedAt: now,
  });

  const sourceId = newId("src");
  await db.insert(sources).values({
    id: sourceId,
    pageId,
    sourceType: "keyword",
    input: "Demo Studio",
    handle: "",
    url: "",
    sampleData: true,
    createdAt: now,
    nextRefreshAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
  });

  const itemIds: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    const id = newId("item");
    itemIds.push(id);
    await db.insert(items).values({
      id,
      pageId,
      sourceId,
      sourceType: "keyword",
      externalId: `demo-${i}`,
      kind: i % 3 === 0 ? "video" : "article",
      url: `https://example.com/demo-${i}`,
      canonicalUrl: `https://example.com/demo-${i}`,
      title: `Demo Studio note ${i + 1}`,
      text: "Sample data for the demo page.",
      author: "Demo Studio",
      publishedAt: new Date(now.getTime() - i * 86400000),
      media: [{ type: "image", url: `/sample/${(i % 6) + 1}.webp`, width: 1200, height: 800, alt: "Sample" }],
      placement: "page",
      createdAt: now,
      updatedAt: now,
    });
  }

  await db.insert(blocks).values({
    id: newId("blk"),
    pageId,
    type: "header",
    sortOrder: 0,
    content: {},
    styles: {},
    createdAt: now,
  });
  await db.insert(blocks).values({
    id: newId("blk"),
    pageId,
    type: "feed",
    rule: { kind: "latest", limit: 8 },
    sortOrder: 1,
    content: {},
    styles: {},
    createdAt: now,
  });

  const versionId = newId("ver");
  await db.insert(pageVersions).values({
    id: versionId,
    pageId,
    snapshot: { layout: "magazine", themeId: "swiss", design, customCss: "", hideBadge: false },
    createdAt: now,
  });
  await db.update(pages).set({ publishedVersionId: versionId }).where(eq(pages.id, pageId));
}
