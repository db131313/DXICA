import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { put } from "@vercel/blob";
import { dataDir, env, featureFlags, isProduction } from "../env";
import { newId } from "../ids";

export async function storeBytes(bytes: Buffer, contentType: string, ext: string): Promise<string> {
  const flags = featureFlags();
  const name = `${newId("file")}.${ext}`;
  if (env().BLOB_READ_WRITE_TOKEN) {
    const blob = await put(name, bytes, { access: "public", contentType, token: env().BLOB_READ_WRITE_TOKEN });
    return blob.url;
  }
  if (isProduction() || !flags.local) {
    console.error("DXICA: uploads are disabled because BLOB_READ_WRITE_TOKEN is missing.");
    throw new Error("Image storage is not configured.");
  }
  const dir = path.resolve(process.cwd(), dataDir(), "uploads");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), bytes);
  return `/api/uploads/${name}`;
}
