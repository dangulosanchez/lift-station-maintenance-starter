import { CHECK_RESULT_LABELS, type CheckResult, type ChecklistItem, type MaintenanceDetails } from '@pm/contracts';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action, ChoiceGroup, colors, Copy, Panel, Title } from '@/components/ui';
import { CHECKLIST_SECTIONS, checklistItems } from '@/data/inspection-input';

export const checkOptions = (Object.keys(CHECK_RESULT_LABELS) as CheckResult[]).map((value) => ({
  value, label: CHECK_RESULT_LABELS[value],
}));

const pageSize = 5;

function focusRange(range: ComponentRef<typeof Text> | null) {
  if (range) AccessibilityInfo.sendAccessibilityEvent(range, 'focus');
}

export type ChecklistGroup = (typeof CHECKLIST_SECTIONS)[number]['group'];

export function VisitChecklist({ group, checklist, onChange, onClose }: {
  group: ChecklistGroup;
  checklist: MaintenanceDetails['checklist'];
  onChange: (id: ChecklistItem, result: CheckResult) => void;
  onClose: () => void;
}) {
  const items = checklistItems.filter((item) => item.group === group);
  const title = CHECKLIST_SECTIONS.find((section) => section.group === group)?.title ?? 'Maintenance checklist';
  const [page, setPage] = useState(() => {
    const firstMissing = items.findIndex(({ id }) => !checklist[id]);
    return Math.floor(Math.max(0, firstMissing) / pageSize);
  });
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const range = useRef<ComponentRef<typeof Text>>(null);
  const shown = useRef(false);
  const count = items.length;
  const answered = items.filter(({ id }) => checklist[id]).length;
  const first = page * pageSize;
  const last = Math.min(first + pageSize, count);

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (shown.current) focusRange(range.current);
  }, [page]);

  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      onShow={() => { shown.current = true; focusRange(range.current); }}
    >
      <SafeAreaView accessibilityViewIsModal style={styles.screen}>
        <View style={styles.header}>
          <Title>{title}</Title>
          <Copy muted>{answered} of {count} recorded</Copy>
          <Text accessible accessibilityRole="header" ref={range} style={styles.range}>
            {count === 1 ? '1 check' : `Checks ${first + 1}–${last} of ${count}`}
          </Text>
        </View>
        <ScrollView ref={scroll} contentContainerStyle={styles.content}>
          <Panel>
            {items.slice(first, last).map((item, index) => (
              <ChoiceGroup
                key={item.id}
                label={count > 1 ? `${first + index + 1}. ${item.label}` : item.label}
                options={checkOptions}
                value={checklist[item.id]}
                onChange={(result) => onChange(item.id, result)}
                compact
              />
            ))}
          </Panel>
        </ScrollView>
        <View style={styles.footer}>
          {count > pageSize && <View style={styles.paging}>
            <Action
              label="Previous"
              accessibilityLabel="Previous checks"
              secondary
              disabled={first === 0}
              onPress={() => setPage((current) => Math.max(0, current - 1))}
            />
            <Action
              label="Next"
              accessibilityLabel="Next checks"
              secondary
              disabled={last === count}
              onPress={() => setPage((current) => Math.min(Math.ceil(count / pageSize) - 1, current + 1))}
            />
          </View>}
          <Action label="Back to visit" onPress={onClose} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  header: { width: '100%', maxWidth: 540, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 16, gap: 4 },
  range: { fontSize: 15, color: colors.primary, fontWeight: '600' },
  content: { width: '100%', maxWidth: 540, alignSelf: 'center', padding: 22 },
  footer: { width: '100%', maxWidth: 540, alignSelf: 'center', paddingHorizontal: 22, paddingBottom: 10, gap: 8 },
  paging: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
