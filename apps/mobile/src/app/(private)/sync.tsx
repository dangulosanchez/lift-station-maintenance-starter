import { hasPermission, ROUTE_EXCEPTION_REASONS } from '@pm/contracts';
import { useRouter } from 'expo-router';
import CloudUpload from 'lucide-react-native/icons/cloud-upload';
import { useState } from 'react';
import { useSession } from '@/auth/session';
import { Action, Copy, Panel, Screen, Status, Title } from '@/components/ui';
import { errorMessage } from '@/data/api';
import { useOffline } from '@/data/offline';
import type { LocalVisit } from '@/data/offline-store';
import { visitHref } from '@/data/routes';

export default function VisitUploads() {
  const { user } = useSession();
  const router = useRouter();
  const { visits, online, syncing, problem, retry, edit } = useOffline();
  const [actionProblem, setActionProblem] = useState('');
  const waiting = visits.filter(({ state }) => state === 'queued');
  const blocked = visits.filter(({ state }) => state === 'blocked');
  const recent = visits.filter(({ state }) => state === 'synced').slice(0, 8);
  const canWrite = hasPermission(user, 'inspections:write');
  const canOpenStation = hasPermission(user, 'stations:read') && canWrite;
  const canOpenRoute = canOpenStation && hasPermission(user, 'routes:read');

  function run(action: () => void) {
    try {
      action();
      setActionProblem('');
    } catch (error) {
      setActionProblem(errorMessage(error));
    }
  }

  function editInspection(visit: LocalVisit, stationId: string) {
    edit(visit.id);
    router.push({ pathname: '/stations/[id]', params: { id: stationId, draft: visit.id } });
  }

  return (
    <Screen>
      <Title>Visit uploads</Title>
      <Panel highlight>
        <Title section>{waiting.length} waiting · {blocked.length} need attention</Title>
        <Copy muted>Visits upload while the app is open and can reach the maintenance server.</Copy>
        {online === false && <Status message="This phone is offline." />}
        {problem && online !== false && <Status message={problem} />}
        {actionProblem ? <Status message={actionProblem} error /> : null}
        {waiting.length > 0 && canWrite && (
          <Action label={syncing ? 'Uploading visits…' : 'Sync now'} busy={syncing}
            icon={CloudUpload} onPress={() => run(() => retry())} />
        )}
        {!canWrite && (waiting.length > 0 || blocked.length > 0) &&
          <Status message="Visit uploads need inspection write access. Your saved visits are still on this phone." error />}
      </Panel>
      {blocked.map((visit) => {
        const [, prefix, id, , stopId, , stationId] = visit.path.split('/');
        return (
          <Panel key={visit.id}>
            <Title section>{visit.title}</Title>
            <Copy muted>Needs attention</Copy>
            {visit.problem && <Copy>{visit.problem}</Copy>}
            {canWrite && <Action label="Retry upload" accessibilityLabel={'Retry upload for ' + visit.title}
              secondary disabled={syncing} onPress={() => run(() => retry(visit.id))} />}
            {canOpenRoute && prefix === 'routes' && id && stopId && stationId && (
              <Action label="Open visit" accessibilityLabel={'Open visit for ' + visit.title} secondary
                onPress={() => router.push(visitHref(id, { stopId, stationId }))} />
            )}
            {canOpenStation && prefix === 'stations' && id && (
              <Action label="Edit saved inspection" accessibilityLabel={'Edit saved inspection for ' + visit.title} secondary
                onPress={() => run(() => editInspection(visit, id))} />
            )}
          </Panel>
        );
      })}
      {waiting.map((visit) => (
        <Panel key={visit.id}>
          <Title section>{visit.title}</Title>
          <Copy muted>Saved on this phone · Upload pending</Copy>
          {visit.exceptionReason && <Copy>{ROUTE_EXCEPTION_REASONS[visit.exceptionReason]}</Copy>}
          <Copy muted>{new Date(visit.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</Copy>
        </Panel>
      ))}
      {recent.length > 0 && (
        <>
          <Title section>Recently synced</Title>
          {recent.map((visit) => (
            <Panel key={visit.id}>
              <Title section>{visit.title}</Title>
              <Copy muted>{visit.exceptionReason ? 'Exception received by the maintenance server' : 'Received by the maintenance server'}</Copy>
              <Copy muted>{new Date(visit.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</Copy>
            </Panel>
          ))}
        </>
      )}
      {!waiting.length && !blocked.length && !recent.length && <Copy muted>No visits have been uploaded from this phone yet.</Copy>}
    </Screen>
  );
}
