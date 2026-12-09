import { CHECK_RESULT_LABELS, INSPECTION_CONDITION_LABELS, SERVICE_TYPE_LABELS, type InspectionCondition, type Inspection } from '@pm/contracts';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Action, colors, Copy, Panel } from '@/components/ui';
import { SavedVisitPhotos } from '@/components/visit-photos';
import { CHECKLIST_SECTIONS, checklistItems, equipmentFields, pumpFields } from '@/data/inspection-input';

const conditionColors: Record<InspectionCondition, string> = {
  normal: colors.primary,
  needs_attention: '#754813',
  out_of_service: colors.error,
  not_recorded: colors.muted,
};

export function InspectionSummary({ inspection, detailed = false }: { inspection: Inspection; detailed?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const maintenance = inspection.maintenance;
  const equipment = maintenance?.equipment;
  const hasDetails = maintenance && (Object.keys(maintenance.checklist).length > 0 || maintenance.pumpReadings.length > 0 || equipment || maintenance.legacyMeasurements?.length);

  return (
    <Panel>
      <View style={styles.summary}>
        <Text accessibilityRole="header" style={[styles.condition, { color: conditionColors[inspection.condition] }]}>
          {INSPECTION_CONDITION_LABELS[inspection.condition]}
        </Text>
        {maintenance && <Text style={styles.metadata}>{SERVICE_TYPE_LABELS[maintenance.serviceType]}</Text>}
        <Text style={styles.metadata}>
          {new Date(inspection.completedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
        </Text>
        <Text style={styles.metadata}>Recorded by {inspection.completedBy}</Text>
      </View>
      {inspection.notes && <Copy>{inspection.notes}</Copy>}
      <SavedVisitPhotos inspection={inspection} />
      {!detailed && hasDetails && (
        <Action
          label={expanded ? 'Hide maintenance details' : 'View maintenance details'}
          accessibilityLabel={`${expanded ? 'Hide' : 'View'} maintenance details for ${new Date(inspection.completedAt).toLocaleDateString()}`}
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((current) => !current)}
          secondary
        />
      )}
      {(detailed || expanded) && maintenance && (
        <>
          {CHECKLIST_SECTIONS.map(({ group, title }) => {
            const recorded = checklistItems.flatMap((item) => {
              const result = maintenance.checklist[item.id];
              return item.group === group && result ? [{ ...item, result }] : [];
            });
            if (recorded.length === 0) return null;
            return (
              <View key={group} style={styles.section}>
                <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
                {recorded.map(({ id, label, result }) => (
                  <View key={id} style={styles.summary}>
                    <Copy>{label}</Copy>
                    <Text style={styles.metadata}>{CHECK_RESULT_LABELS[result]}</Text>
                  </View>
                ))}
              </View>
            );
          })}
          {maintenance.pumpReadings.length > 0 && (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.heading}>Pump readings</Text>
              {maintenance.pumpReadings.map((pump, index) => (
                <View key={index} style={styles.summary}>
                  <Copy>{pump.label}</Copy>
                  {pumpFields.map(({ id, label }) => pump[id] === undefined ? null : (
                    <Text key={id} style={styles.metadata}>{label}: {pump[id]?.toLocaleString()}</Text>
                  ))}
                </View>
              ))}
            </View>
          )}
          {maintenance.legacyMeasurements && maintenance.legacyMeasurements.length > 0 && (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.heading}>Legacy readings</Text>
              {maintenance.legacyMeasurements.map(({ label, value }, index) => (
                <Text key={label + index} style={styles.metadata}>{label}: {value}</Text>
              ))}
            </View>
          )}
          {equipment && (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.heading}>Pump equipment</Text>
              {equipment.brand && <Text style={styles.metadata}>Brand: {equipment.brand}</Text>}
              {equipmentFields.map(({ id, label }) => equipment[id] === undefined ? null : (
                <Text key={id} style={styles.metadata}>{label}: {equipment[id]?.toLocaleString()}</Text>
              ))}
            </View>
          )}
        </>
      )}
    </Panel>
  );
}

const styles = StyleSheet.create({
  summary: { gap: 3 },
  condition: { fontSize: 17, fontWeight: '600' },
  heading: { color: colors.text, fontSize: 17, fontWeight: '600' },
  section: { gap: 10, borderTopColor: colors.divider, borderTopWidth: 1, paddingTop: 12 },
  metadata: { color: colors.muted, fontSize: 15 },
});
