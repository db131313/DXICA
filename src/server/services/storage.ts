import { eq } from "drizzle-orm";
import { put } from "@vercel/blob";
import { requireDb } from "../db/holder";
import { uploads } from "../db/schema";
import { env } from "../env";
import { newId } from "../ids";

export async function storeBytes(bytes: Buffer, contentType: string, ext: string): Promise<string> {
  const name = `${newId("file")}.${ext}`;
  if (env().BLOB_READ_WRITE_TOKEN) {
    const blob = await put(name, bytes, { access: "public", contentType, token: env().BLOB_READ_WRITE_TOKEN });
    return blob.url;
  }
  await requireDb().insert(uploads).values({
    name,
    contentType,
    bytes: bytes.toString("base64"),
    createdAt: new Date(),
  });
  return `/api/uploads/${name}`;
}

export async function readStoredUpload(name: string): Promise<{ bytes: Buffer; contentType: string } | null> {
  const [row] = await requireDb().select().from(uploads).where(eq(uploads.name, name));
  if (!row) return null;
  return { bytes: Buffer.from(row.bytes, "base64"), contentType: row.contentType };
}
