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
    <div className="mx-auto flex w-full max-w-[var(--container-narrow)] flex-col items-center px-4 py-16">
      {/* Redirects authenticated users to /dashboard before the form renders. */}
      <GuestOnly>
        <Card className="w-full">
          <CardHeader className="text-center">
            <h1 className="text-2xl font-semibold">{t("Create your account")}</h1>
          </CardHeader>
          <CardContent>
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
