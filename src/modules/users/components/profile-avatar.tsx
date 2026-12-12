"use client";

import { useTranslator } from "@/core/i18n/client";
import { useState, type FormEvent } from "react";
import { Button, Input } from "@/core/ui";
import { attachAvatarAction } from "../server/profile-actions";

export function ProfileAvatarUpload({ csrf }: { csrf: string }) {
  const t = useTranslator();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending(true);
    setError("");
    setSaved(false);
    try {
      const data = new FormData(form);
      data.set("purpose", "avatar");
      const response = await fetch("/api/uploads", { method: "POST", body: data });
      const result: { uploadId?: unknown; proof?: unknown; error?: unknown } = await response.json();
      if (!response.ok || typeof result.uploadId !== "string" || typeof result.proof !== "string") {
        setError(typeof result.error === "string" ? result.error : "The image could not be uploaded.");
        return;
      }
      const attachment = new FormData();
      attachment.set("uploadId", result.uploadId);
      attachment.set("proof", result.proof);
      attachment.set("csrf", csrf);
      const update = await attachAvatarAction(attachment);
      if (!update.ok) {
        setError(update.error);
        return;
      }
      form.reset();
      setSaved(true);
    } catch {
      setError("The image could not be uploaded. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={upload} className="space-y-2">
      <label htmlFor="profile-avatar" className="text-sm">{t("Profile photo")}</label>
      <Input id="profile-avatar" name="file" type="file" accept="image/png,image/jpeg,image/webp" required disabled={pending} />
      <p className="text-xs text-subtle">{t("PNG, JPEG or WebP, up to 4 MB.")}</p>
      <Button type="submit" pending={pending} variant="outline">{t("Upload photo")}</Button>
      <noscript><p className="text-sm">{t("Enable JavaScript to upload a photo.")}</p></noscript>
      {error && <p role="alert" className="text-sm text-danger">{t(error)}</p>}
      {saved && <p role="status" className="text-sm text-success">{t("Profile photo updated.")}</p>}
    </form>
  );
}
