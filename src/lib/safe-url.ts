/** Allow only http(s) links, plus same-site paths used by local sample pages. */
export function safeHref(raw: string | undefined | null): string {
  const value = raw?.trim() ?? "";
  if (!value) return "#";
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
  } catch {
    return "#";
  }
  return "#";
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Image sources may be local paths, http(s), or data:image. */
export function safeImageSrc(raw: string | undefined | null): string | undefined {
  const value = raw?.trim() ?? "";
  if (!value) return undefined;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);/i.test(value)) return value;
  return isSafeHttpUrl(value) ? value : undefined;
}
