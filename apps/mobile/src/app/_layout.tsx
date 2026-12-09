import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SessionProvider, useSession } from '@/auth/session';
import { colors } from '@/components/ui';

export default function RootLayout() {
  return (
    <SessionProvider>
      <StatusBar style="dark" />
      <Routes />
    </SessionProvider>
  );
}

function Routes() {
  const { user, restoring, restoreError } = useSession();
  const showStartup = Boolean(restoring || restoreError);

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!showStartup && !user}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={showStartup || Boolean(user)}>
        <Stack.Screen name="(private)" />
      </Stack.Protected>
    </Stack>
  );
}
