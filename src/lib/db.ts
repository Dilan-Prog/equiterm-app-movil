/**
 * BASE LOCAL (SQLite cifrada con SQLCipher)
 * ---------------------------------------------------------------------------
 * Datos de «Más módulos» para usarlos sin internet: registros por módulo
 * (row/detail/version), valores para editar, esquemas de formulario,
 * catálogos de opciones y estado de sincronización.
 *
 * - Cifrado: `expo-sqlite` con `useSQLCipher: true` (app.json). La llave (32
 *   bytes aleatorios de `expo-crypto`) se guarda en `expo-secure-store` y se
 *   aplica con `PRAGMA key` justo después de abrir.
 * - Si el binario no trae SQLCipher (Expo Go) `PRAGMA cipher_version` no
 *   devuelve nada: en desarrollo se usa sin cifrar (aviso en consola); en una
 *   compilación de producción se usa una base EN MEMORIA para no dejar RFC ni
 *   datos de clientes en claro en el disco.
 * - Si la base no abre con la llave (p. ej. se creó sin cifrar en Expo Go) se
 *   borra y se crea de nuevo: es solo caché, la Bandeja vive en AsyncStorage.
 * - Al cerrar sesión se vacía (`wipeLocalDb`, lo llama `clearCache`).
 */
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import type { ModuleRecordDetail, ModuleRecordSummary } from '../api/types';
import type { CatalogOption, FormSchema, RecordValues } from '../api/forms';

const DB_NAME = 'equiterm-local.db';
const KEY_NAME = 'equiterm.db.key.v1';
const SCHEMA_VERSION = 1;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let encrypted = false;
const changeListeners = new Set<(module: string) => void>();

/* ------------------------------------------------------------------ */
/* Apertura                                                            */
/* ------------------------------------------------------------------ */

async function getKey(): Promise<string> {
  let key: string | null = null;
  try {
    key = await SecureStore.getItemAsync(KEY_NAME);
  } catch {
    key = null;
  }
  if (key && /^[0-9a-f]{64}$/.test(key)) return key;
  const bytes = Crypto.getRandomBytes(32);
  key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(KEY_NAME, key);
  return key;
}

