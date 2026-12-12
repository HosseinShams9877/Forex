"use client";

import { useTranslator } from "@/core/i18n/client";
import Link from "next/link";
import { useActionState } from "react";

import { Button, Field, Input } from "@/core/ui";
import { fieldError } from "@/core/lib/result";

import { loginAction } from "../server/actions";

export function LoginForm({ next }: { next?: string }) {
  const t = useTranslator();
  const [state, formAction, pending] = useActionState(loginAction, undefined);

  return (
    <form action={formAction} noValidate className="flex flex-col gap-5">
      {next && <input type="hidden" name="next" value={next} />}
      <div className="flex flex-col gap-4">
        <Field
          id="email"
          label={t("Email")}
          required
          error={fieldError(state, "email")}
        >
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

        <div className="flex flex-col gap-1.5">
          <Field
            id="password"
            label={t("Password")}
            required
            error={fieldError(state, "password")}
          >
            {({ id, ...aria }) => (
              <Input
                id={id}
                name="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                required
                {...aria}
              />
            )}
          </Field>
        </div>
      </div>

      {state && !state.ok ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {t(state.error)}
        </p>
      ) : null}

      <Button type="submit" pending={pending} className="w-full">{t("Sign in")}</Button>

      <p className="text-center text-sm text-subtle">{t("Don't have an account?")}{" "}
        <Link href={next ? `/register?${new URLSearchParams({ next })}` : "/register"} className="font-medium text-link hover:underline">{t("Create one")}</Link>
      </p>
    </form>
  );
}
