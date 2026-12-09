import { hasPermission, type Inspection } from '@pm/contracts';
import { fieldStations } from '@pm/services';
import { Link, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSession } from '@/auth/session';
import { InspectionForm } from '@/components/inspection-form';
import { InspectionSummary } from '@/components/inspection-summary';
import { MaintenanceChecks, StationHeader } from '@/components/station-maintenance';
import { Action, Copy, Screen, Status, Title } from '@/components/ui';
import { useFieldResource, useOffline } from '@/data/offline';

export default function StationRoute() {
  const { id, draft } = useLocalSearchParams<{ id: string; draft?: string }>();
  return <StationDetails key={id + (draft ?? '')} id={id} />;
}

function StationDetails({ id }: { id: string }) {
  const { user } = useSession();
  const { visits } = useOffline();
  const visitPath = fieldStations.visitPath(id);
  const { resource, reload } = useFieldResource(fieldStations.detail(id));
  const uploads = visits.filter((visit) => visit.path === visitPath);
  const outstanding = uploads.filter(({ state }) => state !== 'synced').length;
  const station = resource.status === 'ready' ? resource.data.station : undefined;

  return (
    <Screen>
      {station ? <StationHeader station={station} /> : <Title>Station details</Title>}
      {resource.status === 'loading' && <Status message="Loading station details…" />}
      {resource.status === 'error' && (
        <>
          <Status message={resource.error} error />
          <Action label="Try again" onPress={reload} />
        </>
      )}
      {resource.status === 'ready' && resource.refreshError && (
        <>
          <Status message={`Showing the last loaded station details. ${resource.refreshError}`} error />
          <Action label="Refresh station details" onPress={reload} secondary />
        </>
      )}
      {station && (
        <>
          {resource.status === 'ready' && resource.data.fromPhone && <Status message="Showing station details saved on this phone." />}
          {outstanding > 0 && (
            <Link href="/sync" asChild><Action accessibilityRole="link" label={'Visit uploads (' + outstanding + ')'} secondary /></Link>
          )}
          {hasPermission(user, 'inspections:write') ? (
            <InspectionForm path={visitPath} title={station.name} schedule={station.schedule} />
          ) : hasPermission(user, 'inspections:read') && station.schedule && <MaintenanceChecks schedule={station.schedule} />}
          {hasPermission(user, 'inspections:read') && (
            <InspectionHistory stationId={id} savedInspections={uploads.flatMap(({ inspection }) => inspection ? [inspection] : [])} />
          )}
        </>
      )}
    </Screen>
  );
}

function InspectionHistory({ stationId, savedInspections }: { stationId: string; savedInspections: Inspection[] }) {
  const { resource, reload } = useFieldResource(fieldStations.history(stationId));
  const history = resource.status === 'ready' ? resource.data.inspections : [];
  const savedIds = new Set(savedInspections.map(({ id }) => id));
  const inspections = [...savedInspections, ...history.filter(({ id }) => !savedIds.has(id))]
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt));

  return (
    <View style={styles.history}>
      <Title section>Recent inspections</Title>
      {resource.status === 'loading' && <Status message="Loading inspection history…" />}
      {resource.status === 'error' && (
        <>
          <Status message={resource.error} error />
          <Action label="Retry inspection history" onPress={reload} secondary />
        </>
      )}
      {resource.status === 'ready' && inspections.length === 0 && <Copy>No inspections have been recorded.</Copy>}
      {inspections.map((inspection) => <InspectionSummary key={inspection.id} inspection={inspection} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  history: { gap: 12 },
});
