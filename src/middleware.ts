import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";

const PUBLIC_EXACT_PATHS = new Set([
  "/login",
  "/proof-capture",
  "/tv-remote",
  "/api/proof-capture",
  "/api/auth/login",
  "/api/auth/logout",
  "/manifest.webmanifest",
  "/sw.js",
  "/apple-touch-icon.png",
  "/favicon.ico",
]);

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT_PATHS.has(pathname)) return true;
  if (pathname.startsWith("/_next/")) return true;
  if (pathname.startsWith("/icons/")) return true;
  return false;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Allow Raptor-3 Chrome Extension & Windows Agent CORS preflight / key-authenticated calls
  if (
    (pathname === "/api/raptor-telemetry" ||
      pathname === "/api/raptor-packs" ||
      pathname === "/api/auto-timeline" ||
      pathname === "/api/lecture-timeline" ||
      pathname === "/api/lecture-timeline/rename-ai" ||
      pathname === "/api/qbank/image" ||
      pathname === "/api/qbank/attempt" ||
      pathname === "/api/quiz-match") &&
    (req.method === "OPTIONS" || req.headers.has("x-raptor-key"))
  ) {
    return NextResponse.next();
  }

  // Allow HMAC-signed Fire TV Phone Remote API calls (?t=... or x-tv-token) — verified in route handler
  if (
    pathname === "/api/tv-session" &&
    (req.nextUrl.searchParams.has("t") || req.headers.has("x-tv-token"))
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const authenticated = await verifySessionToken(token);

  if (pathname === "/login") {
    if (authenticated) {
      return NextResponse.redirect(new URL("/", req.url));
    }
    return NextResponse.next();
  }

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  if (!authenticated) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized — Please log in" }, { status: 401 });
    }
    const loginUrl = new URL("/login", req.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
