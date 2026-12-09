import type { LucideIcon } from "lucide-react";

export function Icon({ glyph: Glyph, size = 18, className }: {
  glyph: LucideIcon;
  size?: number;
  className?: string;
}) {
  return <Glyph aria-hidden="true" focusable="false" size={size} strokeWidth={1.8}
    className={className ? "ui-icon " + className : "ui-icon"} />;
}
