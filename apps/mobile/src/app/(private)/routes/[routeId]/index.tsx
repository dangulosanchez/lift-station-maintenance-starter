import { hasPermission, ROUTE_EXCEPTION_REASONS, STOP_STATUS_LABELS, type RouteStation, type RouteStop } from '@pm/contracts';
import { getRouteJourney } from '@pm/core';
import ArrowRight from 'lucide-react-native/icons/arrow-right';
import CalendarDays from 'lucide-react-native/icons/calendar-days';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import ChevronUp from 'lucide-react-native/icons/chevron-up';
import CircleAlert from 'lucide-react-native/icons/circle-alert';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import MapPin from 'lucide-react-native/icons/map-pin';
import Navigation from 'lucide-react-native/icons/navigation';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import { Link, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '@/auth/session';
import { Icon } from '@/components/icon';
import { RouteProgress } from '@/components/route-progress';
import { DueMaintenance } from '@/components/station-maintenance';
import { Action, colors, Copy, MetaLine, Panel, Screen, Status, Title } from '@/components/ui';
import { useOffline } from '@/data/offline';
import { countRouteUploads, findRouteVisit, formatRouteDate, useAssignedRoute, visitHref } from '@/data/routes';

export default function RouteDetails() {
  const { routeId } = useLocalSearchParams<{ routeId: string }>();
  const { user } = useSession();
  const { resource, reload, route } = useAssignedRoute(routeId);
  const { visits } = useOffline();
  const pending = countRouteUploads(visits, routeId);
  const canLog = hasPermission(user, 'inspections:write');
  const journey = route && getRouteJourney(route.stops);

  return (
    <Screen>
      {resource.status === 'loading' && <Status message="Loading route details…" />}
      {resource.status === 'error' && (
        <>
          <Status message={resource.error} error />
          <Action label="Try again" onPress={reload} />
        </>
      )}
      {resource.status === 'ready' && resource.refreshError && (
        <>
          <Status message={`Showing the last loaded progress. ${resource.refreshError}`} error />
          <Action label="Refresh route" icon={RefreshCw} secondary onPress={reload} />
        </>
      )}
      {route && journey && (
        <>
          <View style={styles.summary}>
            <Title>{route.name}</Title>
            <MetaLine glyph={CalendarDays}>{formatRouteDate(route.scheduledDate)}</MetaLine>
          </View>
          {resource.status === 'ready' && resource.data.fromPhone && <Status message="Showing the route saved on this phone." />}
          <RouteProgress route={route} />
          {pending > 0 && (
            <Link href="/sync" asChild>
              <Action accessibilityRole="link" label={'Visit uploads (' + pending + ')'} secondary />
            </Link>
          )}
          {journey.nextVisit && (
            <NextVisit routeId={route.id} next={journey.nextVisit} canLog={canLog} resume={route.completedStations > 0} />
          )}
          <Title section>Stops in order</Title>
          {route.stops.map((stop, index) => (
            <StopCard
              key={stop.id}
              stop={stop}
              index={index}
              routeId={route.id}
              nextStationId={journey.nextVisit?.stop.id === stop.id ? journey.nextVisit.station.id : undefined}
              canLog={canLog}
              progress={journey.stopProgress[index]}
            />
          ))}
        </>
      )}
    </Screen>
  );
}

type Journey = ReturnType<typeof getRouteJourney>;

function NextVisit({ routeId, next, canLog, resume }: {
  routeId: string;
  next: NonNullable<Journey['nextVisit']>;
  canLog: boolean;
  resume: boolean;
}) {
  const { stop, station, stopIndex, stationIndex } = next;
  const label = resume ? 'Resume route' : 'Start route';
  return (
    <Panel highlight>
      <View style={styles.summary}>
        <MetaLine glyph={Navigation}>Up next · Stop {stopIndex + 1}, station {stationIndex + 1} of {stop.stations.length}</MetaLine>
        <Title section>{stop.name}</Title>
        {station.name !== stop.name && <Copy>{station.name}</Copy>}
        <MetaLine glyph={MapPin}>{station.location}</MetaLine>
        {station.stationCode && <Copy muted>Code {station.stationCode}</Copy>}
        <DueMaintenance schedule={station.schedule} />
      </View>
      {canLog && (
        <Link href={visitHref(routeId, { stopId: stop.id, stationId: station.id })} asChild>
          <Action accessibilityRole="link" accessibilityLabel={`${label}: ${station.name}`} label={label} icon={ArrowRight} iconPosition="end" />
        </Link>
      )}
    </Panel>
  );
}

function StopCard({ routeId, stop, index, nextStationId, canLog, progress }: {
  routeId: string;
  stop: RouteStop;
  index: number;
  nextStationId?: string;
  canLog: boolean;
  progress: Journey['stopProgress'][number];
}) {
  const [expanded, setExpanded] = useState<boolean>();
  const visible = expanded ?? Boolean(nextStationId);
  const toggleLabel = visible ? 'Hide stations' : 'Show stations';
  return (
    <Panel>
      <View style={styles.stopHeading}>
        <View style={[styles.stopIcon, (nextStationId || progress.status === 'complete') && styles.stopIconActive]}>
          <Icon glyph={progress.status === 'complete' ? CircleCheck :
            progress.status === 'complete_with_exceptions' ? CircleAlert : nextStationId ? Navigation : MapPin} color={colors.primary} />
        </View>
        <View style={styles.stopText}>
          <Title section>{index + 1}. {stop.name}</Title>
          <Copy muted>{STOP_STATUS_LABELS[progress.status]} · {progress.handled} of {progress.total} stations accounted for</Copy>
          {progress.exceptions > 0 && <Copy muted>{progress.exceptions} {progress.exceptions === 1 ? 'exception' : 'exceptions'}</Copy>}
        </View>
      </View>
      <Action
        label={toggleLabel}
        icon={visible ? ChevronUp : ChevronDown}
        iconPosition="end"
        accessibilityLabel={`${toggleLabel} at stop ${index + 1}: ${stop.name}`}
        accessibilityState={{ expanded: visible }}
        onPress={() => setExpanded(!visible)}
        secondary
      />
      {visible && stop.stations.map((station) => (
        <RouteStationRow key={station.id} routeId={routeId} stopId={stop.id} station={station}
          next={station.id === nextStationId} canLog={canLog} />
      ))}
    </Panel>
  );
}

function RouteStationRow({ routeId, stopId, station, next, canLog }: {
  routeId: string;
  stopId: string;
  station: RouteStation;
  next: boolean;
  canLog: boolean;
}) {
  const { visits } = useOffline();
  const local = findRouteVisit(visits, routeId, stopId, station.id);
  const actionLabel = local?.state === 'blocked' ? 'Review upload' :
    station.exception ? 'View exception' : station.completed ? 'View completed visit' : 'Open PM visit';
  const canOpen = Boolean(station.exception) || (station.completed ? Boolean(station.inspection || local) : canLog);

  return (
    <View style={styles.station}>
      <View style={styles.summary}>
        <Copy>{station.name}</Copy>
        {station.stationCode && <Copy muted>Code {station.stationCode}</Copy>}
        <Copy muted>{local?.state === 'queued' ? 'Saved on phone · Upload pending' : local?.state === 'blocked'
          ? 'Upload needs attention' : station.exception ? (station.exception.resolvedAt ? 'Exception resolved' : 'Return visit needed')
          : next ? 'Up next' : station.completed ? 'Visit complete' : 'Visit needed'}</Copy>
        {station.exception && <Copy>{ROUTE_EXCEPTION_REASONS[station.exception.reason]}</Copy>}
        <DueMaintenance schedule={station.schedule} />
      </View>
      {canOpen && (
        <Link href={visitHref(routeId, { stopId, stationId: station.id })} asChild>
          <Action accessibilityRole="link" accessibilityLabel={`${actionLabel}: ${station.name}`} label={actionLabel} icon={ChevronRight} iconPosition="end" secondary />
        </Link>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { gap: 3 },
  stopHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  stopText: { flex: 1, gap: 3 },
  stopIcon: {
    width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: colors.canvas,
  },
  stopIconActive: { backgroundColor: colors.selected },
  station: { gap: 8, paddingTop: 12, borderTopColor: colors.divider, borderTopWidth: 1 },
});
