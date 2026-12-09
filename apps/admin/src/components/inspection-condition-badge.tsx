import { INSPECTION_CONDITION_LABELS, type InspectionCondition } from "@pm/contracts";
import { CircleAlert, CircleCheck, CircleHelp, CircleX } from "lucide-react";
import { Icon } from "./icon";

const conditionIcons = {
  normal: CircleCheck,
  needs_attention: CircleAlert,
  out_of_service: CircleX,
  not_recorded: CircleHelp,
};

export function InspectionConditionBadge({ condition }: { condition: InspectionCondition }) {
  return (
    <span className={`visit-condition visit-condition--${condition}`}>
      <Icon glyph={conditionIcons[condition]} size={15} />
      {INSPECTION_CONDITION_LABELS[condition]}
    </span>
  );
}
