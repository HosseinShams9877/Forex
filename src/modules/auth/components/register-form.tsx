"use client";

import { useTranslator } from "@/core/i18n/client";
import Link from "next/link";
import { useActionState } from "react";

import { Button, Field, Input } from "@/core/ui";
import { fieldError } from "@/core/lib/result";

import { registerAction } from "../server/actions";

export function RegisterForm({ next }: { next?: string }) {
  const t = useTranslator();
  const [state, formAction, pending] = useActionState(registerAction, undefined);

  return (
    <form action={formAction} noValidate className="flex flex-col gap-5">
      {next && <input type="hidden" name="next" value={next} />}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="firstName" label={t("First name")} required error={fieldError(state, "firstName")}>
          {({ id, ...aria }) => (
            <Input
              id={id}
              name="firstName"
              autoComplete="given-name"
              placeholder={t("Jane")}
              required
              {...aria}
            />
          )}
        </Field>

        <Field id="lastName" label={t("Last name")} required error={fieldError(state, "lastName")}>
          {({ id, ...aria }) => (
            <Input
              id={id}
              name="lastName"
              autoComplete="family-name"
              placeholder={t("Doe")}
              required
              {...aria}
            />
          )}
        </Field>
      </div>

      <Field id="email" label={t("Email")} required error={fieldError(state, "email")}>
        {({ id, ...aria }) => (
          <Input
            id={id}
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            {...aria}
          />
        )}
      </Field>

      <Field
        id="password"
        label={t("Password")}
        required
        error={fieldError(state, "password")}
        hint="At least 8 characters with upper and lower case letters and a number."
      >
        {({ id, ...aria }) => (
          <Input
            id={id}
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="••••••••"
            required
            {...aria}
          />
        )}
      </Field>

      {state && !state.ok ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {t(state.error)}
        </p>
      ) : null}

      <Button type="submit" pending={pending} className="w-full">{t("Create account")}</Button>

      <p className="text-center text-sm text-subtle">{t("Already have an account?")}{" "}
        <Link href="/login" className="font-medium text-link hover:underline">{t("Sign in")}</Link>
      </p>
    </form>
  );
}
