import type { Station } from "@pm/contracts";
import { useRef, useState } from "react";
import { Button, TextField } from "../../components/controls";
import { matchesDirectoryQuery } from "../../components/directory";

function stationQuery(station: Station, query: string) {
  return matchesDirectoryQuery(query, station.name, station.location, station.stationCode ? "Code " + station.stationCode : "");
}

export function StationPicker({ stations, selected, onSelect, limitReached }: {
  stations: Station[];
  selected: string[];
  onSelect: (stationIds: string[]) => void;
  limitReached: boolean;
}) {
  const [query, setQuery] = useState("");
  const picker = useRef<HTMLDivElement>(null);
  const chosen = selected.flatMap((id) => stations.find((station) => station.id === id) ?? []);
  const matches = query.trim() ? stations.filter((station) => !selected.includes(station.id) && stationQuery(station, query)) : [];
  const visible = matches.slice(0, 6);

  function select(id: string) {
    onSelect([...selected, id]);
    picker.current?.querySelector("input")?.focus();
  }

  return (
    <div className="station-picker stack" ref={picker}>
      {chosen.length > 0 && (
        <ul className="picker-list" role="list" aria-label="Stations in this stop">
          {chosen.map((station) => (
            <li key={station.id}>
              <StationOption station={station} />
              <Button variant="secondary" aria-label={"Remove " + station.name + (station.stationCode ? ", Code " + station.stationCode : "")}
                onClick={() => onSelect(selected.filter((id) => id !== station.id))}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
      {limitReached ? <p className="record-meta">The station limit for this stop or route has been reached.</p> : (
        <TextField label="Find a station" type="search" placeholder="Name, location, or station code" value={query}
          onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
          onChange={(event) => setQuery(event.currentTarget.value)} />
      )}
      {!limitReached && query.trim() && (
        <>
          <p className="record-meta" role="status">{matches.length
            ? "Showing " + visible.length + " of " + matches.length + " available stations"
            : "No available stations match."}</p>
          {visible.length > 0 && (
            <ul className="picker-list" role="list" aria-label="Matching stations">
              {visible.map((station) => (
                <li key={station.id}>
                  <StationOption station={station} />
                  <Button variant="secondary" aria-label={"Add " + station.name + (station.stationCode ? ", Code " + station.stationCode : "")}
                    onClick={() => select(station.id)}>Add</Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function StationOption({ station }: { station: Station }) {
  return (
    <div>
      <p>{station.name}</p>
      <p className="record-meta">{station.location}{station.stationCode && (" · Code " + station.stationCode)}</p>
    </div>
  );
}
