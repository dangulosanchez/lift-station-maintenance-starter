import {
  CONDITIONS, CONDITION_LABELS, ROUTE_EXCEPTION_REASONS, SERVICE_TYPE_LABELS,
  type CheckResult, type ChecklistItem, type MaintenanceSchedule, type RouteExceptionReason, type ServiceType,
} from '@pm/contracts';
import CircleAlert from 'lucide-react-native/icons/circle-alert';
import ClipboardList from 'lucide-react-native/icons/clipboard-list';
import Gauge from 'lucide-react-native/icons/gauge';
import Plus from 'lucide-react-native/icons/plus';
import Save from 'lucide-react-native/icons/save';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '@/auth/session';
import { MaintenanceChecks } from '@/components/station-maintenance';
import { Action, ChoiceGroup, colors, Copy, Field, Panel, Status, Title } from '@/components/ui';
import { VisitChecklist, type ChecklistGroup } from '@/components/visit-checklist';
import { VisitPhotoInput, type PhotoDraft } from '@/components/visit-photos';
import { errorMessage } from '@/data/api';
import { useOffline } from '@/data/offline';
import { readDraft, writeDraft, writeDraftPhotos, type VisitDraft } from '@/data/offline-store';
import {
  emptyEquipment, equipmentFields, inspectionInput, monthlyChecklistItems,
  pumpFields, pumpLimit, type PumpDraft,
} from '@/data/inspection-input';

const conditionOptions = CONDITIONS.map((value) => ({ value, label: CONDITION_LABELS[value] }));
const serviceOptions = (Object.keys(SERVICE_TYPE_LABELS) as ServiceType[]).map((value) => ({ value, label: SERVICE_TYPE_LABELS[value] }));
const exceptionOptions = (Object.keys(ROUTE_EXCEPTION_REASONS) as RouteExceptionReason[]).map((value) => ({
  value, label: ROUTE_EXCEPTION_REASONS[value],
}));

function emptyDraft(routed: boolean): VisitDraft {
  return {
    notes: '', includeMaintenance: routed, serviceType: 'preventive_maintenance',
    checklist: {}, pumps: [], equipment: emptyEquipment,
  };
}

