import { cn } from "@/core/lib/cn";

/** Loading placeholder with a subtle shimmer (see `--animate-shimmer`). */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-md bg-skeleton",
        "after:absolute after:inset-0 after:animate-shimmer after:bg-gradient-to-r after:from-transparent after:via-skeleton-highlight after:to-transparent",
        className,
      )}
      {...props}
    />
  );
}