async function migrate(db: SQLite.SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current >= SCHEMA_VERSION) return;
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS module_records (
      module TEXT NOT NULL,
      id TEXT NOT NULL,
      row TEXT,
      detail TEXT,
      version TEXT,
      server_row TEXT,
      server_detail TEXT,
      server_version TEXT,
      search TEXT,
      sort_date TEXT,
      pending INTEGER NOT NULL DEFAULT 0,
      is_local INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0,
      client_id TEXT,
      pending_values TEXT,
      updated_local INTEGER,
      PRIMARY KEY (module, id)
    );
    CREATE INDEX IF NOT EXISTS idx_records_module ON module_records (module, deleted, sort_date);
    CREATE TABLE IF NOT EXISTS record_values (
      module TEXT NOT NULL,
      id TEXT NOT NULL,
      vals TEXT NOT NULL,
      version TEXT,
      actions TEXT,
      saved_at INTEGER NOT NULL,
      PRIMARY KEY (module, id)
    );
    CREATE TABLE IF NOT EXISTS form_schemas (
      module TEXT PRIMARY KEY NOT NULL,
      schema_version TEXT,
      schema TEXT,
      unavailable INTEGER NOT NULL DEFAULT 0,
      saved_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS catalog_options (
      module TEXT NOT NULL,
      field TEXT NOT NULL,
      value TEXT NOT NULL,
      label TEXT NOT NULL,
      subtitle TEXT,
      search TEXT,
      saved_at INTEGER NOT NULL,
      PRIMARY KEY (module, field, value)
    );
    CREATE TABLE IF NOT EXISTS sync_state (
      module TEXT PRIMARY KEY NOT NULL,
      desde TEXT,
      last_sync INTEGER,
      last_prune INTEGER,
      unsupported INTEGER NOT NULL DEFAULT 0,
      last_error TEXT
    );
    PRAGMA user_version = ${SCHEMA_VERSION};
  `);
}

async function openEncrypted(): Promise<SQLite.SQLiteDatabase> {
  const key = await getKey();
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  const cipher = await db.getFirstAsync<{ cipher_version?: string }>('PRAGMA cipher_version').catch(() => null);
  encrypted = !!cipher;
  if (!encrypted) {
    if (!__DEV__) {
      // Binario sin SQLCipher en producción: no guardar datos sensibles en claro.
      await db.closeAsync().catch(() => undefined);
      const mem = await SQLite.openDatabaseAsync(':memory:');
      await migrate(mem);
      return mem;
    }
    console.warn('[db] SQLCipher no disponible (¿Expo Go?): la base local NO está cifrada.');
  } else {
    // La llave es hexadecimal (64 caracteres): sin riesgo de inyección.
    await db.execAsync(`PRAGMA key = "x'${key}'"`);
  }
  // Fuerza la lectura: si la llave no corresponde, falla aquí.
  await db.getFirstAsync('SELECT count(*) AS n FROM sqlite_master');
  await migrate(db);
  return db;
}

/** Base local (single-flight). */
export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      try {
        return await openEncrypted();
      } catch (e) {
        console.warn('[db] No se pudo abrir la base local; se recrea.', e);
        try {
          await SQLite.deleteDatabaseAsync(DB_NAME);
        } catch {
          // ignorar
        }
        return openEncrypted();
      }
    })().catch((e) => {
      dbPromise = null;
      throw e;
    });
  }
  return dbPromise;
}

/** true si la base está cifrada con SQLCipher. */
export function isDbEncrypted(): boolean {
  return encrypted;
}

/** Vacía todos los datos locales (cerrar sesión / «Borrar datos sin conexión»). */
export async function wipeLocalDb(): Promise<void> {
  try {
    const db = await getDb();
    await db.execAsync(`
      DELETE FROM module_records;
      DELETE FROM record_values;
      DELETE FROM form_schemas;
      DELETE FROM catalog_options;
      DELETE FROM sync_state;
    `);
    notify('*');
  } catch {
    // ignorar
  }
}

/* ------------------------------------------------------------------ */
/* Cambios (para refrescar pantallas)                                  */
/* ------------------------------------------------------------------ */

/** Suscribirse a cambios de registros de un módulo (`*` = todos). */
export function onLocalChange(listener: (module: string) => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

export function notify(module: string) {
  for (const l of changeListeners) {
    try {
      l(module);
    } catch {
      // ignorar
    }
  }
}

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function parse<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

function searchText(row: Partial<ModuleRecordSummary> | null | undefined, id: string): string {
  if (!row) return id;
  return normalizeText([row.title, row.subtitle, row.status_label, row.status, id].filter(Boolean).join(' '));
}

/* ------------------------------------------------------------------ */
/* Registros                                                           */
/* ------------------------------------------------------------------ */

export interface LocalRecord {
  module: string;
  id: string;
  row: ModuleRecordSummary;
  detail: ModuleRecordDetail | null;
  version: string | null;
  serverVersion: string | null;
  pending: boolean;
  isLocal: boolean;
  deleted: boolean;
  clientId: string | null;
  pendingValues: Record<string, unknown> | null;
}

interface RecordRow {
  module: string;
  id: string;
  row: string | null;
  detail: string | null;
  version: string | null;
  server_version: string | null;
  pending: number;
  is_local: number;
  deleted: number;
  client_id: string | null;
  pending_values: string | null;
}

function toLocal(r: RecordRow): LocalRecord {
  return {
    module: r.module,
    id: r.id,
    row: parse<ModuleRecordSummary>(r.row) ?? { id: r.id, title: `Registro #${r.id}` },
    detail: parse<ModuleRecordDetail>(r.detail),
    version: r.version,
    serverVersion: r.server_version,
    pending: !!r.pending,
    isLocal: !!r.is_local,
    deleted: !!r.deleted,
    clientId: r.client_id,
    pendingValues: parse<Record<string, unknown>>(r.pending_values),
  };
}

export interface ServerRecordInput {
  id: string | number;
  version: string | null;
  row: ModuleRecordSummary | null | undefined;
  detail: ModuleRecordDetail | null | undefined;
}

/**
 * Guarda registros que vienen del servidor. Siempre actualiza la copia del
 * servidor (`server_*`); la copia visible solo si no hay cambios pendientes
 * en la Bandeja para ese registro (si no, se perderían los cambios optimistas).
 * `detail` nulo conserva el detalle anterior.
 */
