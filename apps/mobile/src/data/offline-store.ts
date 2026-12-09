import type { Inspection, RouteExceptionReason, ServiceType } from '@pm/contracts';
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import type { EquipmentDraft, InspectionDraft, InspectionInput } from './inspection-input';

export type VisitDraft = InspectionDraft & {
  includeMaintenance: boolean;
  serviceType: ServiceType;
  equipment: EquipmentDraft;
  exceptionMode?: boolean;
  exceptionReason?: RouteExceptionReason;
  exceptionNotes?: string;
};

type VisitInput = InspectionInput | { exceptionReason: RouteExceptionReason; notes: string };

export type UploadState = 'queued' | 'blocked' | 'synced';

export interface LocalVisit {
  id: string;
  path: string;
  title: string;
  state: UploadState;
  savedAt: string;
  problem: string | null;
  inspection?: Inspection;
  exceptionReason?: RouteExceptionReason;
  exceptionNotes?: string;
}

type VisitRow = Omit<LocalVisit, 'inspection' | 'exceptionReason' | 'exceptionNotes'> & { result: string | null; input: string | null };

let database: SQLiteDatabase | undefined;

function db() {
  if (database) return database;
  const next = openDatabaseSync('maintenance-field.db');
  next.execSync('PRAGMA journal_mode = WAL');
  next.execSync(
    'CREATE TABLE IF NOT EXISTS drafts (' +
    'account TEXT NOT NULL, path TEXT NOT NULL, form TEXT NOT NULL, photos TEXT NOT NULL, ' +
    'PRIMARY KEY (account, path)); ' +
    'CREATE TABLE IF NOT EXISTS uploads (' +
    'account TEXT NOT NULL, id TEXT NOT NULL, path TEXT NOT NULL, title TEXT NOT NULL, ' +
    'savedAt TEXT NOT NULL, state TEXT NOT NULL, form TEXT, input TEXT, photos TEXT, problem TEXT, result TEXT, ' +
    'PRIMARY KEY (account, id)); ' +
    'CREATE INDEX IF NOT EXISTS uploads_by_state ON uploads (account, state, savedAt); ' +
    'CREATE TABLE IF NOT EXISTS responses (' +
    'account TEXT NOT NULL, path TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (account, path));',
  );
  database = next;
  return next;
}

export function readDraft(account: string, path: string) {
  const row = db().getFirstSync<{ form: string; photos: string }>(
    'SELECT form, photos FROM drafts WHERE account = ? AND path = ?', account, path,
  );
  return row ? { form: JSON.parse(row.form) as VisitDraft, photos: JSON.parse(row.photos) as string[] } : undefined;
}

export function writeDraft(account: string, path: string, form: VisitDraft) {
  db().runSync(
    "INSERT INTO drafts (account, path, form, photos) VALUES (?, ?, ?, '[]') " +
    'ON CONFLICT (account, path) DO UPDATE SET form = excluded.form',
    account, path, JSON.stringify(form),
  );
}

export function writeDraftPhotos(account: string, path: string, form: VisitDraft, photos: string[]) {
  db().runSync(
    'INSERT INTO drafts (account, path, form, photos) VALUES (?, ?, ?, ?) ' +
    'ON CONFLICT (account, path) DO UPDATE SET form = excluded.form, photos = excluded.photos',
    account, path, JSON.stringify(form), JSON.stringify(photos),
  );
}

export function queueVisit(account: string, item: {
  path: string; title: string; input: VisitInput; form: VisitDraft; photos: string[];
}) {
  const connection = db();
  connection.withTransactionSync(() => {
    const { path, title, input, form, photos } = item;
    if (path.startsWith('/routes/') && connection.getFirstSync(
      "SELECT id FROM uploads WHERE account = ? AND path = ? AND state IN ('queued', 'blocked')",
      account, path,
    )) throw new Error('This station already has a visit saved on this phone.');

    connection.runSync(
      "INSERT INTO uploads (account, id, path, title, savedAt, state, form, input, photos) " +
      "VALUES (?, lower(hex(randomblob(16))), ?, ?, ?, 'queued', ?, ?, ?)",
      account, path, title, new Date().toISOString(), JSON.stringify(form), JSON.stringify(input), JSON.stringify(photos),
    );
    connection.runSync('DELETE FROM drafts WHERE account = ? AND path = ?', account, path);
  });
}

