import type { RouteStatus, RouteSummary } from '@pm/contracts';
import { fieldRoutes } from '@pm/services';
import ArrowRight from 'lucide-react-native/icons/arrow-right';
import CalendarDays from 'lucide-react-native/icons/calendar-days';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import { Link } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { RouteProgress } from '@/components/route-progress';
import { Action, Copy, MetaLine, Panel, Screen, Status, Title } from '@/components/ui';
import { countRouteUploads, formatRouteDate, groupAssignedRoutes } from '@/data/routes';
import { useFieldResource, useOffline } from '@/data/offline';

const routeActions: Record<RouteStatus, string> = {
  scheduled: 'Open route',
  in_progress: 'Resume route',
  complete: 'View route',
  complete_with_exceptions: 'View route',
};

export default function AssignedRoutes() {
  const { resource, reload } = useFieldResource(fieldRoutes.list);

  return (
    <Screen>
      {resource.status === 'loading' && <Status message="Loading your routes…" />}
      {resource.status === 'error' && (
        <>
          <Status message={resource.error} error />
          <Action label="Try again" onPress={reload} />
        </>
      )}
      {resource.status === 'ready' && resource.refreshError && (
        <>
          <Status message={`Showing the last loaded routes. ${resource.refreshError}`} error />
          <Action label="Refresh routes" icon={RefreshCw} secondary onPress={reload} />
        </>
      )}
      {resource.status === 'ready' && resource.data.fromPhone && <Status message="Showing assignments saved on this phone." />}
      {resource.status === 'ready' && resource.data.routes.length === 0 && (
        <Panel>
          <Title section>No assigned routes</Title>
          <Copy muted>Routes appear here when a supervisor assigns them to you.</Copy>
          <Action label="Check for routes" secondary onPress={reload} />
        </Panel>
      )}
      {resource.status === 'ready' && groupAssignedRoutes(resource.data.routes).map((group) => (
        <View key={group.title} style={styles.group}>
          <Title section>{group.title}</Title>
          {group.routes.map((route) => <AssignedRoute key={route.id} route={route} />)}
        </View>
      ))}
    </Screen>
  );
}

function AssignedRoute({ route }: { route: RouteSummary }) {
  const { visits } = useOffline();
  const pending = countRouteUploads(visits, route.id);
  return (
    <Panel>
      <Title section>{route.name}</Title>
      <MetaLine glyph={CalendarDays}>{formatRouteDate(route.scheduledDate)}</MetaLine>
      <RouteProgress route={route} />
      {pending > 0 && <Copy muted>{pending} {pending === 1 ? 'visit upload' : 'visit uploads'} outstanding</Copy>}
      <Link href={{ pathname: '/routes/[routeId]', params: { routeId: route.id } }} asChild>
        <Action
          accessibilityRole="link"
          accessibilityLabel={`${routeActions[route.status]}: ${route.name}`}
          label={routeActions[route.status]}
          icon={ArrowRight}
          iconPosition="end"
          secondary={route.status === 'complete' || route.status === 'complete_with_exceptions'}
        />
      </Link>
    </Panel>
  );
}

const styles = StyleSheet.create({
  group: { gap: 10 },
});
