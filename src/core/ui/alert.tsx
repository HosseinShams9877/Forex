import { cva } from "class-variance-authority";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/core/lib/cn";

const alertConfig: Record<AlertTone, { icon: LucideIcon; iconClass: string }> = {
  info: { icon: Info, iconClass: "text-info" },
  success: { icon: CheckCircle2, iconClass: "text-success" },
  warning: { icon: AlertTriangle, iconClass: "text-warning" },
  danger: { icon: XCircle, iconClass: "text-danger" },
};

export type AlertTone = "info" | "success" | "warning" | "danger";

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: AlertTone;
}

const alertVariants = cva("flex items-start gap-3 rounded-lg border bg-surface p-4 text-sm", {
  variants: {
    tone: {
      info: "border-info",
      success: "border-success",
      warning: "border-warning",
      danger: "border-danger",
    },
  },
  defaultVariants: { tone: "info" },
});

export function Alert({ className, tone = "info", children, ...props }: AlertProps) {
  const config = alertConfig[tone];
  const Icon = config.icon;

  return (
    <div role="alert" className={cn(alertVariants({ tone }), className)} {...props}>
      <Icon className={cn("mt-0.5 size-5 shrink-0", config.iconClass)} aria-hidden="true" />
      <div className="flex flex-col gap-1 text-foreground">{children}</div>
    </div>
  );
}

export function AlertTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h5 className={cn("font-semibold leading-none", className)} {...props} />;
}

export function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <div className={cn("text-sm text-muted", className)} {...props} />;
}
