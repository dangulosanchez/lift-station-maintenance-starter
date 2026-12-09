import { Redirect } from 'expo-router';
import { useSession } from '@/auth/session';
import { SessionPending } from '@/auth/session-pending';

export default function Index() {
  const { restoring, restoreError, user } = useSession();
  if (restoring || restoreError) return <SessionPending />;
  return <Redirect href={user ? '/home' : '/sign-in'} />;
}
