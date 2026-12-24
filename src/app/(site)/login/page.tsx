import { localizedMetadata } from "@/core/i18n/metadata";
import { getTranslator } from "@/core/i18n/server";
import type { Metadata } from "next";

import { Card, CardContent, CardHeader } from "@/core/ui";
import { GuestOnly, LoginForm } from "@/modules/auth";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "Sign in" });
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const t = await getTranslator();
  return (
    <div className="flex w-full flex-col items-center bg-gradient-to-b from-surface-muted to-background px-4 py-12 sm:py-16">
      {/* Redirects authenticated users to /dashboard before the form renders. */}
      <GuestOnly>
        <Card className="w-full rounded-2xl">
          <CardHeader className="border-b border-border text-center">
            <h1 className="text-2xl font-semibold">{t("Welcome back")}</h1>
          </CardHeader>
          <CardContent className="mx-auto w-full max-w-lg pt-6">
            <LoginFields searchParams={searchParams} />
          </CardContent>
        </Card>
      </GuestOnly>
    </div>
  );
}

async function LoginFields({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { next } = await searchParams;
  return <LoginForm next={typeof next === "string" ? next : undefined} />;
}
