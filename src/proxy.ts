import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isAppHost } from "@/server/hosts";

function hostOf(request: NextRequest) {
  return (request.headers.get("host") ?? "").toLowerCase();
}

const PAGE_ALLOWED = [/^\/api\/reports$/, /^\/api\/uploads\//, /^\/sample\//, /^\/remove$/, /^\/_next\//, /^\/favicon/];

export function proxy(request: NextRequest) {
  const host = hostOf(request);
  const path = request.nextUrl.pathname;
  const csp = [
    "default-src 'self'",
    process.env.NODE_ENV === "production" ? "script-src 'self' 'unsafe-inline'" : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "connect-src 'self'",
    "frame-src https://www.youtube.com https://player.vimeo.com",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");

  if (isAppHost(host)) {
    if (path.startsWith("/sites/")) {
      return new NextResponse("Not found", { status: 404 });
    }
    const response = NextResponse.next();
    response.headers.set("Content-Security-Policy", csp);
    response.headers.set("X-Content-Type-Options", "nosniff");
    return response;
  }

  if (PAGE_ALLOWED.some((rule) => rule.test(path))) {
    const response = NextResponse.next();
    response.headers.set("Content-Security-Policy", csp);
    return response;
  }

  if (path.startsWith("/api/") || path.startsWith("/p/") || path.startsWith("/settings") || path.startsWith("/sign-") || path.startsWith("/admin")) {
    return new NextResponse("Not found", { status: 404 });
  }

  const url = request.nextUrl.clone();
  url.pathname = `/sites/${host.split(":")[0]}`;
  const rewritten = NextResponse.rewrite(url);
  rewritten.headers.set("Content-Security-Policy", csp);
  rewritten.headers.set("x-dxica-host", host);
  return rewritten;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