export async function upsertServerRecords(module: string, items: ServerRecordInput[]): Promise<void> {
  if (!items.length) return;
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const it of items) {
      const id = String(it.id);
      const row = it.row ? { ...it.row, id: it.row.id ?? it.id } : { id: it.id, title: `Registro #${id}` };
      const rowJson = JSON.stringify(row);
      const detailJson = it.detail ? JSON.stringify(it.detail) : null;
      await db.runAsync(
        `INSERT INTO module_records (module, id, row, detail, version, server_row, server_detail, server_version, search, sort_date, pending, is_local, deleted)
         VALUES ($m, $id, $row, $detail, $v, $row, $detail, $v, $search, $date, 0, 0, 0)
         ON CONFLICT(module, id) DO UPDATE SET
           server_row = $row,
           server_detail = COALESCE($detail, server_detail),
           server_version = $v,
           row = CASE WHEN pending = 1 THEN row ELSE $row END,
           detail = CASE WHEN pending = 1 THEN detail ELSE COALESCE($detail, detail) END,
           version = CASE WHEN pending = 1 THEN version ELSE $v END,
           search = CASE WHEN pending = 1 THEN search ELSE $search END,
           sort_date = CASE WHEN pending = 1 THEN sort_date ELSE $date END,
           deleted = CASE WHEN pending = 1 THEN deleted ELSE 0 END`,
        {
          $m: module,
          $id: id,
          $row: rowJson,
          $detail: detailJson,
          $v: it.version ?? null,
          $search: searchText(row, id),
          $date: row.date ?? '',
        },
      );
    }
  });
  notify(module);
}

/** Registro confirmado por el servidor después de una escritura: reemplaza la copia visible. */
export async function confirmServerRecord(
  module: string,
  item: ServerRecordInput,
  opts: { replaceLocalId?: string; stillPending?: boolean } = {},
): Promise<void> {
  const db = await getDb();
  const id = String(item.id);
  const prev = await db.getFirstAsync<RecordRow & { server_detail: string | null }>(
    'SELECT * FROM module_records WHERE module = ? AND id = ?',
    module,
    id,
  );
  const row = item.row ? { ...item.row, id: item.row.id ?? item.id } : (parse<ModuleRecordSummary>(prev?.row) ?? { id, title: `Registro #${id}` });
  const rowJson = JSON.stringify(row);
  const detailJson = item.detail ? JSON.stringify(item.detail) : (prev?.server_detail ?? prev?.detail ?? null);
  await db.withTransactionAsync(async () => {
    if (opts.replaceLocalId) {
      await db.runAsync('DELETE FROM module_records WHERE module = ? AND id = ?', module, opts.replaceLocalId);
      await db.runAsync('DELETE FROM record_values WHERE module = ? AND id = ?', module, opts.replaceLocalId);
    }
    await db.runAsync(
      `INSERT OR REPLACE INTO module_records
        (module, id, row, detail, version, server_row, server_detail, server_version, search, sort_date, pending, is_local, deleted, client_id, pending_values, updated_local)
       VALUES ($m, $id, $row, $detail, $v, $row, $detail, $v, $search, $date, $pending, 0, 0, NULL, NULL, $now)`,
      {
        $m: module,
        $id: id,
        $row: rowJson,
        $detail: detailJson,
        $v: item.version ?? null,
        $search: searchText(row, id),
        $date: row.date ?? '',
        $pending: opts.stillPending ? 1 : 0,
        $now: Date.now(),
      },
    );
    // Los valores guardados para editar ya no corresponden a la versión nueva.
    await db.runAsync('DELETE FROM record_values WHERE module = ? AND id = ?', module, id);
  });
  notify(module);
}

/**
 * Detalle leído en línea (`GET /modulos/{m}/{id}`): actualiza la copia del
 * servidor y la visible (si no hay pendientes) sin tocar la versión.
 */
