import { cn } from "@/core/lib/cn";

/** Native checkbox — accessible by default and themeable via accent-color. */
export interface CheckboxProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export function Checkbox({ className, label, id, ...props }: CheckboxProps) {
  return (
    <span className="flex items-center gap-2">
      <input
        id={id}
        type="checkbox"
        className={cn(
          "size-4 cursor-pointer rounded border border-border-strong bg-input accent-primary",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
          "disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        {...props}
      />
      {label ? (
        <label htmlFor={id} className="cursor-pointer text-sm text-foreground">
          {label}
        </label>
      ) : null}
    </span>
  );
}
