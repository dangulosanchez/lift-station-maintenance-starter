import { Search } from "lucide-react";
import { useId, useRef } from "react";
import { Button } from "./controls";
import { Icon } from "./icon";

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function matchesDirectoryQuery(query: string, ...fields: string[]) {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  const text = normalize(fields.join(" "));
  return terms.every((term) => text.includes(term));
}

export function DirectorySearch({ label, hint, value, onChange, count, total, noun }: {
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
  count: number;
  total: number;
  noun: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const countLabel = value.trim()
    ? `${count} of ${total} ${noun}${total === 1 ? "" : "s"}`
    : `${total} ${noun}${total === 1 ? "" : "s"}`;

  return (
    <div className="directory-toolbar">
      <div className="directory-search" role="search" aria-label={label}>
        <div className="field">
          <label htmlFor={id}>{label}</label>
          <div className="directory-search-control">
            <div className="search-box">
              <Icon glyph={Search} size={17} />
              <input
                id={id}
                ref={input}
                type="search"
                placeholder={hint}
                value={value}
                onChange={(event) => onChange(event.currentTarget.value)}
              />
            </div>
            {value && (
              <Button
                variant="secondary"
                aria-label="Clear search"
                onClick={() => {
                  onChange("");
                  input.current?.focus();
                }}
              >
                Clear
              </Button>
            )}
          </div>
        </div>
      </div>
      <p className="directory-count" role="status" aria-atomic="true">{countLabel}</p>
    </div>
  );
}
