function bareHost(host: string) {
  return host.trim().toLowerCase().split(":")[0] ?? "";
}

function appDomainIsDefault(appDomain: string) {
  const bare = bareHost(appDomain);
  return !bare || bare === "localhost" || bare === "127.0.0.1";
}

/** A published page host: handle.localhost, or a subdomain of PAGES_DOMAIN. */
export function isPageHost(host: string, pagesDomain = process.env.PAGES_DOMAIN ?? "localhost:3000") {
  const bare = bareHost(host);
  const pagesBare = bareHost(pagesDomain);
  if (bare.endsWith(".localhost")) return true;
  if (pagesBare && bare !== pagesBare && bare.endsWith(`.${pagesBare}`)) return true;
  if (pagesBare && pagesBare !== "localhost" && pagesBare !== "127.0.0.1" && bare === pagesBare) return true;
  return false;
}

/**
 * The app host is APP_DOMAIN when that is set to a real hostname.
 * When APP_DOMAIN is unset or still localhost, any host that is not a page host serves the app.
 */
export function isAppHost(
  host: string,
  appDomain = process.env.APP_DOMAIN ?? "localhost:3000",
  pagesDomain = process.env.PAGES_DOMAIN ?? "localhost:3000",
) {
  const bare = bareHost(host);
  if (!bare) return false;
  if (bare === "localhost" || bare === "127.0.0.1") return true;
  const configured = bareHost(appDomain);
  if (!appDomainIsDefault(appDomain) && bare === configured) return true;
  if (isPageHost(host, pagesDomain)) return false;
  return appDomainIsDefault(appDomain);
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
