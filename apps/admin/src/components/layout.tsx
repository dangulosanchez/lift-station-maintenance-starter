import { ROLE_LABELS } from "@pm/contracts";
import type { User } from "@pm/contracts";
import { LogOut, UserRound, Waves } from "lucide-react";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { useLocation } from "react-router";
import { Button } from "./controls";
import { Icon } from "./icon";

export function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark"><Icon glyph={Waves} size={20} /></span>
      <span className="brand-name">
        <span>Lift Stations PM</span>
        <span>Administration</span>
      </span>
    </span>
  );
}

export function AccountControl({ user, signingOut, onSignOut }: {
  user: User;
  signingOut: boolean;
  onSignOut: () => void;
}) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);

  useEffect(() => {
    function closeOnOutsidePointer(event: PointerEvent) {
      const account = disclosure.current;
      if (account?.open && event.target instanceof Node && !account.contains(event.target)) {
        account.open = false;
      }
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, []);

  return (
    <details
      className="account-control"
      ref={disclosure}
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) {
          event.currentTarget.open = false;
        }
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.currentTarget.open = false;
        summary.current?.focus();
      }}
    >
      <summary ref={summary} className="account-summary"><Icon glyph={UserRound} size={16} /> Account</summary>
      <div className="account-popover">
        <p className="account-name">{user.name}</p>
        <p className="account-detail">{user.email}</p>
        <p className="account-detail">{ROLE_LABELS[user.role]}</p>
        <Button variant="secondary" icon={LogOut} onClick={onSignOut} disabled={signingOut}>
          {signingOut ? "Signing out…" : "Sign out"}
        </Button>
      </div>
    </details>
  );
}

export function Main({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={className} id="main-content" tabIndex={-1}>{children}</main>;
}

export function SkipLink() {
  return <a className="skip-link" href="#main-content">Skip to main content</a>;
}

export function PageHeading({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    document.title = `${title} | Lift Stations PM Admin`;
    heading.current?.focus();
  }, [pathname, title]);

  return (
    <header className="page-heading">
      <div>
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions}
    </header>
  );
}
