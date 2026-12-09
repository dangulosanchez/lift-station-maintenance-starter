import { hasPermission, type User } from "@pm/contracts";
import { adminStations } from "@pm/services";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { errorMessage } from "../../api";
import { Button, Notice, TextField } from "../../components/controls";
import { PageHeading } from "../../components/layout";
import { useApiMutation } from "../../use-api-mutation";

export function NewStationPage({ user }: { user: User }) {
  const sendMutation = useApiMutation();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState("");
  const returnTo = hasPermission(user, "stations:read") ? "/stations" : "/";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSubmitting(true);
    setProblem("");
    try {
      await sendMutation(adminStations.create({
        name: String(data.get("name") ?? ""),
        location: String(data.get("location") ?? ""),
        stationCode: String(data.get("stationCode") ?? "").trim() || undefined,
      }));
      navigate(returnTo, { replace: true, state: { notice: "Lift station added." } });
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHeading title="Add lift station" description="Use the station name and location that the field team recognizes." />
      <form className="panel form-panel" onSubmit={handleSubmit} aria-busy={submitting}>
        <Notice kind="error">{problem}</Notice>
        <TextField name="name" label="Station name" required maxLength={120} />
        <TextField name="location" label="Location" required maxLength={240} />
        <TextField name="stationCode" label="Station code (optional)" maxLength={40} />
        <div className="form-actions">
          <Button type="submit" disabled={submitting}>{submitting ? "Saving…" : "Add station"}</Button>
          <Link to={returnTo}>Cancel</Link>
        </div>
      </form>
    </>
  );
}
