import { getTranslator } from "@/core/i18n/server";
import Link from "next/link";

export default async function NotFound() {
  const t = await getTranslator();
  return (
    <div className="mx-auto flex max-w-[var(--container-narrow)] flex-col items-center gap-4 px-4 py-20 text-center">
      <p className="text-sm font-semibold text-primary">404</p>
      <h1 className="text-2xl font-bold text-foreground">{t("Page not found")}</h1>
      <p className="text-sm text-subtle">{t("The page you are looking for does not exist or was moved.")}</p>
      <Link
        href="/"
        className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
      >{t("Back to home")}</Link>
    </div>
  );
}
