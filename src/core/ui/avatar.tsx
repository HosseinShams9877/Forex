import { cn } from "@/core/lib/cn";

export interface AvatarProps {
  /** Full URL of the avatar image (modules resolve storage keys to URLs). */
  src?: string | null;
  alt: string;
  /** Space-separated initials shown when no image is available. */
  fallback: string;
  className?: string;
  size?: "sm" | "md" | "lg";
}

const sizeClasses: Record<NonNullable<AvatarProps["size"]>, string> = {
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-12 text-base",
};

export function Avatar({ src, alt, fallback, className, size = "md" }: AvatarProps) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full bg-surface-muted font-medium text-muted",
        sizeClasses[size],
        className,
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- avatars are user-provided and crop unpredictably; next/image config is deferred until a CDN is known.
        <img src={src} alt={alt} className="size-full object-cover" />
      ) : (
        <span aria-hidden="true">{fallback}</span>
      )}
    </span>
  );
}
