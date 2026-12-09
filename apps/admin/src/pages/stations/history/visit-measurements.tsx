import type { MaintenanceDetails } from "@pm/contracts";
import { useId } from "react";

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 });

function reading(value: number | undefined) {
  return value === undefined ? <><span aria-hidden="true">—</span><span className="visually-hidden">Not recorded</span></> : number.format(value);
}

export function VisitMeasurements({ maintenance }: { maintenance: MaintenanceDetails }) {
  const { equipment, legacyMeasurements, pumpReadings } = maintenance;
  const equipmentFields = [
    { label: "Pump brand", value: equipment?.brand },
    { label: "Horsepower", value: equipment?.horsepower },
    { label: "Rated voltage", value: equipment?.ratedVoltage === undefined ? undefined : `${number.format(equipment.ratedVoltage)} V` },
    { label: "Phases", value: equipment?.phases },
  ].filter(({ value }) => value !== undefined);
  const readingsId = useId();

  return (
    <>
      {pumpReadings.length > 0 && (
        <section className="visit-section">
          <h4 id={readingsId}>Pump readings</h4>
          <div className="visit-table-scroll" tabIndex={0} role="region" aria-labelledby={readingsId}>
            <table className="visit-readings">
              <thead>
                <tr>
                  <th scope="col">Pump</th><th scope="col">Prior hours</th><th scope="col">Run hours</th>
                  <th scope="col">Current (A)</th><th scope="col">Voltage (V)</th>
                </tr>
              </thead>
              <tbody>
                {pumpReadings.map(({ label, previousRunHours, runHours, amperage, voltage }, index) => (
                  <tr key={`${label}-${index}`}>
                    <th scope="row">{label}</th><td>{reading(previousRunHours)}</td><td>{reading(runHours)}</td>
                    <td>{reading(amperage)}</td><td>{reading(voltage)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {equipmentFields.length > 0 && (
        <section className="visit-section">
          <h4>Pump equipment</h4>
          <dl className="visit-equipment">
            {equipmentFields.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </section>
      )}
      {legacyMeasurements && legacyMeasurements.length > 0 && (
        <section className="visit-section">
          <h4>Imported readings</h4>
          <dl className="visit-equipment">
            {legacyMeasurements.map(({ label, value }, index) => <div key={`${label}-${index}`}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </section>
      )}
    </>
  );
}
