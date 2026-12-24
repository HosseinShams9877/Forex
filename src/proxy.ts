import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { SESSION_COOKIE_NAME } from "@/core/auth/cookies";
import { getSessionAccess } from "@/core/auth/session";
import { isAdmin, isEditor } from "@/core/auth/permissions";
import { LOCALE_COOKIE, resolveLocale } from "@/core/i18n/shared";
import { translate } from "@/core/i18n/translate";

const ADMIN_ONLY_AREAS = new Set(["users", "admins", "courses", "orders"]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const locale = resolveLocale(request.cookies.get(LOCALE_COOKIE)?.value);
  const t = (message: string) => translate(locale, message);

  const analystRoute = pathname === "/analyst" || pathname.startsWith("/analyst/");
  const isProtected = analystRoute || pathname.startsWith("/admin") || pathname.startsWith("/dashboard");
  if (isProtected) {
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    const adminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
    const access = (adminRoute || analystRoute) && token ? await getSessionAccess(token) : null;
    if (!token || ((adminRoute || analystRoute) && !access)) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.search = "";
      if (adminRoute || analystRoute) loginUrl.searchParams.set("next", pathname + request.nextUrl.search);
      else loginUrl.searchParams.set("from", pathname);
      const response = NextResponse.redirect(loginUrl);
      if (token) response.cookies.delete(SESSION_COOKIE_NAME);
      return response;
    }
    const adminOnly = ADMIN_ONLY_AREAS.has(pathname.split("/")[2] ?? "") || pathname.startsWith("/admin/content/news");
    if (access && (analystRoute ? access.role === "USER" : !isEditor(access) || (adminOnly && !isAdmin(access)))) {
      return new NextResponse(t("You do not have access to this administration page."), {
        status: 403,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
  }

  return NextResponse.next();
}

export const config = {
  // Public pages determine their own HTTP status before rendering.
  matcher: ["/admin/:path*", "/dashboard/:path*", "/analyst/:path*"],
};