export async function saveServerDetail(module: string, id: string, detail: ModuleRecordDetail): Promise<void> {
  const db = await getDb();
  const row: ModuleRecordSummary = {
    id: detail.id ?? id,
    title: detail.title,
    subtitle: detail.subtitle ?? null,
    status: detail.status ?? null,
    status_label: detail.status_label ?? null,
    amount: detail.amount ?? null,
    amount_label: detail.amount_label ?? null,
    amount_type: detail.amount_type ?? null,
    date: detail.date ?? null,
  };
  const rowJson = JSON.stringify(row);
  const detailJson = JSON.stringify(detail);
  await db.runAsync(
    `INSERT INTO module_records (module, id, row, detail, server_row, server_detail, search, sort_date, pending, is_local, deleted)
     VALUES ($m, $id, $row, $detail, $row, $detail, $search, $date, 0, 0, 0)
     ON CONFLICT(module, id) DO UPDATE SET
       server_row = $row, server_detail = $detail,
       row = CASE WHEN pending = 1 THEN row ELSE $row END,
       detail = CASE WHEN pending = 1 THEN detail ELSE $detail END,
       search = CASE WHEN pending = 1 THEN search ELSE $search END`,
    { $m: module, $id: id, $row: rowJson, $detail: detailJson, $search: searchText(row, id), $date: row.date ?? '' },
  );
  notify(module);
}

/** Cambio optimista mientras la operación espera en la Bandeja. */
export async function applyOptimistic(
  module: string,
  id: string,
  change: {
    row?: ModuleRecordSummary;
    detail?: ModuleRecordDetail | null;
    pendingValues?: Record<string, unknown> | null;
    deleted?: boolean;
    isLocal?: boolean;
    clientId?: string | null;
  },
): Promise<void> {
  const db = await getDb();
  const prev = await db.getFirstAsync<RecordRow>('SELECT * FROM module_records WHERE module = ? AND id = ?', module, id);
  const row = change.row ?? parse<ModuleRecordSummary>(prev?.row) ?? { id, title: `Registro #${id}` };
  const detail = change.detail !== undefined ? change.detail : parse<ModuleRecordDetail>(prev?.detail);
  await db.runAsync(
    `INSERT INTO module_records (module, id, row, detail, version, search, sort_date, pending, is_local, deleted, client_id, pending_values, updated_local)
     VALUES ($m, $id, $row, $detail, NULL, $search, $date, 1, $local, $deleted, $cid, $pv, $now)
     ON CONFLICT(module, id) DO UPDATE SET
       row = $row, detail = $detail, search = $search, pending = 1,
       deleted = $deleted,
       pending_values = COALESCE($pv, pending_values),
       updated_local = $now`,
    {
      $m: module,
      $id: id,
      $row: JSON.stringify(row),
      $detail: detail ? JSON.stringify(detail) : null,
      $search: searchText(row, id),
      $date: row.date ?? new Date().toISOString(),
      $local: change.isLocal ? 1 : prev?.is_local ?? 0,
      $deleted: change.deleted ? 1 : 0,
      $cid: change.clientId ?? prev?.client_id ?? null,
      $pv: change.pendingValues ? JSON.stringify(change.pendingValues) : null,
      $now: Date.now(),
    },
  );
  notify(module);
}

/**
 * Descarta los cambios optimistas: vuelve a la copia del servidor
 * (o borra el registro si solo existía en el teléfono).
 */
export async function revertOptimistic(module: string, id: string): Promise<void> {
  const db = await getDb();
  const prev = await db.getFirstAsync<RecordRow & { server_row: string | null }>(
    'SELECT * FROM module_records WHERE module = ? AND id = ?',
    module,
    id,
  );
  if (!prev) return;
  if (prev.is_local || !prev.server_row) {
    await db.runAsync('DELETE FROM module_records WHERE module = ? AND id = ?', module, id);
  } else {
    await db.runAsync(
      `UPDATE module_records SET row = server_row, detail = COALESCE(server_detail, detail), version = server_version,
         pending = 0, deleted = 0, pending_values = NULL, search = $search
       WHERE module = $m AND id = $id`,
      { $m: module, $id: id, $search: searchText(parse<ModuleRecordSummary>(prev.server_row), id) },
    );
  }
  notify(module);
}

/** Quita la marca de pendiente (sin tocar datos). */
export async function clearPending(module: string, id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE module_records SET pending = 0, pending_values = NULL WHERE module = ? AND id = ?', module, id);
  notify(module);
}

export async function deleteLocalRecord(module: string, id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM module_records WHERE module = ? AND id = ?', module, id);
  await db.runAsync('DELETE FROM record_values WHERE module = ? AND id = ?', module, id);
  notify(module);
}

