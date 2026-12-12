import { cn } from "@/core/lib/cn";

import { Label } from "./label";

/**
 * Groups a control with its label, hint and error text and wires up
 * `aria-describedby` / `aria-invalid` so screen readers announce problems.
 */
export interface FieldProps {
  id: string;
  label: string;
  /** Render-prop receives the aria attributes the wrapped control needs. */
  children: (aria: {
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
    id: string;
  }) => React.ReactNode;
  error?: string;
  hint?: string;
  className?: string;
  required?: boolean;
}

export function Field({
  id,
  label,
  children,
  error,
  hint,
  className,
  required = false,
}: FieldProps) {
  const descriptionId = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-danger" aria-hidden="true"> *</span> : null}
      </Label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": descriptionId,
      })}
      {error ? (
        <p id={`${id}-error`} className="text-xs font-medium text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-subtle">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
