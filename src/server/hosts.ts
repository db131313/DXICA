/** The one public host that serves the app outside localhost. */
export const PUBLIC_APP_HOST = "dxica.example.com";

function bareHost(host: string) {
  return host.trim().toLowerCase().split(":")[0] ?? "";
}

export function isAppHost(host: string, appDomain = process.env.APP_DOMAIN ?? "localhost:3000") {
  const value = host.trim().toLowerCase();
  const bare = bareHost(value);
  const configured = appDomain.trim().toLowerCase();
  const configuredBare = bareHost(configured);
  if (value === configured || bare === configuredBare) return true;
  if (bare === "localhost" || bare === "127.0.0.1") return true;
  if (bare === PUBLIC_APP_HOST) return true;
  return false;
}

export function publicAppOrigin(port = "3000") {
  return `http://${PUBLIC_APP_HOST}:${port}`;
}
