import type { User } from "@pm/contracts";
import { adminRoutes, adminStations } from "@pm/services";
import { ArrowLeft } from "lucide-react";
import { Link, useParams } from "react-router";
import { Icon } from "../../components/icon";
import { PageHeading } from "../../components/layout";
import { ResourceState } from "../../components/resource-state";
import { useResource } from "../../use-resource";
import { RouteForm } from "./route-form";

export function EditRoutePage({ user }: { user: User }) {
  const { id } = useParams();
  const route = useResource(id ? adminRoutes.detail(id) : null);
  const stations = useResource(adminStations.list);
  const assignees = useResource(adminRoutes.assignees);
  const ready = route.resource.status === "ready" ? route.resource.data.route : undefined;
  return (
    <>
      <Link className="back-link" to={"/routes/" + id}><Icon glyph={ArrowLeft} size={16} />Back to route</Link>
      <PageHeading title={ready ? "Edit " + ready.name : "Edit route"} />
      {route.resource.status === "loading" && <ResourceState loading="Loading assignment…" retry={route.retry} />}
      {route.resource.status === "failed" && <ResourceState error={route.resource.message} retry={route.retry} />}
      {stations.resource.status === "loading" && <ResourceState loading="Loading stations…" retry={stations.retry} />}
      {stations.resource.status === "failed" && <ResourceState error={stations.resource.message} retry={stations.retry} />}
      {assignees.resource.status === "loading" && <ResourceState loading="Loading eligible technicians…" retry={assignees.retry} />}
      {assignees.resource.status === "failed" && <ResourceState error={assignees.resource.message} retry={assignees.retry} />}
      {ready && stations.resource.status === "ready" && assignees.resource.status === "ready" &&
        <RouteForm key={ready.id} user={user} initial={ready} stations={stations.resource.data.stations}
          assignees={assignees.resource.data.assignees} />}
    </>
  );
}
