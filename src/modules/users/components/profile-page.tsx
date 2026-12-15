import { getTranslator } from "@/core/i18n/server";
import { redirect } from "next/navigation";
import { Camera, Laptop, LockKeyhole, UserRound } from "lucide-react";
import { getSession } from "@/core/auth";
import { getFormToken } from "@/core/auth/form-token";
import { Avatar, Card, CardContent, CardHeader, Input, ManagementForm } from "@/core/ui";
import { changeProfilePasswordAction, removeAvatarAction, signOutOtherDevicesAction, updateProfileAction } from "../server/profile-actions";
import { ProfileAvatarUpload } from "./profile-avatar";

export async function ProfilePage() {
  const t = await getTranslator();
  const session = await getSession();
  if (!session) redirect("/login?next=/dashboard/profile");
  const { user } = session;
  const csrf = await getFormToken(session.session.id, "profile");
  const avatar = user.avatarUrl?.replace(/^\/api\/files\//, "");
  const avatarSrc = avatar?.startsWith("avatars/") ? `/api/files/${avatar}` : undefined;
  const token = <input type="hidden" name="csrf" value={csrf} />;

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("Profile")}</h1>
      <div className="flex items-center gap-4 rounded-2xl border border-border bg-surface-muted px-4 py-4 sm:px-6">
        <Avatar size="lg" src={avatarSrc} alt={t("Your profile photo")} fallback={`${user.firstName[0] ?? ""}${user.lastName[0] ?? ""}`} className="bg-primary/10 text-primary" />
        <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
          <p className="font-semibold" dir="auto">{user.firstName} {user.lastName}</p>
          <p className="text-sm text-subtle"><bdi>{user.email}</bdi></p>
        </div>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="min-w-0 rounded-2xl">
          <CardHeader><h2 className="flex items-center gap-2 text-base font-semibold"><UserRound className="size-4 text-primary" aria-hidden="true" />{t("Account details")}</h2></CardHeader>
          <CardContent>
            <ManagementForm action={updateProfileAction} label={t("Save name")}>
              {token}
              <label className="w-full text-sm">{t("First name")}<Input name="firstName" autoComplete="given-name" required maxLength={50} defaultValue={user.firstName} /></label>
              <label className="w-full text-sm">{t("Last name")}<Input name="lastName" autoComplete="family-name" required maxLength={50} defaultValue={user.lastName} /></label>
            </ManagementForm>
          </CardContent>
        </Card>
        <Card className="min-w-0 rounded-2xl">
          <CardHeader><h2 className="flex items-center gap-2 text-base font-semibold"><Camera className="size-4 text-primary" aria-hidden="true" />{t("Profile photo")}</h2></CardHeader>
          <CardContent className="space-y-4">
            <ProfileAvatarUpload csrf={csrf} />
            {avatarSrc && <ManagementForm action={removeAvatarAction} label={t("Remove photo")} compact>{token}</ManagementForm>}
          </CardContent>
        </Card>
        <Card className="min-w-0 rounded-2xl">
          <CardHeader><h2 className="flex items-center gap-2 text-base font-semibold"><LockKeyhole className="size-4 text-primary" aria-hidden="true" />{t("Change password")}</h2></CardHeader>
          <CardContent>
            <ManagementForm action={changeProfilePasswordAction} label={t("Change password")}>
              {token}
              <label className="w-full text-sm">{t("Current password")}<Input name="currentPassword" type="password" autoComplete="current-password" required maxLength={72} /></label>
              <label className="w-full text-sm">{t("New password")}<Input name="newPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={72} /></label>
              <label className="w-full text-sm">{t("Confirm new password")}<Input name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={72} /></label>
              <p className="text-xs text-subtle">{t("Use at least 8 characters, with an uppercase letter, a lowercase letter and a number.")}</p>
            </ManagementForm>
          </CardContent>
        </Card>
        <Card className="min-w-0 rounded-2xl">
          <CardHeader><h2 className="flex items-center gap-2 text-base font-semibold"><Laptop className="size-4 text-primary" aria-hidden="true" />{t("Other sessions")}</h2></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-subtle">{t("Changing your password signs out your other devices. You can also sign them out here.")}</p>
            <ManagementForm action={signOutOtherDevicesAction} label={t("Sign out other devices")}>{token}</ManagementForm>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
