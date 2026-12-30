/** The address the public site lives at. */
export const LIVE_DOMAIN = "dxica.com";

type Vars = Record<string, string | undefined>;

/** NETLIFY is only promised during the build. SITE_ID is what functions see at runtime. */
export function onNetlify(vars: Vars = process.env): boolean {
  return vars.NETLIFY === "true" || Boolean(vars.SITE_ID?.trim() || vars.NETLIFY_BLOBS_CONTEXT);
}

export function configuredAppDomain(vars: Vars = process.env): string {
  return vars.APP_DOMAIN?.trim() || (onNetlify(vars) ? LIVE_DOMAIN : "localhost:3000");
}
