import { getTranslator } from "@/core/i18n/server";
import { redirect } from "next/navigation";
import { getSession } from "@/core/auth";
import { getFormToken } from "@/core/auth/form-token";
import { Avatar, Card, CardContent, CardHeader, CardTitle, Input, ManagementForm } from "@/core/ui";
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
    <section className="space-y-5">
      <h1 className="text-2xl font-bold">{t("Profile")}</h1>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("Account details")}</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <p className="break-words text-sm text-subtle">{user.email}</p>
            <ManagementForm action={updateProfileAction} label={t("Save name")}>
              {token}
              <label className="w-full text-sm">{t("First name")}<Input name="firstName" autoComplete="given-name" required maxLength={50} defaultValue={user.firstName} /></label>
              <label className="w-full text-sm">{t("Last name")}<Input name="lastName" autoComplete="family-name" required maxLength={50} defaultValue={user.lastName} /></label>
            </ManagementForm>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("Profile photo")}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Avatar size="lg" src={avatarSrc} alt={t("Your profile photo")} fallback={`${user.firstName[0] ?? ""}${user.lastName[0] ?? ""}`} />
            <ProfileAvatarUpload csrf={csrf} />
            {avatarSrc && <ManagementForm action={removeAvatarAction} label={t("Remove photo")} compact>{token}</ManagementForm>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("Change password")}</CardTitle></CardHeader>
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
        <Card>
          <CardHeader><CardTitle>{t("Other sessions")}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-subtle">{t("Changing your password signs out your other devices. You can also sign them out here.")}</p>
            <ManagementForm action={signOutOtherDevicesAction} label={t("Sign out other devices")}>{token}</ManagementForm>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
