// Guards the HR pages: /hr/* needs an HR session (company account) or the platform-admin session. Login and signup are open.
// API routes and server actions check the session themselves.
import { NextResponse, type NextRequest } from "next/server";
import { scopeFromCookies } from "@/lib/hrAuth";

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (["/hr/login", "/hr/signup", "/hr/forgot", "/hr/reset"].includes(pathname)) return NextResponse.next();
  if (scopeFromCookies((n) => request.cookies.get(n)?.value)) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/hr/login";
  url.search = `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/hr/:path*"] };
