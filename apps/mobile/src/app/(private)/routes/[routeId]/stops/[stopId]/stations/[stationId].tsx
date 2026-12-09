import { hasPermission, ROUTE_EXCEPTION_REASONS, type MaintenanceRoute } from '@pm/contracts';
import { getRouteJourney } from '@pm/core';
import { fieldRoutes } from '@pm/services';
import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import ArrowRight from 'lucide-react-native/icons/arrow-right';
import CircleAlert from 'lucide-react-native/icons/circle-alert';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import MapPin from 'lucide-react-native/icons/map-pin';
import Navigation from 'lucide-react-native/icons/navigation';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import { Link, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '@/auth/session';
import { InspectionForm } from '@/components/inspection-form';
import { InspectionSummary } from '@/components/inspection-summary';
import { SavedVisitPhotos } from '@/components/visit-photos';
import { RouteProgress } from '@/components/route-progress';
import { DueMaintenance, MaintenanceChecks, StationHeader } from '@/components/station-maintenance';
import { Action, Copy, MetaLine, Panel, Screen, Status, Title } from '@/components/ui';
import { errorMessage } from '@/data/api';
import { useOffline } from '@/data/offline';
import { countRouteUploads, findRouteVisit, useAssignedRoute, visitHref } from '@/data/routes';

type VisitParams = { routeId: string; stopId: string; stationId: string };

export default function RouteVisitScreen() {
  const params = useLocalSearchParams<VisitParams>();
  return <RouteVisit key={`${params.routeId}/${params.stopId}/${params.stationId}`} {...params} />;
}

function RouteVisit({ routeId, stopId, stationId }: VisitParams) {
  const { user } = useSession();
  const [editProblem, setEditProblem] = useState('');
  const { visits, syncing, retry, edit } = useOffline();
  const { resource, reload, route } = useAssignedRoute(routeId);
  const local = findRouteVisit(visits, routeId, stopId, stationId);
  const pending = countRouteUploads(visits, routeId);
  const stopIndex = route?.stops.findIndex(({ id }) => id === stopId) ?? -1;
  const stop = route?.stops[stopIndex];
  const stationIndex = stop?.stations.findIndex(({ id }) => id === stationId) ?? -1;
  const station = stop?.stations[stationIndex];
  const inspection = station?.inspection;
  const exception = station?.exception;
  const handled = Boolean(station?.completed || exception);
  const canLog = hasPermission(user, 'inspections:write');
  const path = fieldRoutes.visitPath(routeId, stopId, stationId);

  function editVisit() {
    if (!local) return;
    try {
      edit(local.id);
      setEditProblem('');
    } catch (error) {
      setEditProblem(errorMessage(error));
    }
  }

  return (
    <Screen key={handled || local?.state === 'blocked' ? 'recorded' : 'visit'}>
      {resource.status === 'loading' && <Status message="Loading scheduled visit…" />}
      {resource.status === 'error' && (
        <>
          <Status message={resource.error} error />
          <Action label="Try again" onPress={reload} />
        </>
      )}
      {resource.status === 'ready' && resource.refreshError && (
        <>
          <Status message={`Showing the last loaded progress. ${resource.refreshError}`} error />
          <Action label="Refresh visit" icon={RefreshCw} secondary onPress={reload} />
        </>
      )}
      {route && !station && <Status message="This station is no longer scheduled at that stop." error />}
      {route && stop && station && (
        <>
          <StationHeader station={station} stopName={stop.name}
            context={`Stop ${stopIndex + 1} of ${route.stopCount} · Station ${stationIndex + 1} of ${stop.stations.length}`} />
          {resource.status === 'ready' && resource.data.fromPhone && <Status message="Showing station details saved on this phone." />}
          {local?.state === 'blocked' && (
            <Panel>
              <Status message={local.problem ?? 'This upload needs attention.'} error />
              {editProblem ? <Status message={editProblem} error /> : null}
              {canLog && <Action label="Retry upload" busy={syncing} secondary onPress={() => retry(local.id)} />}
              {canLog && !handled &&
                <Action label="Edit saved visit" secondary onPress={editVisit} />}
            </Panel>
          )}
          {handled ? (
            <>
              {exception && (
                <Panel>
                  <Title section>{ROUTE_EXCEPTION_REASONS[exception.reason]}</Title>
                  <Copy muted>{exception.resolvedAt ? 'Follow-up resolved' : 'Return visit needed'}</Copy>
                  {exception.notes && <Copy>{exception.notes}</Copy>}
                  {exception.resolution && <Copy>{exception.resolution}</Copy>}
                  <SavedVisitPhotos inspection={{ id: exception.id, stationId: station.id, photos: exception.photos }} />
                </Panel>
              )}
              <VisitOutcome route={route} stopIndex={stopIndex} exception={Boolean(exception)}
                waiting={local?.state === 'queued'} pending={pending} canLog={canLog} />
              {inspection && <InspectionSummary inspection={inspection} />}
            </>
          ) : canLog ? (
            local?.state !== 'blocked' && <InspectionForm path={path} title={station.name} routed schedule={station.schedule} />
          ) : (
            <>
              {station.schedule && <MaintenanceChecks schedule={station.schedule} />}
              <Status message="Your account does not have permission to complete this visit." />
            </>
          )}
        </>
      )}
      <Link href={{ pathname: '/routes/[routeId]', params: { routeId } }} dismissTo asChild>
        <Action accessibilityRole="link" label="Back to route overview" icon={ArrowLeft} secondary />
      </Link>
    </Screen>
  );
}

function VisitOutcome({ route, stopIndex, exception, waiting, pending, canLog }: {
  route: MaintenanceRoute;
  stopIndex: number;
  exception: boolean;
  waiting: boolean;
  pending: number;
  canLog: boolean;
}) {
  const journey = getRouteJourney(route.stops);
  const { nextVisit } = journey;
  const progress = journey.stopProgress[stopIndex];
  const message = progress.handled === progress.total
    ? progress.exceptions ? 'Stop finished with exceptions.' : 'Stop complete.'
    : progress.handled + ' of ' + progress.total + ' stations accounted for at this stop.';
  const nextLabel = nextVisit?.stopIndex === stopIndex ? 'Next station' :
    nextVisit?.stopIndex === stopIndex + 1 ? 'Continue to next stop' : 'Continue route';

  return (
    <Panel>
      <Status icon={exception ? CircleAlert : CircleCheck} message={[
        waiting ? (exception ? 'Exception saved on this phone. Upload pending.' : 'PM visit saved on this phone. Upload pending.')
          : exception ? 'Exception recorded.' : 'PM visit complete.',
        nextVisit ? message : pending ? 'Route work is saved on this phone.'
          : journey.exceptionStations ? 'Route finished with exceptions.' : 'Route complete.',
      ].join(' ')} />
      {pending > 0 && (
        <Link href="/sync" asChild><Action accessibilityRole="link" label="Visit uploads" secondary /></Link>
      )}
      <RouteProgress route={route} />
      {nextVisit && canLog && (
        <>
          <View style={styles.summary}>
            <MetaLine glyph={Navigation}>Up next · Stop {nextVisit.stopIndex + 1}, station {nextVisit.stationIndex + 1} of {nextVisit.stop.stations.length}</MetaLine>
            <Title section>{nextVisit.station.name}</Title>
            <MetaLine glyph={MapPin}>{nextVisit.station.location}</MetaLine>
            <DueMaintenance schedule={nextVisit.station.schedule} />
          </View>
          <Link href={visitHref(route.id, { stopId: nextVisit.stop.id, stationId: nextVisit.station.id })} replace asChild>
            <Action accessibilityRole="link" accessibilityLabel={`${nextLabel}: ${nextVisit.station.name}`} label={nextLabel} icon={ArrowRight} iconPosition="end" />
          </Link>
        </>
      )}
      {!nextVisit && (
        <Link href="/routes" dismissTo asChild>
          <Action accessibilityRole="link" label="Back to assigned routes" icon={ArrowLeft} />
        </Link>
      )}
    </Panel>
  );
}

const styles = StyleSheet.create({
  summary: { gap: 4 },
});
