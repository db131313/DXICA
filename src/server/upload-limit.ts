import { LIMITS } from "@/config/limits";

export function uploadExceedsLimit(size: number): boolean {
  return !Number.isFinite(size) || size > LIMITS.uploadMaxBytes;
}

export function uploadBodyExceedsLimit(contentLength: string | null): boolean {
  if (!contentLength) return false;
  const size = Number(contentLength);
  return Number.isFinite(size) && size > LIMITS.uploadMaxBytes + 256 * 1024;
}
