"use client";

import { useTranslator } from "@/core/i18n/client";
import { useTransition } from "react";
import { LogOut } from "lucide-react";

import { Button } from "@/core/ui";

import { logoutAction } from "../server/actions";

/** Posts the logout server action with a pending state. */
export function LogoutButton() {
  const t = useTranslator();
  const [pending, startTransition] = useTransition();

  return (
    <form
      action={() => {
        startTransition(async () => {
          await logoutAction();
        });
      }}
    >
      <Button type="submit" variant="ghost" size="sm" pending={pending}>
        <LogOut className="size-4" aria-hidden="true" />{t("Sign out")}</Button>
    </form>
  );
}
