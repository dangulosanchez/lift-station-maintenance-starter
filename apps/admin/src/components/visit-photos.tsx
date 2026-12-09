import type { Inspection } from "@pm/contracts";
import { adminStations } from "@pm/services";
import { ChevronLeft, ChevronRight, Image, Maximize2, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "./controls";
import { Icon } from "./icon";

export function VisitPhotos({ inspection, heading: Heading = "h4" }: {
  inspection: Pick<Inspection, "id" | "stationId" | "photos">; heading?: "h3" | "h4";
}) {
  const photos = inspection.photos ?? [];
  const [active, setActive] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const title = useId();
  const photoPath = (id: string) => adminStations.photoUrl(inspection.stationId, inspection.id, id);
  const photo = photos[active];

  return (
    <section className="visit-section">
      <Heading><Icon glyph={Image} size={17} /> Visit photos</Heading>
      <ul className="inspection-photos" role="list">
        {photos.map(({ id, width, height }, index) => (
          <li key={id}>
            <button type="button" aria-label={`Enlarge visit photo ${index + 1} of ${photos.length}`} onClick={() => {
              setActive(index);
              dialog.current?.showModal();
              closeButton.current?.focus();
            }}>
              <img src={photoPath(id)} alt="" width={width} height={height} loading="lazy" />
              <span className="photo-expand"><Icon glyph={Maximize2} size={15} /></span>
            </button>
          </li>
        ))}
      </ul>
      <dialog ref={dialog} className="visit-photo-dialog" aria-labelledby={title}>
        <div className="visit-photo-toolbar">
          <h4 id={title} aria-live="polite">Visit photo {active + 1} of {photos.length}</h4>
          <button type="button" className="button button--secondary" ref={closeButton} onClick={() => dialog.current?.close()}>
            <Icon glyph={X} size={17} /> Close
          </button>
        </div>
        {photo && <img src={photoPath(photo.id)} alt={`Visit photo ${active + 1}`} width={photo.width} height={photo.height} loading="lazy" />}
        {photos.length > 1 && (
          <div className="visit-photo-toolbar">
            <Button variant="secondary" icon={ChevronLeft} disabled={active === 0} onClick={() => setActive(active - 1)}>Previous photo</Button>
            <Button variant="secondary" disabled={active === photos.length - 1} onClick={() => setActive(active + 1)}>
              Next photo <Icon glyph={ChevronRight} size={17} />
            </Button>
          </div>
        )}
      </dialog>
    </section>
  );
}