export async function getLocalRecord(module: string, id: string): Promise<LocalRecord | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<RecordRow>('SELECT * FROM module_records WHERE module = ? AND id = ?', module, id);
  return r ? toLocal(r) : null;
}

/** Registros visibles de un módulo (búsqueda local sin acentos). Locales primero, luego por fecha. */
export async function listLocalRecords(
  module: string,
  opts: { search?: string; limit?: number; offset?: number } = {},
): Promise<{ items: LocalRecord[]; total: number }> {
  const db = await getDb();
  const q = normalizeText(opts.search ?? '');
  const where = `module = $m AND deleted = 0${q ? ' AND search LIKE $q' : ''}`;
  const params: Record<string, string | number> = { $m: module };
  if (q) params.$q = `%${q.replace(/[%_]/g, ' ')}%`;
  const total = (await db.getFirstAsync<{ n: number }>(`SELECT count(*) AS n FROM module_records WHERE ${where}`, params))?.n ?? 0;
  const rows = await db.getAllAsync<RecordRow>(
    `SELECT * FROM module_records WHERE ${where}
     ORDER BY is_local DESC, sort_date DESC, CAST(id AS INTEGER) DESC
     LIMIT $limit OFFSET $offset`,
    { ...params, $limit: opts.limit ?? 50, $offset: opts.offset ?? 0 },
  );
  return { items: rows.map(toLocal), total };
}

export async function countLocalRecords(module: string): Promise<number> {
  const db = await getDb();
  return (await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM module_records WHERE module = ?', module))?.n ?? 0;
}

/** Poda: borra los registros del servidor que ya no existen (nunca los pendientes ni los locales). */
export async function pruneRecords(module: string, keepIds: string[]): Promise<number> {
  const db = await getDb();
  const keep = new Set(keepIds);
  const rows = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM module_records WHERE module = ? AND pending = 0 AND is_local = 0',
    module,
  );
  const gone = rows.map((r) => r.id).filter((id) => !keep.has(id));
  if (!gone.length) return 0;
  await db.withTransactionAsync(async () => {
    for (const id of gone) {
      await db.runAsync('DELETE FROM module_records WHERE module = ? AND id = ?', module, id);
      await db.runAsync('DELETE FROM record_values WHERE module = ? AND id = ?', module, id);
    }
  });
  notify(module);
  return gone.length;
}

/* ------------------------------------------------------------------ */
/* Valores para editar                                                 */
/* ------------------------------------------------------------------ */

export async function saveRecordValues(module: string, id: string, v: RecordValues): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO record_values (module, id, vals, version, actions, saved_at) VALUES (?, ?, ?, ?, ?, ?)',
    module,
    id,
    JSON.stringify(v.values ?? {}),
    v.version ?? null,
    JSON.stringify(v.actions ?? []),
    Date.now(),
  );
}

export async function getRecordValues(module: string, id: string): Promise<(RecordValues & { savedAt: number }) | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ vals: string; version: string | null; actions: string | null; saved_at: number }>(
    'SELECT vals, version, actions, saved_at FROM record_values WHERE module = ? AND id = ?',
    module,
    id,
  );
  if (!r) return null;
  return {
    values: parse<Record<string, unknown>>(r.vals) ?? {},
    version: r.version,
    actions: parse<RecordValues['actions']>(r.actions) ?? [],
    savedAt: r.saved_at,
  };
}

/* ------------------------------------------------------------------ */
/* Esquemas                                                            */
/* ------------------------------------------------------------------ */

export async function saveSchema(module: string, schema: FormSchema | null): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO form_schemas (module, schema_version, schema, unavailable, saved_at) VALUES (?, ?, ?, ?, ?)',
    module,
    schema?.schema_version ?? null,
    schema ? JSON.stringify(schema) : null,
    schema ? 0 : 1,
    Date.now(),
  );
}

/** `undefined` = nunca se descargó · `null` = el módulo no es escribible. */
export async function getSchema(module: string): Promise<FormSchema | null | undefined> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ schema: string | null; unavailable: number }>(
    'SELECT schema, unavailable FROM form_schemas WHERE module = ?',
    module,
  );
  if (!r) return undefined;
  if (r.unavailable) return null;
  return parse<FormSchema>(r.schema) ?? undefined;
}

