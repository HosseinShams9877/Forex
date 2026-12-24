"use client";

import { useId, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { useTranslator } from "@/core/i18n/client";
import { Button } from "./button";
import { Input } from "./input";

type Props = { initialCover?: string | null; bodyId?: never } | { bodyId: string; initialCover?: never };

export function EditorImageField({ initialCover, bodyId }: Props) {
  const t = useTranslator();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [cover, setCover] = useState(initialCover ?? "");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const preview = /^\/api\/files\/(?:covers|avatars)\/(?!.*\.\.)[a-z0-9][a-z0-9._/-]*$/i.test(cover);

  async function upload(file?: File) {
    const picker = input.current;
    if (!file || !picker || picker.validity.customError) return;
    const body = bodyId ? document.getElementById(bodyId) : null;
    if (bodyId && !(body instanceof HTMLTextAreaElement)) return;

    setBusy(true);
    setMessage(null);
    picker.setCustomValidity(t("Wait for the image upload to finish."));
    try {
      const data = new FormData();
      data.set("purpose", "cover-image");
      data.set("file", file);
      const response = await fetch("/api/uploads", { method: "POST", body: data });
      const result = await response.json().catch(() => null);
      if (!response.ok || typeof result?.url !== "string") {
        setMessage({ text: result?.error ?? "Upload failed", error: true });
        return;
      }

      if (body instanceof HTMLTextAreaElement) {
        const markdown = `\n\n![${t("Chart or illustration")}](${result.url})\n\n`;
        body.setRangeText(markdown, body.selectionEnd, body.selectionEnd, "end");
        body.focus();
      } else {
        setCover(result.url);
      }
      setMessage({ text: bodyId ? "Image inserted. Save to keep your changes." : "Cover uploaded. Save to keep your changes." });
    } catch {
      setMessage({ text: "Upload failed", error: true });
    } finally {
      picker.value = "";
      picker.setCustomValidity("");
      setBusy(false);
    }
  }

  return (
    <div className="w-full space-y-2 text-sm">
      {!bodyId && preview && (
        // eslint-disable-next-line @next/next/no-img-element -- Uploaded images have no fixed dimensions.
        <img src={cover} alt={t("Cover image preview")} className="aspect-[21/9] max-h-56 w-full rounded-xl border border-border bg-surface-muted object-contain" />
      )}
      <div className={bodyId ? "flex items-center gap-2" : `rounded-xl border border-dashed p-3 ${dragging ? "border-primary bg-primary/10" : "border-border-strong bg-surface-muted"}`}
        onDragOver={(event) => {
          if (bodyId || !event.dataTransfer.types.includes("Files")) return;
          event.preventDefault(); setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          if (bodyId || !event.dataTransfer.types.includes("Files")) return;
          event.preventDefault(); setDragging(false); void upload(event.dataTransfer.files[0]);
        }}>
        <input ref={input} id={id} type="file" accept="image/png,image/jpeg,image/webp" aria-describedby={`${id}-formats`}
          className="peer sr-only" aria-busy={busy} onChange={(event) => void upload(event.target.files?.[0])} />
        <label htmlFor={id} className="inline-flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 font-medium text-link hover:bg-surface peer-focus-visible:outline-2 peer-focus-visible:outline-primary">
          <ImagePlus className="size-4" aria-hidden />{t(bodyId ? "Insert an image in the text" : "Upload cover image")}
        </label>
      </div>
      <p id={`${id}-formats`} className="text-xs text-subtle">{t("PNG, JPEG or WebP, up to 4 MB.")}</p>
      {busy && <p role="status">{t("Uploading image…")}</p>}
      {message && <p role={message.error ? "alert" : "status"} className={message.error ? "text-danger" : "text-success"}>{t(message.text)}</p>}
      {!bodyId && (
        <>
          {cover && <Button type="button" variant="outline" size="sm" onClick={() => { setCover(""); setMessage(null); }}>{t("Remove cover")}</Button>}
          <details>
            <summary className="cursor-pointer text-subtle">{t("Cover image path")}</summary>
            <label className="sr-only" htmlFor={`${id}-path`}>{t("Cover image path")}</label>
            <Input id={`${id}-path`} name="coverImage" value={cover} onChange={(event) => setCover(event.target.value)}
              dir="ltr" placeholder="/api/files/covers/…" maxLength={500} />
          </details>
        </>
      )}
    </div>
  );
}
