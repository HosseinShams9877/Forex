"use client";

import {
  ArrowLeft, Bold, Check, Clock, CloudUpload, ExternalLink, Film, Heading2, ImagePlus, Images, Italic, Link2,
  List, ListOrdered, Loader2, PenLine, Eye, Quote, Trash2, Video, X,
} from "lucide-react";
import Link from "next/link";
import {
  useActionState, useEffect, useId, useRef, useState,
  type ChangeEvent, type DragEvent, type KeyboardEvent, type ReactNode,
} from "react";
import { useTranslator } from "@/core/i18n/client";
import { cn } from "@/core/lib/cn";
import type { ActionResult } from "@/core/lib/result";
import { MarkdownRenderer } from "./markdown-renderer";

type Status = "DRAFT" | "IN_REVIEW" | "PUBLISHED";
type StudioAction = (state: ActionResult<unknown> | undefined, form: FormData) => Promise<ActionResult<unknown> | undefined>;

export type StudioPost = {
  id: string; title: string; titleFa: string | null; excerpt: string | null; excerptFa: string | null;
  content: string; contentFa: string | null; coverImage: string | null; videoUrl: string | null;
  status: Status; sectionId: string; sectionName: string; updatedAt: string; publicHref: string | null;
};

type Props = {
  action: StudioAction;
  backHref: string;
  typeLabel: string;
  statuses: Status[];
  news: boolean;
  databaseMedia: boolean;
  sections: { id: string; name: string }[];
  post: StudioPost | null;
  /** Server-rendered secondary actions (delete draft, …). */
  children?: ReactNode;
};

type UploadResult = { ok: true; url: string } | { ok: false; error: string };

const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp";
const VIDEO_ACCEPT = "video/mp4,video/webm";
const MEDIA_IN_BODY = /!\[[^\]]*\]\((\/api\/files\/covers\/[a-z0-9._/-]+)\)/gi;

/** XHR rather than fetch: upload progress is the whole point of the progress bar. */
function uploadFile(file: File, purpose: "cover-image" | "post-video", onProgress: (ratio: number) => void) {
  return new Promise<UploadResult>((resolve) => {
    const data = new FormData();
    data.set("purpose", purpose);
    data.set("file", file);
    const request = new XMLHttpRequest();
    request.open("POST", purpose === "post-video" ? "/api/uploads?purpose=post-video" : "/api/uploads");
    request.responseType = "json";
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    request.onload = () => {
      const body = request.response as { url?: unknown; error?: unknown } | null;
      if (request.status >= 200 && request.status < 300 && typeof body?.url === "string") resolve({ ok: true, url: body.url });
      else resolve({ ok: false, error: typeof body?.error === "string" ? body.error : "Upload failed" });
    };
    request.onerror = () => resolve({ ok: false, error: "Upload failed" });
    request.send(data);
  });
}

async function uploadVideo(file: File, onProgress: (ratio: number) => void): Promise<UploadResult> {
  const extension = file.name.split(".").at(-1)?.toLowerCase();
  const details = { extension, size: file.size };
  const call = async (values: object) => {
    const response = await fetch("/api/uploads/video", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...details, ...values }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : "Upload failed");
    return payload;
  };
  try {
    const ticket = await call({ step: "prepare" });
    if (ticket.mode === "local") return uploadFile(file, "post-video", onProgress);
    await new Promise<void>((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open("PUT", ticket.url);
      request.setRequestHeader("Content-Type", ticket.mime);
      request.setRequestHeader("If-None-Match", "*");
      request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
      request.onload = () => request.status >= 200 && request.status < 300 ? resolve() : reject(new Error("Upload failed"));
      request.onerror = () => reject(new Error("Upload failed"));
      request.send(file);
    });
    const result = await call({ step: "finish", id: ticket.id, proof: ticket.proof });
    return { ok: true, url: result.url };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Upload failed" };
  }
}

function words(text: string) {
  return text.replace(/!\[[^\]]*\]\([^)]*\)/g, " ").split(/\s+/).filter(Boolean).length;
}

