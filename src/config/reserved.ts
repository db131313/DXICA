export const RESERVED_HANDLES = new Set([
  "www",
  "app",
  "api",
  "admin",
  "mail",
  "support",
  "bot",
  "remove",
  "terms",
  "privacy",
  "settings",
  "sign-in",
  "sign-up",
  "editor",
  "sites",
  "static",
  "assets",
  "dxica",
  "google",
  "apple",
  "microsoft",
  "amazon",
  "meta",
  "facebook",
  "instagram",
  "youtube",
  "twitter",
  "tiktok",
  "github",
  "stripe",
  "vercel",
]);

export const HANDLE_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])?$/;

export function isValidHandle(handle: string): boolean {
  return handle.length >= 3 && handle.length <= 30 && HANDLE_PATTERN.test(handle) && !RESERVED_HANDLES.has(handle);
}
