import { hasPermission } from '@pm/contracts';
import { Stack } from 'expo-router';
import { useSession } from '@/auth/session';
import { SessionPending } from '@/auth/session-pending';
import { colors } from '@/components/ui';
import { OfflineProvider } from '@/data/offline';

export const unstable_settings = { initialRouteName: 'home' };

export default function PrivateLayout() {
  const { user, restoring, restoreError } = useSession();
  if (restoring || restoreError) return <SessionPending />;
  if (!user) return null;

  return (
    <OfflineProvider key={user.id}>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.primary,
          contentStyle: { backgroundColor: colors.canvas },
        }}
      >
        <Stack.Screen name="home" options={{ title: 'Maintenance' }} />
        <Stack.Screen name="sync" options={{ title: 'Visit uploads' }} />
        <Stack.Protected guard={hasPermission(user, 'routes:read') && hasPermission(user, 'stations:read')}>
          <Stack.Screen name="routes/index" options={{ title: 'Assigned routes' }} />
          <Stack.Screen name="routes/[routeId]/index" options={{ title: 'Route details' }} />
          <Stack.Screen name="routes/[routeId]/stops/[stopId]/stations/[stationId]" options={{ title: 'PM visit' }} />
        </Stack.Protected>
        <Stack.Protected guard={hasPermission(user, 'stations:read')}>
          <Stack.Screen name="stations/index" options={{ title: 'Lift stations' }} />
          <Stack.Screen name="stations/[id]" options={{ title: 'Station details' }} />
        </Stack.Protected>
      </Stack>
    </OfflineProvider>
  );
}
