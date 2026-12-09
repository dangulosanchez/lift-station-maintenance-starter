import { hasPermission } from "@pm/contracts";
import type { User } from "@pm/contracts";
import { adminRoutes, adminStations } from "@pm/services";
import { ArrowLeft } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { Icon } from "../../components/icon";
import { PageHeading } from "../../components/layout";
import { ResourceState } from "../../components/resource-state";
import { useResource } from "../../use-resource";
import { RouteForm } from "./route-form";

export function NewRoutePage({ user }: { user: User }) {
  const [params] = useSearchParams();
  const stationId = params.get("station");
  const copyId = hasPermission(user, "routes:read") ? params.get("copy") : null;
  const source = useResource(copyId ? adminRoutes.detail(copyId) : null);
  const template = source.resource.status === "ready" ? source.resource.data.route : undefined;
  const stations = useResource(adminStations.list);
  const assignees = useResource(adminRoutes.assignees);

  return (
    <>
      <Link className="back-link" to={template ? "/routes/" + template.id : hasPermission(user, "routes:read") ? "/routes" : "/"}>
        <Icon glyph={ArrowLeft} size={16} />Back to {template ? "source route" : hasPermission(user, "routes:read") ? "routes" : "overview"}
      </Link>
      <PageHeading title={copyId ? "Copy route" : "Create route"} description={template
        ? "Choose a new date and check the copied stops before assigning this route."
        : "Choose a date and technician, and put the stops in visiting order."} />
      {copyId && source.resource.status === "loading" && <ResourceState loading="Loading route to copy…" retry={source.retry} />}
      {copyId && source.resource.status === "failed" && <ResourceState error={source.resource.message} retry={source.retry} />}
      {stations.resource.status === "loading" && <ResourceState loading="Loading stations…" retry={stations.retry} />}
      {stations.resource.status === "failed" && <ResourceState error={stations.resource.message} retry={stations.retry} />}
      {assignees.resource.status === "loading" && <ResourceState loading="Loading eligible technicians…" retry={assignees.retry} />}
      {assignees.resource.status === "failed" && <ResourceState error={assignees.resource.message} retry={assignees.retry} />}
      {stations.resource.status === "ready" && assignees.resource.status === "ready" && (!copyId || template) && (
        stations.resource.data.stations.length && assignees.resource.data.assignees.length ? (
          <RouteForm key={template?.id ?? stationId ?? "new"} user={user} stations={stations.resource.data.stations}
            assignees={assignees.resource.data.assignees} template={template} returnStation={stations.resource.data.stations.find(({ id }) => id === stationId)} />
        ) : <p className="panel">A route needs at least one lift station and one active technician with field access.</p>
      )}
    </>
  );
}
