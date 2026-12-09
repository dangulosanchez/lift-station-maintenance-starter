import { useSession } from '@/auth/session';
import { Action, Screen, Status, Title } from '@/components/ui';

export function SessionPending() {
  const { restoring, restoreError, restore } = useSession();

  return (
    <Screen fullScreen centered>
      <Title>Lift Station Maintenance</Title>
      {restoring ? <Status message="Checking your session…" /> : null}
      {restoreError ? (
        <>
          <Status message={restoreError} error />
          <Action label="Try again" onPress={() => { void restore(); }} />
        </>
      ) : null}
    </Screen>
  );
}
