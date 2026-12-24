import { localizedMetadata } from "@/core/i18n/metadata";
import { getTranslator } from "@/core/i18n/server";
import type { Metadata } from "next";

import { Card, CardContent, CardHeader } from "@/core/ui";
import { GuestOnly, RegisterForm } from "@/modules/auth";

export function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({ title: "Create your account" });
}

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const t = await getTranslator();
  return (
    <div className="flex w-full flex-col items-center bg-gradient-to-b from-surface-muted to-background px-4 py-12 sm:py-16">
      {/* Redirects authenticated users to /dashboard before the form renders. */}
      <GuestOnly>
        <Card className="w-full rounded-2xl">
          <CardHeader className="border-b border-border text-center">
            <h1 className="text-2xl font-semibold">{t("Create your account")}</h1>
          </CardHeader>
          <CardContent className="mx-auto w-full max-w-2xl pt-6">
            <RegisterFields searchParams={searchParams} />
          </CardContent>
        </Card>
      </GuestOnly>
    </div>
  );
}

async function RegisterFields({ searchParams }: Pick<PageProps<"/register">, "searchParams">) {
  const { next } = await searchParams;
  return <RegisterForm next={typeof next === "string" ? next : undefined} />;
}
