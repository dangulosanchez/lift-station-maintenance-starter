import { useState } from "react";
import type { FormEvent } from "react";
import { Navigate, useLocation } from "react-router";
import { errorMessage } from "../api";
import { Button, Notice, TextField } from "../components/controls";
import { Brand, Main, PageHeading } from "../components/layout";
import { useSession } from "../session";

export function SignInPage() {
  const { session, signIn } = useSession();
  const { state } = useLocation();
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState("");

  if (session.status === "active") {
    const next: unknown = state?.from;
    const destination = typeof next === "string" && /^\/(?![\/\\])/.test(next) ? next : "/";
    return <Navigate replace to={destination} />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSubmitting(true);
    setProblem("");
    try {
      await signIn(String(data.get("email") ?? ""), String(data.get("password") ?? ""));
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-shell">
      <header className="auth-brand"><Brand /></header>
      <Main className="auth-main">
        <section className="auth-panel">
          <PageHeading title="Sign in" description="Use your maintenance account to access the admin portal." />
          <form onSubmit={handleSubmit} aria-busy={submitting}>
            <Notice kind="error">{problem}</Notice>
            <TextField name="email" label="Email address" type="email" autoComplete="username" required maxLength={254} />
            <TextField name="password" label="Password" type="password" autoComplete="current-password" required maxLength={128} />
            <Button type="submit" disabled={submitting}>{submitting ? "Signing in…" : "Sign in"}</Button>
          </form>
        </section>
      </Main>
    </div>
  );
}
