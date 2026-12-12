import { NextResponse } from "next/server";
import { z } from "zod";
import { isSameOriginPost } from "@/core/lib/origin-check";
import { safeLocalPath } from "@/core/i18n/return-path";
import { LOCALE_COOKIE } from "@/core/i18n/shared";

export async function POST(request: Request) {
  if (!await isSameOriginPost()) return new Response(null, { status: 403 });
  const form = await request.formData().catch(() => null);
  const locale = z.enum(["fa", "en"]).safeParse(form?.get("locale"));
  if (!locale.success) return new Response(null, { status: 400 });
  const response = new NextResponse(null, {
    status: 303, headers: { Location: safeLocalPath(form?.get("next")) ?? "/", "Cache-Control": "no-store" },
  });
  response.cookies.set(LOCALE_COOKIE, locale.data, {
    path: "/", sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
