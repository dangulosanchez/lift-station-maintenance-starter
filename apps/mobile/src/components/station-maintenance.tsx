import {
  MAINTENANCE_PERIODS, PERIODIC_MAINTENANCE, maintenanceStatusLabel,
  type MaintenanceDetails, type MaintenanceSchedule, type Station,
} from '@pm/contracts';
import CalendarClock from 'lucide-react-native/icons/calendar-clock';
import CalendarDays from 'lucide-react-native/icons/calendar-days';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import ClipboardCheck from 'lucide-react-native/icons/clipboard-check';
import MapPin from 'lucide-react-native/icons/map-pin';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/icon';
import { colors, Panel, Title } from '@/components/ui';
import type { ChecklistGroup } from '@/components/visit-checklist';
import { checklistItems } from '@/data/inspection-input';

export function StationHeader({ station, context, stopName }: { station: Station; context?: string; stopName?: string }) {
  return (
    <View style={styles.hero}>
      {context && <Text style={styles.context}>{context}</Text>}
      <Text accessibilityRole="header" style={styles.heroTitle}>{station.name}</Text>
      {stopName && stopName !== station.name && <Text style={styles.heroMeta}>{stopName}</Text>}
      <View style={styles.heroLocation}>
        <Icon glyph={MapPin} color="#b9d7c8" size={18} />
        <Text style={[styles.heroMeta, styles.flex]}>{station.location}</Text>
      </View>
      {station.stationCode && <Text style={styles.heroCode}>Code {station.stationCode}</Text>}
    </View>
  );
}

export function MaintenanceChecks({ schedule, checklist, required, disabled, onOpen }: {
  schedule?: MaintenanceSchedule;
  checklist?: MaintenanceDetails['checklist'];
  required?: boolean;
  disabled?: boolean;
  onOpen?: (group: ChecklistGroup) => void;
}) {
  const [focused, setFocused] = useState<ChecklistGroup>();
  const rows = [
    ...(checklist ? [{ group: 'routine' as const, label: 'Monthly checklist', headline: required ? 'Required for this visit' : 'Routine maintenance' }] : []),
    ...MAINTENANCE_PERIODS.map((group) => ({
      group,
      label: PERIODIC_MAINTENANCE[group].label,
      headline: schedule ? maintenanceStatusLabel(schedule[group]) : 'Review checklist',
    })),
  ];

  return (
    <Panel>
      <Title section>{checklist ? 'Maintenance checks' : 'Maintenance schedule'}</Title>
      <View style={styles.rows}>
        {rows.map(({ group, label, headline }) => {
          const items = checklistItems.filter((item) => item.group === group);
          const recorded = items.filter(({ id }) => checklist?.[id]).length;
          const finished = Boolean(checklist && recorded === items.length);
          const periodic = group === 'routine' ? undefined : schedule?.[group];
          const attention = items.some(({ id }) => checklist?.[id] === 'needs_attention');
          const due = (periodic?.status === 'due' && !finished) || attention;
          const status = attention ? 'Follow-up needed' : finished ? 'Checklist recorded' : headline;
          const progress = checklist ? `${recorded} of ${items.length} recorded` : undefined;
          const body = (
            <>
              <View style={[styles.badge, due && styles.badgeDue]}>
                <Icon glyph={finished || group === 'routine' ? ClipboardCheck : due ? CalendarClock : CalendarDays}
                  color={due ? '#77420b' : colors.primary} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.label}>{label}</Text>
                <Text style={[styles.status, due && styles.statusDue]}>{status}</Text>
                {progress && !finished && <Text style={styles.status}>{progress}</Text>}
              </View>
              {onOpen && <Icon glyph={ChevronRight} color={colors.primary} />}
            </>
          );
          return onOpen ? (
            <Pressable key={group} accessibilityRole="button" accessibilityState={{ disabled }}
              accessibilityLabel={[`Open ${label.toLowerCase()}`, status, !finished && progress].filter(Boolean).join(', ')}
              disabled={disabled} onPress={() => onOpen(group)}
              onFocus={() => setFocused(group)} onBlur={() => setFocused(undefined)}
              style={({ pressed }) => [styles.row, due && styles.rowDue, pressed && styles.pressed, focused === group && styles.focused]}>
              {body}
            </Pressable>
          ) : <View key={group} style={[styles.row, due && styles.rowDue]}>{body}</View>;
        })}
      </View>
    </Panel>
  );
}

export function DueMaintenance({ schedule }: { schedule?: MaintenanceSchedule }) {
  if (!schedule) return null;
  const due = MAINTENANCE_PERIODS.filter((group) => schedule[group].status === 'due');
  if (!due.length) return null;
  const label = due.length === 2 ? 'Annual and biannual maintenance due' : `${PERIODIC_MAINTENANCE[due[0]].label} due`;
  return <Text style={[styles.status, styles.statusDue]}>{label}</Text>;
}

const styles = StyleSheet.create({
  hero: { backgroundColor: '#173e33', borderRadius: 20, padding: 20, gap: 8 },
  context: { color: '#c1e3d2', fontSize: 14, fontWeight: '600', marginBottom: 2 },
  heroTitle: { color: '#ffffff', fontSize: 30, fontWeight: '600', letterSpacing: -0.6 },
  heroMeta: { color: '#ecf5ef', fontSize: 16, lineHeight: 23 },
  heroCode: { color: '#c1e3d2', fontSize: 14, marginTop: 2 },
  heroLocation: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1, gap: 2 },
  rows: { gap: 8 },
  row: { minHeight: 62, padding: 10, gap: 10, flexDirection: 'row', alignItems: 'center', backgroundColor: '#f5f8f6', borderRadius: 12 },
  rowDue: { backgroundColor: '#fff3de' },
  pressed: { backgroundColor: colors.selected },
  focused: { outlineColor: colors.primary, outlineWidth: 2, outlineOffset: 2 },
  badge: { width: 36, height: 36, borderRadius: 9, backgroundColor: colors.selected, alignItems: 'center', justifyContent: 'center' },
  badgeDue: { backgroundColor: '#f6dfb6' },
  label: { color: colors.text, fontSize: 16, fontWeight: '600' },
  status: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  statusDue: { color: '#754813', fontWeight: '600' },
});
