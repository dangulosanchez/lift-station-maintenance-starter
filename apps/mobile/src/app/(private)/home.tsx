import { hasPermission, ROLE_LABELS } from '@pm/contracts';
import CloudUpload from 'lucide-react-native/icons/cloud-upload';
import LogOut from 'lucide-react-native/icons/log-out';
import MapPin from 'lucide-react-native/icons/map-pin';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import Route from 'lucide-react-native/icons/route';
import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { useSession } from '@/auth/session';
import { Action, Copy, Panel, Screen, Status, Title } from '@/components/ui';
import { errorMessage } from '@/data/api';
import { useOffline } from '@/data/offline';

export default function Home() {
  const { user, refresh, signOut } = useSession();
  const { visits } = useOffline();
  const outstanding = visits.filter(({ state }) => state !== 'synced').length;
  const [busy, setBusy] = useState<'refresh' | 'sign-out' | null>(null);
  const [error, setError] = useState('');
  const pending = useRef(false);

  if (!user) return null;
  const canReadStations = hasPermission(user, 'stations:read');
  const canReadRoutes = canReadStations && hasPermission(user, 'routes:read');

  async function run(action: 'refresh' | 'sign-out') {
    if (pending.current) return;
    pending.current = true;
    setBusy(action);
    setError('');
    try {
      await (action === 'refresh' ? refresh() : signOut());
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      pending.current = false;
      setBusy(null);
    }
  }

  return (
    <Screen>
      <Title>Maintenance workspace</Title>
      {canReadRoutes && (
        <Link href="/routes" asChild>
          <Action accessibilityRole="link" label="Assigned routes" icon={Route} disabled={Boolean(busy)} />
        </Link>
      )}
      {canReadStations && (
        <Link href="/stations" asChild>
          <Action accessibilityRole="link" label="Browse lift stations" icon={MapPin} secondary={canReadRoutes} disabled={Boolean(busy)} />
        </Link>
      )}
      {(hasPermission(user, 'inspections:write') || outstanding > 0) && (
        <Link href="/sync" asChild>
          <Action accessibilityRole="link" label={outstanding ? 'Visit uploads (' + outstanding + ')' : 'Visit uploads'}
            icon={CloudUpload} secondary disabled={Boolean(busy)} />
        </Link>
      )}
      {!canReadRoutes && !canReadStations && (
        <>
          <Copy muted>Your account does not have access to routes or lift stations.</Copy>
          <Action label="Refresh access" icon={RefreshCw} busy={busy === 'refresh'} disabled={Boolean(busy)} onPress={() => { void run('refresh'); }} />
        </>
      )}
      <Panel>
        <Title section>Your account</Title>
        <Copy>{user.name}</Copy>
        <Copy muted>{ROLE_LABELS[user.role]}</Copy>
        {error ? <Status message={error} error /> : null}
        <Action label="Sign out" icon={LogOut} secondary busy={busy === 'sign-out'} disabled={Boolean(busy)} onPress={() => { void run('sign-out'); }} />
      </Panel>
    </Screen>
  );
}
