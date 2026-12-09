import { ROUTE_STATUS_LABELS, type RouteSummary } from '@pm/contracts';
import CircleAlert from 'lucide-react-native/icons/circle-alert';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import CircleDashed from 'lucide-react-native/icons/circle-dashed';
import Clock3 from 'lucide-react-native/icons/clock-3';
import { StyleSheet, Text, View, type DimensionValue } from 'react-native';
import { Icon } from '@/components/icon';
import { colors } from '@/components/ui';

const statusDesign = {
  scheduled: { glyph: CircleDashed, color: colors.muted, background: '#e9efea' },
  in_progress: { glyph: Clock3, color: '#694516', background: '#f9efd9' },
  complete: { glyph: CircleCheck, color: colors.primary, background: colors.selected },
  complete_with_exceptions: { glyph: CircleAlert, color: '#694516', background: '#f9efd9' },
};

export function RouteProgress({ route }: { route: RouteSummary }) {
  const { glyph, color, background } = statusDesign[route.status];
  const exceptions = route.exceptionStations ?? 0;
  const stops = (route.handledStops ?? route.completedStops) + ' of ' + route.stopCount;
  const visits = route.completedStations + ' of ' + route.stationCount;
  const handled = route.completedStations + exceptions;
  const width = route.stationCount ? (Math.min(1, handled / route.stationCount) * 100 + '%') as DimensionValue : '0%';


  return (
    <View style={styles.progress}>
      <View style={[styles.badge, { backgroundColor: background }]}>
        <Icon glyph={glyph} color={color} size={16} />
        <Text style={[styles.status, { color }]}>{ROUTE_STATUS_LABELS[route.status]}</Text>
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Route progress"
        accessibilityValue={{ text: stops + (exceptions ? ' stops accounted for. ' : ' stops complete. ') +
          visits + ' PM visits saved.' + (exceptions ? ' Exceptions: ' + exceptions + '.' : '') }}
        style={styles.track}
      >
        <View style={[styles.fill, { width }]} />
      </View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.counts}>
        <View style={styles.metric}>
          <Text style={styles.count}>{stops}</Text>
          <Text style={styles.metadata}>{exceptions ? 'Stops accounted for' : 'Stops complete'}</Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.count}>{visits}</Text>
          <Text style={styles.metadata}>PM visits saved</Text>
        </View>
        {exceptions > 0 && <View style={styles.metric}><Text style={styles.count}>{exceptions}</Text><Text style={styles.metadata}>Exceptions</Text></View>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  progress: { gap: 8 },
  badge: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 9, paddingVertical: 5, borderRadius: 7,
  },
  status: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  track: { height: 7, backgroundColor: colors.divider, borderRadius: 7, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.primary, borderRadius: 7 },
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: { flexGrow: 1, flexBasis: 130, minWidth: 0 },
  count: { color: colors.text, fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  metadata: { color: colors.muted, fontSize: 14 },
});