export function readVisits(account: string): LocalVisit[] {
  return db().getAllSync<VisitRow>(
    'SELECT id, path, title, savedAt, state, problem, result, input FROM uploads WHERE account = ? ORDER BY savedAt DESC, rowid DESC',
    account,
  ).map(({ result, input, ...row }) => {
    const inspection = result ? JSON.parse(result) as Inspection : undefined;
    const body = input ? JSON.parse(input) as VisitInput : undefined;
    const exceptionReason = inspection?.routeException?.reason ?? (body && 'exceptionReason' in body ? body.exceptionReason : undefined);
    return { ...row, inspection, exceptionReason, exceptionNotes: exceptionReason ? inspection?.notes ?? body?.notes : undefined };
  });
}

export function nextUpload(account: string) {
  const row = db().getFirstSync<{ id: string; path: string; savedAt: string; input: string; photos: string }>(
    "SELECT id, path, savedAt, input, photos FROM uploads WHERE account = ? AND state = 'queued' ORDER BY savedAt, rowid LIMIT 1",
    account,
  );
  if (!row) return undefined;
  return {
    id: row.id,
    path: row.path,
    body: {
      ...JSON.parse(row.input) as VisitInput,
      photos: JSON.parse(row.photos) as string[],
      clientVisitId: row.id,
      recordedAt: row.savedAt,
    },
  };
}

export function finishUpload(account: string, id: string, inspection: Inspection) {
  db().runSync(
    "UPDATE uploads SET state = 'synced', result = ?, photos = NULL, input = NULL, form = NULL, problem = NULL WHERE account = ? AND id = ?",
    JSON.stringify(inspection), account, id,
  );
}

export function blockUpload(account: string, id: string, problem: string) {
  db().runSync("UPDATE uploads SET state = 'blocked', problem = ? WHERE account = ? AND id = ? AND state = 'queued'", problem, account, id);
}

export function retryUpload(account: string, id: string) {
  db().runSync("UPDATE uploads SET state = 'queued', problem = NULL WHERE account = ? AND id = ? AND state = 'blocked'", account, id);
}

export function reopenUpload(account: string, id: string) {
  const connection = db();
  connection.withTransactionSync(() => {
    const row = connection.getFirstSync<{ path: string; form: string; photos: string }>(
      "SELECT path, form, photos FROM uploads WHERE account = ? AND id = ? AND state = 'blocked'", account, id,
    );
    if (!row) return;
    if (connection.getFirstSync('SELECT path FROM drafts WHERE account = ? AND path = ?', account, row.path)) {
      throw new Error('There is already an unsaved draft for this station. Save that draft first.');
    }
    connection.runSync('INSERT INTO drafts (account, path, form, photos) VALUES (?, ?, ?, ?)', account, row.path, row.form, row.photos);
    connection.runSync('DELETE FROM uploads WHERE account = ? AND id = ?', account, id);
  });
}

export function readResponse<T>(account: string, path: string): T | undefined {
  const row = db().getFirstSync<{ body: string }>('SELECT body FROM responses WHERE account = ? AND path = ?', account, path);
  return row ? JSON.parse(row.body) as T : undefined;
}

export function writeResponse(account: string, path: string, body: unknown) {
  db().runSync(
    'INSERT INTO responses (account, path, body) VALUES (?, ?, ?) ON CONFLICT (account, path) DO UPDATE SET body = excluded.body',
    account, path, JSON.stringify(body),
  );
}

export function removeResponse(account: string, path: string) {
  db().runSync('DELETE FROM responses WHERE account = ? AND path = ?', account, path);
}
