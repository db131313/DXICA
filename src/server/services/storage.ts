import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getStore } from "@netlify/blobs";
import { dataDir } from "../env";
import { newId } from "../ids";

function blobsReady(): boolean {
  return Boolean(process.env.NETLIFY_BLOBS_CONTEXT || process.env.NETLIFY === "true");
}

function store() {
  return getStore("dxica-images");
}

export async function storeBytes(bytes: Buffer, contentType: string, ext: string): Promise<string> {
  const name = `${newId("file")}.${ext}`;
  if (blobsReady()) {
    await store().set(name, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, { metadata: { contentType } });
    return `/api/uploads/${name}`;
  }
  const dir = path.join(dataDir(), "uploads");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), bytes);
  await writeFile(path.join(dir, `${name}.type`), contentType);
  return `/api/uploads/${name}`;
}

export async function readStoredUpload(name: string): Promise<{ bytes: Buffer; contentType: string } | null> {
  if (!/^[a-z0-9_.-]+$/i.test(name)) return null;
  if (blobsReady()) {
    const result = await store().getWithMetadata(name, { type: "arrayBuffer" });
    if (!result) return null;
    const contentType = typeof result.metadata?.contentType === "string" ? result.metadata.contentType : "application/octet-stream";
    return { bytes: Buffer.from(result.data), contentType };
  }
  try {
    const dir = path.join(dataDir(), "uploads");
    const bytes = await readFile(path.join(dir, name));
    const contentType = (await readFile(path.join(dir, `${name}.type`), "utf8").catch(() => "application/octet-stream")).trim();
    return { bytes, contentType };
  } catch {
    return null;
  }
}
