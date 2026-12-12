"use client";

import { useTranslator } from "@/core/i18n/client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, Input } from "@/core/ui";
import { attachManagedCourseFile } from "../server/admin-actions";

function relayZip(file: File, onProgress: (percent: number | null) => void) {
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    xhr.responseType = "json";
    xhr.upload.addEventListener("progress", (event) => {
      onProgress(event.lengthComputable ? Math.round(100 * event.loaded / event.total) : null);
    });
    xhr.addEventListener("load", () => {
      const payload: { uploadId?: unknown; error?: unknown } | null = xhr.response;
      if (xhr.status >= 200 && xhr.status < 300 && typeof payload?.uploadId === "string") resolve(payload.uploadId);
      else reject(new Error(typeof payload?.error === "string" ? payload.error : "Upload failed. Try again."));
    });
    xhr.addEventListener("error", () => reject(new Error("Connection interrupted during the upload.")));
    const data = new FormData();
    data.set("purpose", "course-file");
    data.set("file", file);
    xhr.send(data);
  });
}

type StagedZip = { uploadId: string; proof?: string };

async function sendZip(file: File, onProgress: (percent: number | null) => void): Promise<StagedZip> {
  const prepared = await fetch("/api/uploads/course", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename: file.name, size: file.size }),
  });
  const data: { mode?: unknown; uploadId?: unknown; proof?: unknown; url?: unknown; error?: unknown } = await prepared.json();
  if (!prepared.ok) throw new Error(typeof data.error === "string" ? data.error : "Upload failed. Try again.");
  if (data.mode === "proxy") return { uploadId: await relayZip(file, onProgress) };
  if (data.mode !== "direct" || typeof data.url !== "string" || typeof data.uploadId !== "string" || typeof data.proof !== "string") {
    throw new Error("Upload failed. Try again.");
  }
  const { url, uploadId, proof } = data;
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("If-None-Match", "*");
    xhr.setRequestHeader("Content-Type", "application/zip");
    xhr.upload.onprogress = (event) => onProgress(event.lengthComputable ? Math.round(100 * event.loaded / event.total) : null);
    xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("Upload failed. Try again."));
    xhr.onerror = () => reject(new Error("Connection interrupted during the upload."));
    xhr.send(file);
  });
  return { uploadId, proof };
}

export function CourseUpload({ courseId }: { courseId: string }) {
  const t = useTranslator();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [staged, setStaged] = useState<StagedZip | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0) {
      setFeedback({ ok: false, text: "Choose a ZIP file." });
      return;
    }
    setPending(true);
    setFeedback(null);
    try {
      const upload = staged ?? await sendZip(file, setProgress);
      setStaged(upload);
      const attachment = new FormData();
      attachment.set("courseId", courseId);
      attachment.set("uploadId", upload.uploadId);
      if (upload.proof) attachment.set("uploadProof", upload.proof);
      attachment.set("title", String(data.get("title") ?? ""));
      const result = await attachManagedCourseFile(attachment);
      if (!result.ok) {
        setFeedback({ ok: false, text: result.error });
        return;
      }
      form.reset();
      setStaged(null);
      setFeedback({ ok: true, text: "Course file added." });
      router.refresh();
    } catch (error) {
      setFeedback({ ok: false, text: error instanceof Error ? error.message : "Upload failed. Try again." });
    } finally {
      setPending(false);
      setProgress(null);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <fieldset disabled={pending} className="flex flex-wrap items-end gap-3">
        <label className="text-sm">{t("File title")}<Input name="title" maxLength={160} required /></label>
        <label className="text-sm">{t("ZIP file")}<Input type="file" name="file" required accept=".zip,application/zip" onChange={() => setStaged(null)} />
        </label>
        <Button type="submit" pending={pending}>{staged && !pending ? t("Retry attachment") : t("Upload and attach")}</Button>
      </fieldset>
      <noscript>{t("Enable JavaScript to upload a ZIP file.")}</noscript>
      {pending && (
        <div className="space-y-1">
          <p role="status" className="text-sm text-subtle">{progress === 100 || staged ? t("Attaching file…") : t("Uploading ZIP…")}</p>
          <progress aria-label={t("ZIP upload progress")} className="w-full" max={100} value={progress ?? undefined} />
        </div>
      )}
      {feedback && (
        <p role={feedback.ok ? "status" : "alert"} className={feedback.ok ? "text-sm text-success" : "text-sm text-danger"}>
          {t(feedback.text)}
        </p>
      )}
    </form>
  );
}
