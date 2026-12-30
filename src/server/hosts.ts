function bareHost(host: string) {
  return host.trim().toLowerCase().split(":")[0] ?? "";
}

/** The app host is whatever `APP_DOMAIN` is set to, with or without a port. */
export function isAppHost(host: string, appDomain = process.env.APP_DOMAIN ?? "localhost:3000") {
  const bare = bareHost(host);
  const configuredBare = bareHost(appDomain);
  if (bare && bare === configuredBare) return true;
  if (bare === "localhost" || bare === "127.0.0.1") return true;
  return false;
}

export function originForDomain(appDomain: string) {
  const value = appDomain.trim().toLowerCase();
  const bare = bareHost(value);
  const port = value.includes(":") ? value.slice(value.indexOf(":") + 1) : "";
  const local = bare === "localhost" || bare === "127.0.0.1";
  const scheme = local || port === "3000" ? "http" : "https";
  if (!port || port === "80" || port === "443") return `${scheme}://${bare}`;
  return `${scheme}://${bare}:${port}`;
}