export function PostStudio({ action, backHref, typeLabel, sections, post, statuses, news, databaseMedia, children }: Props) {
  const t = useTranslator();
  const formRef = useRef<HTMLFormElement>(null);
  const formId = useId();
  const [localError, setLocalError] = useState<string | null>(null);
  const [state, submit, pending] = useActionState(action, undefined);

  const [title, setTitle] = useState(post?.title ?? "");
  const [excerpt, setExcerpt] = useState(post?.excerpt ?? "");
  const [content, setContent] = useState(post?.content ?? "");
  const [titleFa, setTitleFa] = useState(post?.titleFa ?? "");
  const [excerptFa, setExcerptFa] = useState(post?.excerptFa ?? "");
  const [contentFa, setContentFa] = useState(post?.contentFa ?? "");
  const [sectionId, setSectionId] = useState(post?.sectionId ?? sections[0]?.id ?? "");
  const [cover, setCover] = useState(post?.coverImage ?? "");
  const [video, setVideo] = useState(post?.videoUrl ?? "");
  const [status, setStatus] = useState<Status>(post?.status ?? "DRAFT");
  const [language, setLanguage] = useState<"main" | "fa">("main");
  const [dirty, setDirty] = useState(false);
  const [uploading, setUploading] = useState(0);

  const touch = <T,>(setter: (value: T) => void) => (value: T) => { setter(value); setDirty(true); setLocalError(null); };

  // A successful save makes the copy on screen the saved copy.
  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    if (state?.ok) setDirty(false);
  }

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    const save = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        formRef.current?.requestSubmit();
      }
    };
    window.addEventListener("keydown", save);
    return () => window.removeEventListener("keydown", save);
  }, []);

  const trackUpload = async <R,>(work: Promise<R>) => {
    setUploading((count) => count + 1);
    try { return await work; } finally { setUploading((count) => count - 1); }
  };

  const gallery = Array.from(new Set([...`${content}\n${contentFa}`.matchAll(MEDIA_IN_BODY)].map((match) => match[1]!)));
  const bodyWords = words(language === "main" ? content : contentFa);
  const blocked = pending || uploading > 0;
  const submitLabel = status === "IN_REVIEW" ? "Send for review" : status === "DRAFT" ? "Save draft"
    : post?.status === "PUBLISHED" ? "Update" : news ? "Approve and publish" : "Publish";

  return (
    <div className="w-full min-w-0">
      <form ref={formRef} id={formId} action={submit} className="hidden" onSubmit={(event) => {
        if (blocked) { event.preventDefault(); return; }
        const missing = !title.trim() ? "Add a title before saving." : !content.trim() ? "Write the body before saving." : null;
        setLocalError(missing);
        if (missing) { event.preventDefault(); setLanguage("main"); }
      }}>
      {post && <input type="hidden" name="expectedUpdatedAt" value={post.updatedAt} />}
      <input type="hidden" name="title" value={title} />
      <input type="hidden" name="excerpt" value={excerpt} />
      <input type="hidden" name="content" value={content} />
      <input type="hidden" name="titleFa" value={titleFa} />
      <input type="hidden" name="excerptFa" value={excerptFa} />
      <input type="hidden" name="contentFa" value={contentFa} />
      <input type="hidden" name="sectionId" value={sectionId} />
      <input type="hidden" name="coverImage" value={cover} />
      <input type="hidden" name="videoUrl" value={video} />
      <input type="hidden" name="status" value={status} />
      </form>

      {/* ── Top bar ─────────────────────────────────────────── */}
      <div className="sticky top-0 z-20 -mx-4 mb-6 border-b border-border/70 bg-background/80 px-4 py-3 backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-3">
          <Link href={backHref} className="inline-flex size-9 items-center justify-center rounded-full text-muted transition hover:bg-surface-muted hover:text-foreground" aria-label={`${t("Back to")} ${typeLabel}`}>
            <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-subtle">{typeLabel} · {t("Studio")}</p>
            <h1 className="truncate text-sm font-semibold">{title.trim() || t(post ? "Edit post" : "New post")}</h1>
          </div>
          <SaveState pending={pending} uploading={uploading > 0} dirty={dirty} state={localError ? { ok: false, error: localError } : state} />
          {post?.publicHref && post.status === "PUBLISHED" && (
            <Link href={post.publicHref} target="_blank" className="hidden h-9 items-center gap-1.5 rounded-full px-3 text-sm text-muted transition hover:bg-surface-muted hover:text-foreground sm:inline-flex">
              <ExternalLink className="size-3.5" aria-hidden />{t("View")}
            </Link>
          )}
          <button type="submit" form={formId} disabled={blocked} className="inline-flex h-9 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-background shadow-sm transition hover:opacity-90 active:scale-[0.98] disabled:opacity-50">
            {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
            {t(submitLabel)}
          </button>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] xl:gap-10">
        {/* ── Canvas ─────────────────────────────────────────── */}
        <div className="min-w-0 space-y-6">
          <CoverDrop cover={cover} onChange={touch(setCover)} track={trackUpload} />

          <div className="flex w-fit items-center gap-1 rounded-full border border-border bg-surface p-1 text-sm" role="tablist" aria-label={t("Language")}>
            {([["main", t("Primary")], ["fa", t("Persian translation")]] as const).map(([value, label]) => (
              <button key={value} type="button" role="tab" aria-selected={language === value} onClick={() => setLanguage(value)}
                className={cn("rounded-full px-4 py-1.5 font-medium transition", language === value ? "bg-foreground text-background shadow-sm" : "text-muted hover:text-foreground")}>
                {label}
              </button>
            ))}
          </div>

          <div className="space-y-6" hidden={language !== "main"} dir="auto">
            <Headline title={title} excerpt={excerpt} onTitle={touch(setTitle)} onExcerpt={touch(setExcerpt)}
              titlePlaceholder={t(news ? "News title" : "Post title")} excerptPlaceholder={t("A one-line summary readers see in lists…")} />
            <MarkdownEditor value={content} onChange={touch(setContent)} track={trackUpload} dir="auto" />
          </div>
          <div className="space-y-6" hidden={language !== "fa"} dir="rtl" lang="fa">
            <Headline title={titleFa} excerpt={excerptFa} onTitle={touch(setTitleFa)} onExcerpt={touch(setExcerptFa)}
              titlePlaceholder={t("Persian title")} excerptPlaceholder={t("A one-line summary readers see in lists…")} />
            <MarkdownEditor value={contentFa} onChange={touch(setContentFa)} track={trackUpload} dir="rtl" />
          </div>
        </div>

        {/* ── Inspector ──────────────────────────────────────── */}
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Panel title={t("Publishing")}>
            <label className="block space-y-1 text-sm">
              <span className="text-xs font-medium text-subtle">{t("Status")}</span>
              <select value={status} onChange={(event) => touch(setStatus)(event.target.value as Status)}
                className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-foreground">
                {statuses.map((value) => <option key={value} value={value}>{t(value === "DRAFT" ? "Draft" : value === "PUBLISHED" ? "Published" : "In review")}</option>)}
              </select>
            </label>
            {news && <p className="mt-2 text-xs text-subtle">{t("News appears on the site after administrator approval.")}</p>}
            <div className="mt-4 space-y-2">
              <p className="text-xs font-medium text-subtle">{t("Section")}</p>
              {post ? (
                <p className="text-sm font-medium">{post.sectionName}</p>
              ) : (
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("Section")}>
                  {sections.map((section) => (
                    <button key={section.id} type="button" role="radio" aria-checked={sectionId === section.id} onClick={() => touch(setSectionId)(section.id)}
                      className={cn("rounded-full border px-3 py-1 text-xs font-medium transition",
                        sectionId === section.id ? "border-foreground bg-foreground text-background" : "border-border text-muted hover:border-border-strong hover:text-foreground")}>
                      {section.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-xs">
              <div><dt className="text-subtle">{t("Words")}</dt><dd className="mt-0.5 text-sm font-semibold tabular-nums">{bodyWords.toLocaleString(t.intl)}</dd></div>
              <div><dt className="text-subtle">{t("Reading time")}</dt><dd className="mt-0.5 flex items-center gap-1 text-sm font-semibold tabular-nums"><Clock className="size-3.5 text-subtle" aria-hidden />{Math.max(1, Math.round(bodyWords / 220)).toLocaleString(t.intl)} {t("min")}</dd></div>
            </dl>
          </Panel>

          <VideoPanel video={video} onChange={touch(setVideo)} track={trackUpload} databaseMedia={databaseMedia} />

          {gallery.length > 0 && (
            <Panel title={t("Images in this post")} icon={<Images className="size-3.5" aria-hidden />}>
              <ul className="grid grid-cols-3 gap-2">
                {gallery.map((src) => (
                  <li key={src}>
                    <button type="button" onClick={() => touch(setCover)(src)} title={t("Use as cover")}
                      className={cn("group relative block aspect-square w-full overflow-hidden rounded-lg border transition", cover === src ? "border-foreground ring-2 ring-foreground/20" : "border-border hover:border-border-strong")}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- Uploaded images have no fixed dimensions. */}
                      <img src={src} alt="" className="size-full object-cover transition duration-300 group-hover:scale-105" />
                      {cover === src && <span className="absolute end-1 top-1 rounded-full bg-foreground p-0.5 text-background"><Check className="size-3" aria-hidden /></span>}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-subtle">{t("Click an image to make it the cover.")}</p>
            </Panel>
          )}

          {children}

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-subtle">
            <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-sans">Ctrl</kbd>+<kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-sans">S</kbd>
            <span>{t("to save")}</span>
          </p>
        </aside>
      </div>
    </div>
  );
}

function SaveState({ pending, uploading, dirty, state }: { pending: boolean; uploading: boolean; dirty: boolean; state: ActionResult<unknown> | undefined }) {
  const t = useTranslator();
  let tone = "text-subtle";
  let text: string | null = null;
  if (pending) text = t("Saving…");
  else if (uploading) text = t("Uploading…");
  else if (state && !state.ok) { tone = "text-danger"; text = t(state.error); }
  else if (dirty) { tone = "text-warning"; text = t("Unsaved changes"); }
  else if (state?.ok) { tone = "text-success"; text = t("Saved."); }
  if (!text) return null;
  return (
    <p role={state && !state.ok ? "alert" : "status"} className={cn("order-last flex w-full items-center gap-1.5 text-xs font-medium sm:order-none sm:w-auto sm:max-w-xs", tone)}>
      <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden />{text}
    </p>
  );
}

function Panel({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-[0_1px_2px_rgb(0_0_0/0.03)]">
      <h2 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-subtle">{icon}{title}</h2>
      {children}
    </section>
  );
}

function AutoTextarea({ className, value, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${node.scrollHeight}px`;
  }, [value]);
  return <textarea ref={ref} rows={1} value={value} className={cn("w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-subtle/60", className)} {...props} />;
}

function Headline({ title, excerpt, onTitle, onExcerpt, titlePlaceholder, excerptPlaceholder }: {
  title: string; excerpt: string; onTitle: (value: string) => void; onExcerpt: (value: string) => void;
  titlePlaceholder: string; excerptPlaceholder: string;
}) {
  const t = useTranslator();
  return (
    <div className="space-y-2">
      <AutoTextarea aria-label={t("Title")} value={title} maxLength={120} placeholder={titlePlaceholder}
        onChange={(event) => onTitle(event.target.value.replace(/\n/g, ""))}
        className="text-3xl font-bold leading-tight tracking-tight md:text-4xl" />
      <AutoTextarea aria-label={t("Excerpt")} value={excerpt} maxLength={300} placeholder={excerptPlaceholder}
        onChange={(event) => onExcerpt(event.target.value)} className="text-lg leading-relaxed text-muted" />
    </div>
  );
}

/* ── Cover ─────────────────────────────────────────────────────────── */

function CoverDrop({ cover, onChange, track }: { cover: string; onChange: (url: string) => void; track: <R>(work: Promise<R>) => Promise<R> }) {
  const t = useTranslator();
  const inputId = useId();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  async function handle(file: File | undefined) {
    if (!file) return;
    setError(null);
    setProgress(0);
    const result = await track(uploadFile(file, "cover-image", setProgress));
    setProgress(null);
    if (result.ok) onChange(result.url);
    else setError(t(result.error));
  }

  const drop = (event: DragEvent) => { event.preventDefault(); setOver(false); void handle(event.dataTransfer.files[0]); };

  return (
    <div>
      <div onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
        className={cn("group relative overflow-hidden rounded-2xl border transition",
          cover ? "border-border" : "border-dashed border-border-strong bg-surface/60",
          over && "border-foreground bg-surface-muted")}>
        {cover ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- Uploaded images have no fixed dimensions. */}
            <img src={cover} alt={t("Cover image preview")} className="aspect-[21/9] w-full object-cover" />
            <div className="absolute inset-0 flex items-end justify-end gap-2 bg-gradient-to-t from-black/50 via-transparent p-3 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
              <label htmlFor={inputId} className="cursor-pointer rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium text-black backdrop-blur hover:bg-white">{t("Replace")}</label>
              <button type="button" onClick={() => onChange("")} className="rounded-full bg-white/90 p-1.5 text-black backdrop-blur hover:bg-white" aria-label={t("Remove cover")}><X className="size-3.5" aria-hidden /></button>
            </div>
          </>
        ) : (
          <label htmlFor={inputId} className="flex aspect-[21/9] cursor-pointer flex-col items-center justify-center gap-2 text-center">
            <span className="flex size-11 items-center justify-center rounded-full border border-border bg-surface text-muted shadow-sm transition group-hover:scale-105 group-hover:text-foreground">
              <ImagePlus className="size-5" aria-hidden />
            </span>
            <span className="text-sm font-medium">{t("Add a cover image")}</span>
            <span className="text-xs text-subtle">{t("Drag & drop or click — PNG, JPEG or WebP, up to 4 MB.")}</span>
          </label>
        )}
        {progress !== null && <ProgressBar value={progress} />}
        <input id={inputId} type="file" accept={IMAGE_ACCEPT} className="sr-only"
          onChange={(event: ChangeEvent<HTMLInputElement>) => { void handle(event.target.files?.[0]); event.target.value = ""; }} />
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div className="absolute inset-x-0 bottom-0 h-1 bg-black/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <div className="h-full bg-foreground transition-[width] duration-200" style={{ width: `${Math.max(4, value * 100)}%` }} />
    </div>
  );
}

/* ── Video ─────────────────────────────────────────────────────────── */

function VideoPanel({ video, onChange, track, databaseMedia }: {
  video: string;
  onChange: (url: string) => void;
  track: <R>(work: Promise<R>) => Promise<R>;
  databaseMedia: boolean;
}) {
  const t = useTranslator();
  const inputId = useId();
  const hosted = video.startsWith("/api/files/videos/");
  const [mode, setMode] = useState<"upload" | "link">(video && !hosted ? "link" : "upload");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  async function handle(file: File | undefined) {
    if (!file) return;
    setError(null);
    setProgress(0);
    const result = await track(uploadVideo(file, setProgress));
    setProgress(null);
    if (result.ok) onChange(result.url);
    else setError(t(result.error));
  }

  return (
    <Panel title={t("Video")} icon={<Film className="size-3.5" aria-hidden />}>
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-surface-muted p-1 text-xs">
        {(["upload", "link"] as const).map((value) => (
          <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)}
            className={cn("flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition", mode === value ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground")}>
            {value === "upload" ? <CloudUpload className="size-3.5" aria-hidden /> : <Link2 className="size-3.5" aria-hidden />}
            {t(value === "upload" ? "Upload" : "Link")}
          </button>
        ))}
      </div>

      {mode === "upload" ? (
        hosted ? (
          <div className="space-y-2">
            <video src={video} controls preload="metadata" playsInline className="aspect-video w-full rounded-xl bg-black" />
            <button type="button" onClick={() => onChange("")} className="inline-flex items-center gap-1.5 text-xs font-medium text-danger hover:underline">
              <Trash2 className="size-3.5" aria-hidden />{t("Remove video")}
            </button>
          </div>
        ) : (
          <label htmlFor={inputId} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(event) => { event.preventDefault(); setOver(false); void handle(event.dataTransfer.files[0]); }}
            className={cn("relative flex cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-dashed border-border-strong px-3 py-7 text-center transition hover:bg-surface-muted",
              over && "border-foreground bg-surface-muted")}>
            {progress !== null ? (
              <>
                <Loader2 className="size-5 animate-spin text-muted" aria-hidden />
                <span className="text-xs font-medium tabular-nums">{t("Uploading…")} {progress.toLocaleString(t.intl, { style: "percent" })}</span>
                <ProgressBar value={progress} />
              </>
            ) : (
              <>
                <Video className="size-5 text-muted" aria-hidden />
                <span className="text-xs font-medium">{t("Drop a video or click to upload")}</span>
                <span className="text-[11px] text-subtle">{t(databaseMedia ? "MP4 or WebM, up to 4 MB." : "MP4 or WebM, up to 200 MB.")}</span>
              </>
            )}
            <input id={inputId} type="file" accept={VIDEO_ACCEPT} className="sr-only" disabled={progress !== null}
              onChange={(event) => { void handle(event.target.files?.[0]); event.target.value = ""; }} />
          </label>
        )
      ) : (
        <input type="url" dir="ltr" inputMode="url" placeholder="https://youtube.com/…" value={hosted ? "" : video} maxLength={500}
          onChange={(event) => onChange(event.target.value.trim())} aria-label={t("Video URL")}
          className="h-9 w-full rounded-lg border border-border bg-input px-3 text-sm outline-none transition placeholder:text-subtle/70 focus:border-border-strong focus:ring-2 focus:ring-ring/30" />
      )}
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
    </Panel>
  );
}

/* ── Markdown editor ───────────────────────────────────────────────── */

type Wrap = { before: string; after?: string; placeholder: string; line?: boolean };

function MarkdownEditor({ value, onChange, track, dir }: {
  value: string; onChange: (value: string) => void; track: <R>(work: Promise<R>) => Promise<R>; dir: "auto" | "rtl";
}) {
  const t = useTranslator();
  // Callback-ref state (not useRef) so toolbar handlers may read the node.
  const [node, setNode] = useState<HTMLTextAreaElement | null>(null);
  const fileId = useId();
  const [preview, setPreview] = useState(false);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  function apply(next: string, selectionStart: number, selectionEnd = selectionStart) {
    onChange(next);
    requestAnimationFrame(() => {
      if (!node) return;
      node.focus();
      node.setSelectionRange(selectionStart, selectionEnd);
    });
  }

  function wrap({ before, after = "", placeholder, line }: Wrap) {
    if (!node) return;
    const start = node.selectionStart;
    const end = node.selectionEnd;
    const selected = value.slice(start, end) || placeholder;
    const prefix = line && start > 0 && value[start - 1] !== "\n" ? "\n" : "";
    const inserted = `${prefix}${before}${selected}${after}`;
    const next = value.slice(0, start) + inserted + value.slice(end);
    const from = start + prefix.length + before.length;
    apply(next, from, from + selected.length);
  }

  function insertAtCursor(text: string) {
    const at = node ? node.selectionEnd : value.length;
    const next = value.slice(0, at) + text + value.slice(at);
    apply(next, at + text.length);
  }

  async function uploadImages(files: File[]) {
    const images = files.filter((file) => file.type.startsWith("image/"));
    if (images.length === 0) return;
    setError(null);
    for (const file of images) {
      setBusy(0);
      const result = await track(uploadFile(file, "cover-image", setBusy));
      if (result.ok) insertAtCursor(`\n\n![${t("Chart or illustration")}](${result.url})\n\n`);
      else setError(t(result.error));
    }
    setBusy(null);
  }

  function shortcuts(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === "b") { event.preventDefault(); wrap({ before: "**", after: "**", placeholder: t("bold text") }); }
    if (key === "i") { event.preventDefault(); wrap({ before: "_", after: "_", placeholder: t("italic text") }); }
    if (key === "k") { event.preventDefault(); wrap({ before: "[", after: "](https://)", placeholder: t("link text") }); }
  }

  const tools: { label: string; icon: ReactNode; wrap: Wrap }[] = [
    { label: t("Heading"), icon: <Heading2 className="size-4" />, wrap: { before: "## ", placeholder: t("Heading"), line: true } },
    { label: t("Bold"), icon: <Bold className="size-4" />, wrap: { before: "**", after: "**", placeholder: t("bold text") } },
    { label: t("Italic"), icon: <Italic className="size-4" />, wrap: { before: "_", after: "_", placeholder: t("italic text") } },
    { label: t("Quote"), icon: <Quote className="size-4" />, wrap: { before: "> ", placeholder: t("Quote"), line: true } },
    { label: t("Bulleted list"), icon: <List className="size-4" />, wrap: { before: "- ", placeholder: t("List item"), line: true } },
    { label: t("Numbered list"), icon: <ListOrdered className="size-4" />, wrap: { before: "1. ", placeholder: t("List item"), line: true } },
    { label: t("Link"), icon: <Link2 className="size-4" />, wrap: { before: "[", after: "](https://)", placeholder: t("link text") } },
  ];

  return (
    <div onDragOver={(event) => { if (!preview) { event.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={(event) => { if (preview) return; event.preventDefault(); setOver(false); void uploadImages(Array.from(event.dataTransfer.files)); }}
      className={cn("relative overflow-hidden rounded-2xl border bg-surface transition focus-within:border-border-strong focus-within:shadow-[0_0_0_4px_rgb(0_0_0/0.03)]",
        over ? "border-foreground" : "border-border")}>
      <div className="flex items-center gap-0.5 border-b border-border px-2 py-1.5" dir="ltr">
        {!preview && tools.map((tool) => (
          <button key={tool.label} type="button" title={tool.label} aria-label={tool.label} onClick={() => wrap(tool.wrap)}
            className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-foreground">
            {tool.icon}
          </button>
        ))}
        {!preview && (
          <>
            <span className="mx-1 h-5 w-px bg-border" aria-hidden />
            <label htmlFor={fileId} title={t("Insert image")} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted transition hover:bg-surface-muted hover:text-foreground">
              {busy !== null ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
              <span className="hidden sm:inline">{busy !== null ? busy.toLocaleString(t.intl, { style: "percent" }) : t("Image")}</span>
            </label>
            <input id={fileId} type="file" accept={IMAGE_ACCEPT} multiple className="sr-only"
              onChange={(event) => { void uploadImages(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
          </>
        )}
        <div className="ms-auto flex items-center gap-0.5 rounded-lg bg-surface-muted p-0.5 text-xs">
          {([[false, t("Write"), <PenLine key="w" className="size-3.5" aria-hidden />], [true, t("Preview"), <Eye key="p" className="size-3.5" aria-hidden />]] as const).map(([value, label, icon]) => (
            <button key={label} type="button" aria-pressed={preview === value} onClick={() => setPreview(value)}
              className={cn("flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition", preview === value ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground")}>
              {icon}{label}
            </button>
          ))}
        </div>
      </div>

      {preview ? (
        <div className="min-h-[28rem] px-6 py-5" dir={dir}>
          {value.trim() ? <MarkdownRenderer content={value} /> : <p className="text-sm text-subtle">{t("Nothing to preview yet.")}</p>}
        </div>
      ) : (
        <textarea ref={setNode} value={value} dir={dir} maxLength={50000} onKeyDown={shortcuts}
          onChange={(event) => onChange(event.target.value)}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.files);
            if (files.some((file) => file.type.startsWith("image/"))) { event.preventDefault(); void uploadImages(files); }
          }}
          aria-label={t("Body (Markdown)")}
          placeholder={t("Write your analysis… Markdown is supported. Drop or paste chart images straight in here.")}
          className="block min-h-[28rem] w-full resize-y bg-transparent px-6 py-5 text-[15px] leading-7 outline-none placeholder:text-subtle/60" />
      )}

      {over && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-surface/85 backdrop-blur-sm">
          <p className="flex items-center gap-2 text-sm font-medium"><ImagePlus className="size-4" aria-hidden />{t("Drop images to insert them")}</p>
        </div>
      )}
      {error && <p role="alert" className="border-t border-border px-4 py-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