/* ------------------------------------------------------------------ */
/* Catálogos                                                           */
/* ------------------------------------------------------------------ */

export async function saveCatalogOptions(module: string, field: string, options: CatalogOption[]): Promise<void> {
  if (!options.length) return;
  const db = await getDb();
  const now = Date.now();
  await db.withTransactionAsync(async () => {
    for (const o of options) {
      if (o?.value === undefined || o?.value === null) continue;
      await db.runAsync(
        'INSERT OR REPLACE INTO catalog_options (module, field, value, label, subtitle, search, saved_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        module,
        field,
        String(o.value),
        String(o.label ?? o.value),
        o.subtitle ?? null,
        normalizeText(`${o.label ?? ''} ${o.subtitle ?? ''}`),
        now,
      );
    }
  });
}

export async function searchCatalogOptions(module: string, field: string, q: string, limit = 50): Promise<CatalogOption[]> {
  const db = await getDb();
  const term = normalizeText(q);
  const rows = term
    ? await db.getAllAsync<{ value: string; label: string; subtitle: string | null }>(
        'SELECT value, label, subtitle FROM catalog_options WHERE module = ? AND field = ? AND search LIKE ? ORDER BY label LIMIT ?',
        module,
        field,
        `%${term.replace(/[%_]/g, ' ')}%`,
        limit,
      )
    : await db.getAllAsync<{ value: string; label: string; subtitle: string | null }>(
        'SELECT value, label, subtitle FROM catalog_options WHERE module = ? AND field = ? ORDER BY label LIMIT ?',
        module,
        field,
        limit,
      );
  return rows.map((r) => ({ value: r.value, label: r.label, subtitle: r.subtitle }));
}

export async function getCatalogLabels(module: string, field: string, values: string[]): Promise<Record<string, CatalogOption>> {
  if (!values.length) return {};
  const db = await getDb();
  const out: Record<string, CatalogOption> = {};
  for (const v of values) {
    const r = await db.getFirstAsync<{ value: string; label: string; subtitle: string | null }>(
      'SELECT value, label, subtitle FROM catalog_options WHERE module = ? AND field = ? AND value = ?',
      module,
      field,
      v,
    );
    if (r) out[v] = { value: r.value, label: r.label, subtitle: r.subtitle };
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Estado de sincronización                                            */
/* ------------------------------------------------------------------ */

export interface SyncState {
  module: string;
  desde: string | null;
  lastSync: number | null;
  lastPrune: number | null;
  unsupported: boolean;
  lastError: string | null;
}

export async function getSyncState(module: string): Promise<SyncState | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<{
    module: string;
    desde: string | null;
    last_sync: number | null;
    last_prune: number | null;
    unsupported: number;
    last_error: string | null;
  }>('SELECT * FROM sync_state WHERE module = ?', module);
  if (!r) return null;
  return {
    module: r.module,
    desde: r.desde,
    lastSync: r.last_sync,
    lastPrune: r.last_prune,
    unsupported: !!r.unsupported,
    lastError: r.last_error,
  };
}

export async function saveSyncState(module: string, s: Partial<Omit<SyncState, 'module'>>): Promise<void> {
  const db = await getDb();
  const prev = await getSyncState(module);
  const next = {
    desde: s.desde !== undefined ? s.desde : (prev?.desde ?? null),
    lastSync: s.lastSync !== undefined ? s.lastSync : (prev?.lastSync ?? null),
    lastPrune: s.lastPrune !== undefined ? s.lastPrune : (prev?.lastPrune ?? null),
    unsupported: s.unsupported !== undefined ? s.unsupported : (prev?.unsupported ?? false),
    lastError: s.lastError !== undefined ? s.lastError : (prev?.lastError ?? null),
  };
  await db.runAsync(
    'INSERT OR REPLACE INTO sync_state (module, desde, last_sync, last_prune, unsupported, last_error) VALUES (?, ?, ?, ?, ?, ?)',
    module,
    next.desde,
    next.lastSync,
    next.lastPrune,
    next.unsupported ? 1 : 0,
    next.lastError,
  );
}

export async function syncedModules(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ module: string }>('SELECT module FROM sync_state WHERE unsupported = 0');
  return rows.map((r) => r.module);
}
