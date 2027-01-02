import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { EMBED_HOSTS } from "@/config/networks";
import { isAppHost } from "@/server/hosts";

const APP_PREFIXES = ["/api/", "/edit/", "/settings", "/sign-in", "/admin", "/terms", "/privacy", "/remove", "/_next/"];

function hostOf(request: NextRequest) {
  return (request.headers.get("host") ?? "").toLowerCase();
}

export function proxy(request: NextRequest) {
  const host = hostOf(request);
  const path = request.nextUrl.pathname;
  const csp = [
    "default-src 'self'",
    process.env.NODE_ENV === "production" ? "script-src 'self' 'unsafe-inline'" : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    `frame-src 'self' ${EMBED_HOSTS.join(" ")}`,
    "connect-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const apply = (response: NextResponse) => {
    response.headers.set("Content-Security-Policy", csp);
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    return response;
  };

  if (isAppHost(host)) return apply(NextResponse.next());

  if (APP_PREFIXES.some((prefix) => path === prefix.slice(0, -1) || path.startsWith(prefix))) {
    return new NextResponse("Not found", { status: 404 });
  }
  if (path.startsWith("/api/reports") || path.startsWith("/api/uploads/") || path === "/remove") {
    return apply(NextResponse.next());
  }
  const url = request.nextUrl.clone();
  url.pathname = `/sites/${host.split(":")[0]}`;
  return apply(NextResponse.rewrite(url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