export function InspectionForm({ path, routed = false, schedule, title }: {
  path: string;
  routed?: boolean;
  schedule?: MaintenanceSchedule;
  title: string;
}) {
  const { user } = useSession();
  const { enqueue } = useOffline();
  const account = user?.id;
  const [initial] = useState(() => {
    try {
      return { draft: account ? readDraft(account, path) : undefined };
    } catch (error) {
      return { problem: errorMessage(error) };
    }
  });
  const [form, setForm] = useState(() => initial.draft?.form ?? emptyDraft(routed));
  const current = useRef(form);
  const [photos, setPhotos] = useState<PhotoDraft[]>(() => initial.draft?.photos.map((base64) => ({
    base64, uri: 'data:image/jpeg;base64,' + base64,
  })) ?? []);
  const photoDraft = useRef(photos);
  const photoWriteFailed = useRef(false);
  const [showReadings, setShowReadings] = useState(form.pumps.length > 0);
  const [showEquipment, setShowEquipment] = useState(false);
  const [activeChecklist, setActiveChecklist] = useState<ChecklistGroup>();
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | undefined>(
    initial.problem ? { message: initial.problem, error: true } : undefined,
  );
  const [draftStatus, setDraftStatus] = useState(initial.draft ? 'Draft restored from this phone.' : '');
  const [storageProblem, setStorageProblem] = useState<string | undefined>(initial.problem);
  const { condition, notes, includeMaintenance, serviceType, checklist, pumps, equipment } = form;
  const maintenance = routed || includeMaintenance;
  const exceptionMode = Boolean(routed && form.exceptionMode);
  const monthlyComplete = monthlyChecklistItems.every(({ id }) => checklist[id]);

  function update(next: Partial<VisitDraft>) {
    if (!account) return;
    current.current = { ...current.current, ...next };
    setForm(current.current);
    try {
      if (photoWriteFailed.current) {
        writeDraftPhotos(account, path, current.current, photoDraft.current.map(({ base64 }) => base64));
        photoWriteFailed.current = false;
      } else {
        writeDraft(account, path, current.current);
      }
      setDraftStatus('Draft saved on this phone.');
      setStorageProblem(undefined);
    } catch {
      setStorageProblem('This phone could not save the draft. Keep this screen open and try again.');
    }
  }

  function updatePhotos(next: PhotoDraft[]) {
    if (!account) return;
    photoDraft.current = next;
    setPhotos(next);
    try {
      writeDraftPhotos(account, path, current.current, next.map(({ base64 }) => base64));
      photoWriteFailed.current = false;
      setDraftStatus('Draft saved on this phone.');
      setStorageProblem(undefined);
    } catch {
      photoWriteFailed.current = true;
      setStorageProblem('This phone could not save the photos. Keep this screen open and try again.');
    }
  }

  function submit() {
    if (preparingPhotos) return;
    if (!exceptionMode && routed && condition && !monthlyComplete) {
      setFeedback(undefined);
      setActiveChecklist('routine');
      return;
    }
    try {
      const form = current.current;
      if (exceptionMode && !form.exceptionReason) throw new Error('Choose why the station could not be serviced.');
      if (exceptionMode && form.exceptionReason === 'other' && !form.exceptionNotes?.trim()) {
        throw new Error('Add a note when you select Other reason.');
      }
      const input = exceptionMode && form.exceptionReason
        ? { exceptionReason: form.exceptionReason, notes: form.exceptionNotes?.trim() ?? '' }
        : inspectionInput({ ...form, serviceType: maintenance ? form.serviceType : undefined }, routed);
      enqueue({ path, title, input, form, photos: photoDraft.current.map(({ base64 }) => base64) });
      photoDraft.current = [];
      photoWriteFailed.current = false;
      current.current = emptyDraft(routed);
      setForm(current.current);
      setPhotos([]);
      setShowReadings(false);
      setShowEquipment(false);
      setDraftStatus('');
      setStorageProblem(undefined);
      setFeedback({ message: 'Saved on this phone. Check Visit uploads for sync status.', error: false });
    } catch (error) {
      setFeedback({ message: errorMessage(error), error: true });
    }
  }

  function addPump() {
    if (pumps.length >= pumpLimit) return;
    const id = Math.max(0, ...pumps.map((pump) => pump.id)) + 1;
    update({ pumps: [...pumps, { id, label: 'Pump ' + id, previousRunHours: '', runHours: '', amperage: '', voltage: '' }] });
  }

  function updatePump(id: number, field: Exclude<keyof PumpDraft, 'id'>, value: string) {
    update({ pumps: current.current.pumps.map((pump) => pump.id === id ? { ...pump, [field]: value } : pump) });
  }

  function updateChecklist(id: ChecklistItem, result: CheckResult) {
    update({ checklist: { ...current.current.checklist, [id]: result } });
  }

  if (exceptionMode) {
    return (
      <View style={styles.form}>
        <Panel>
          <Title section>Station couldn’t be serviced</Title>
          <Copy muted>The office can schedule a return visit after this report syncs.</Copy>
          <ChoiceGroup label="Reason (required)" options={exceptionOptions} value={form.exceptionReason}
            onChange={(exceptionReason) => update({ exceptionReason })} compact />
          <Field label={form.exceptionReason === 'other' ? 'Notes for the office (required)' : 'Notes for the office (optional)'} multiline maxLength={4000} value={form.exceptionNotes ?? ''}
            onChangeText={(exceptionNotes) => update({ exceptionNotes })} />
        </Panel>
        <VisitPhotoInput photos={photos} onChange={updatePhotos} onPreparing={setPreparingPhotos} disabled={false} />
        <Panel>
          {storageProblem ? <Status message={storageProblem} error /> : draftStatus ? <Copy muted>{draftStatus}</Copy> : null}
          {feedback && <Status {...feedback} />}
          <Action label="Save exception" icon={Save} disabled={preparingPhotos} onPress={submit} />
          <Action label="Back to PM checklist" secondary disabled={preparingPhotos} onPress={() => {
            setFeedback(undefined);
            update({ exceptionMode: false });
          }} />
        </Panel>
      </View>
    );
  }

  return (
    <View style={styles.form}>
      {storageProblem ? <Status message={storageProblem} error /> : draftStatus ? <Copy muted>{draftStatus}</Copy> : null}
      {routed && (
        <Action label="Couldn’t service this station" icon={CircleAlert} secondary disabled={preparingPhotos} onPress={() => {
          setFeedback(undefined);
          update({ exceptionMode: true });
        }} />
      )}
      {routed && <MaintenanceChecks schedule={schedule} checklist={checklist} required onOpen={setActiveChecklist} />}
      {!routed && !maintenance && schedule && <MaintenanceChecks schedule={schedule} />}
      <Panel>
        <Title section>{routed ? 'Visit details' : 'Log an inspection'}</Title>
        {routed && <Copy muted>{SERVICE_TYPE_LABELS.preventive_maintenance}</Copy>}
        <ChoiceGroup label="Station condition (required)" options={conditionOptions} value={condition} onChange={(condition) => update({ condition })} compact />
        {!routed && (
          <>
            <Action
              label={includeMaintenance ? 'Use general inspection' : 'Add maintenance details'}
              onPress={() => update({ includeMaintenance: !includeMaintenance })}
              secondary

            />
            {includeMaintenance && (
              <ChoiceGroup label="Service type" options={serviceOptions} value={serviceType} onChange={(serviceType) => update({ serviceType })} compact />
            )}
          </>
        )}
      </Panel>

      {maintenance && !routed && <MaintenanceChecks schedule={schedule} checklist={checklist} onOpen={setActiveChecklist} />}
      {activeChecklist && <VisitChecklist key={activeChecklist} group={activeChecklist}
        checklist={checklist} onChange={updateChecklist} onClose={() => setActiveChecklist(undefined)} />}

      {maintenance && (
        <Panel>
          <Title section>Pump readings and equipment</Title>
          <Copy muted>{pumps.length ? `${pumps.length} ${pumps.length === 1 ? 'pump' : 'pumps'} added` : 'Optional'}</Copy>
          <Action label={showReadings ? 'Hide pump details' : 'Open pump details'} icon={Gauge} secondary
            accessibilityState={{ expanded: showReadings }} onPress={() => setShowReadings((visible) => !visible)} />
          {showReadings && (
            <>
              {pumps.map((pump) => (
                <View key={pump.id} style={styles.pump}>
                  <Field
                    label="Pump label"
                    accessibilityHint={`Reading ${pump.id}`}
                    value={pump.label}
                    onChangeText={(value) => updatePump(pump.id, 'label', value)}
                    maxLength={48}

                  />
                  {pumpFields.map((field) => (
                    <Field
                      key={field.id}
                      label={field.label}
                      accessibilityHint={pump.label || `Reading ${pump.id}`}
                      value={pump[field.id]}
                      onChangeText={(value) => updatePump(pump.id, field.id, value)}
                      inputMode="decimal"

                    />
                  ))}
                  <Action
                    label="Remove reading"
                    accessibilityLabel={`Remove reading for ${pump.label || `pump ${pump.id}`}`}
                    secondary

                    onPress={() => update({ pumps: pumps.filter(({ id }) => id !== pump.id) })}
                  />
                </View>
              ))}
              {pumps.length < pumpLimit && <Action label="Add pump readings" icon={Plus} secondary onPress={addPump} />}
              <Action
                label={showEquipment ? 'Hide equipment details' : 'Show equipment details'}
                accessibilityState={{ expanded: showEquipment }}
                secondary
                onPress={() => setShowEquipment((visible) => !visible)}
              />
              {showEquipment && (
                <View style={styles.pump}>
                  <Field
                    label="Pump brand"
                    value={equipment.brand}
                    onChangeText={(brand) => update({ equipment: { ...equipment, brand } })}
                    maxLength={120}

                  />
                  {equipmentFields.map((field) => (
                    <Field
                      key={field.id}
                      label={field.label}
                      value={equipment[field.id]}
                      onChangeText={(value) => update({ equipment: { ...equipment, [field.id]: value } })}
                      inputMode={field.inputMode}

                    />
                  ))}
                </View>
              )}
            </>
          )}
        </Panel>
      )}

      <VisitPhotoInput photos={photos} onChange={updatePhotos} onPreparing={setPreparingPhotos} disabled={false} />
      <Panel>
        <Field label="Notes (optional)" multiline maxLength={4000} value={notes} onChangeText={(notes) => update({ notes })} />
        {feedback && <Status {...feedback} />}
        {routed && !monthlyComplete && (
          <Action label="Review unanswered monthly checks" icon={ClipboardList} secondary onPress={() => setActiveChecklist('routine')} />
        )}
        <Action
          label={routed ? 'Save PM visit' : 'Save inspection'}
          disabled={preparingPhotos}
          icon={Save}
          onPress={submit}
        />
      </Panel>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16 },
  pump: { borderColor: colors.divider, borderWidth: 1, borderRadius: 12, padding: 12, gap: 12 },
});
