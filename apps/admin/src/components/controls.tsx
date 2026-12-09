import type { LucideIcon } from "lucide-react";
import { useId } from "react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { Icon } from "./icon";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary";
  icon?: LucideIcon;
};

export function Button({ variant = "primary", className, type = "button", icon, children, ...props }: ButtonProps) {
  return (
    <button className={["button", `button--${variant}`, className].filter(Boolean).join(" ")} type={type} {...props}>
      {icon && <Icon glyph={icon} size={16} />}
      {children}
    </button>
  );
}

type FieldLabelProps = {
  label: string;
  hint?: string;
  error?: string;
};

export function TextField({ label, hint, error, ...props }: FieldLabelProps & InputHTMLAttributes<HTMLInputElement>) {
  const generatedId = useId();
  const id = props.id || generatedId;
  const description = [hint && `${id}-hint`, error && `${id}-error`, props["aria-describedby"]].filter(Boolean).join(" ");

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        {...props}
        id={id}
        aria-describedby={description || undefined}
        aria-invalid={error ? true : props["aria-invalid"]}
      />
      <FieldMessages id={id} hint={hint} error={error} />
    </div>
  );
}

export function SelectField({ label, hint, error, children, ...props }: FieldLabelProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const generatedId = useId();
  const id = props.id || generatedId;
  const description = [hint && `${id}-hint`, error && `${id}-error`, props["aria-describedby"]].filter(Boolean).join(" ");

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        {...props}
        id={id}
        aria-describedby={description || undefined}
        aria-invalid={error ? true : props["aria-invalid"]}
      >
        {children}
      </select>
      <FieldMessages id={id} hint={hint} error={error} />
    </div>
  );
}

function FieldMessages({ id, hint, error }: { id: string; hint?: string; error?: string }) {
  return (
    <>
      {hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
      {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
    </>
  );
}

export function Notice({ children, kind = "status" }: { children?: ReactNode; kind?: "status" | "error" }) {
  return (
    <div className={children ? `notice notice--${kind}` : "notice-empty"} role={kind === "error" ? "alert" : "status"} aria-atomic="true">
      {children}
    </div>
  );
}
