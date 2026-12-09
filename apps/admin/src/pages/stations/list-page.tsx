import { hasPermission, type User } from "@pm/contracts";
import { adminStations } from "@pm/services";
import { Plus } from "lucide-react";
import { useRef } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { Button, Notice } from "../../components/controls";
import { DirectorySearch, matchesDirectoryQuery } from "../../components/directory";
import { Icon } from "../../components/icon";
import { PageHeading } from "../../components/layout";
import { ResourceState } from "../../components/resource-state";
import { useResource } from "../../use-resource";

const stationsPerPage = 25;

export function StationsPage({ user }: { user: User }) {
  const { resource, retry } = useResource(adminStations.list);
  const { state, search } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get("q") ?? "";
  const list = useRef<HTMLUListElement>(null);
  const stations = resource.status === "ready" ? resource.data.stations : [];
  const matches = stations.filter((station) =>
    matchesDirectoryQuery(query, station.name, station.location, station.stationCode ? `Code ${station.stationCode}` : ""),
  );
  const pageCount = Math.ceil(matches.length / stationsPerPage);
  const currentPage = Math.min(Math.max(Number.parseInt(searchParams.get("page") ?? "", 10) || 1, 1), pageCount || 1);
  const firstIndex = (currentPage - 1) * stationsPerPage;
  const visibleStations = matches.slice(firstIndex, firstIndex + stationsPerPage);

  function changePage(nextPage: number) {
    const params = new URLSearchParams(searchParams);
    if (nextPage === 1) params.delete("page");
    else params.set("page", String(nextPage));
    setSearchParams(params, { replace: true });
    list.current?.focus();
  }

  return (
    <>
      <PageHeading
        title="Lift stations"
        description="Find a site or station by name, location, or station code."
        actions={hasPermission(user, "stations:write") && (
          <Link className="button button--primary" to="/stations/new"><Icon glyph={Plus} size={16} />Add station</Link>
        )}
      />
      <Notice>{typeof state?.notice === "string" && state.notice}</Notice>
      {resource.status === "loading" && <ResourceState loading="Loading stations…" retry={retry} />}
      {resource.status === "failed" && <ResourceState error={resource.message} retry={retry} />}
      {resource.status === "ready" && (stations.length > 0 ? (
        <div className="directory">
          <DirectorySearch
            label="Search stations"
            hint="Name, location, or station code"
            value={query}
            onChange={(value) => setSearchParams(value ? { q: value } : {}, { replace: true })}
            count={matches.length}
            total={stations.length}
            noun="station"
          />
          {matches.length > 0 ? (
            <ul className="directory-list" role="list" aria-label="Lift stations" ref={list} tabIndex={-1}>
              {visibleStations.map((station) => (
                <li key={station.id} className="directory-row station-row">
                  <div className="directory-identity">
                    <h2>
                      <Link
                        to={`/stations/${station.id}`}
                        state={{ stationDirectorySearch: search }}
                        aria-label={station.stationCode ? `${station.name}, Code ${station.stationCode}` : undefined}
                      >
                        {station.name}
                      </Link>
                    </h2>
                    <p>{station.location}</p>
                  </div>
                  {station.stationCode && (
                    <p className="station-code"><span>Code</span> {station.stationCode}</p>
                  )}
                </li>
              ))}
            </ul>
          ) : <p className="panel directory-empty">No stations match this search.</p>}
          {pageCount > 1 && (
            <div className="directory-pagination" role="group" aria-label="Station pages">
              <p role="status">Showing {firstIndex + 1}–{firstIndex + visibleStations.length} of {matches.length}</p>
              <div>
                <Button variant="secondary" disabled={currentPage === 1} onClick={() => changePage(currentPage - 1)}>Previous</Button>
                <Button variant="secondary" disabled={currentPage === pageCount} onClick={() => changePage(currentPage + 1)}>Next</Button>
              </div>
            </div>
          )}
        </div>
      ) : <p className="panel">There are no lift stations yet.</p>)}
    </>
  );
}
