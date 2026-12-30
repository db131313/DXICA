import { configuredAppDomain } from "./platform";

function bareHost(host: string) {
  return host.trim().toLowerCase().split(":")[0] ?? "";
}

function appDomainIsDefault(appDomain: string) {
  const bare = bareHost(appDomain);
  return !bare || bare === "localhost" || bare === "127.0.0.1";
}

export function isAppHost(host: string, appDomain = configuredAppDomain()) {
  const bare = bareHost(host);
  if (!bare) return false;
  if (bare === "localhost" || bare === "127.0.0.1") return true;
  const configured = bareHost(appDomain);
  if (!appDomainIsDefault(appDomain) && bare.replace(/^www\./, "") === configured.replace(/^www\./, "")) return true;
  if (bare.endsWith(".netlify.app")) return true;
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
