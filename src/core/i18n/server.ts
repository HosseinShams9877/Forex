import { cache } from "react";
import { cookies } from "next/headers";
import { LOCALE_COOKIE, resolveLocale } from "./shared";
import { translator } from "./translate";

export const getLocale = cache(async () => resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value));

export async function getTranslator() {
  return translator(await getLocale());
}
