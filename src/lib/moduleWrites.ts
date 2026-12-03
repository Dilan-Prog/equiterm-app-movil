/**
 * ESCRITURAS GENÉRICAS DE MÓDULOS (Bandeja de salida)
 * ---------------------------------------------------------------------------
 * Contrato: simari-calderas/docs/api-movil-escrituras.md (§ 3–6).
 *
 * - Tipo de item `module.create|update|delete|action` en la cola existente
 *   (src/lib/outbox.ts) con un manejador propio (`registerOutboxHandler`):
 *   cuerpo JSON `{data, base_version, occurred_at, client_id}` o multipart con
 *   `payload` (JSON) + `files[campo]` / `files[campo][]`; PUT con archivos va
 *   como POST + `_method=PUT`; DELETE lleva `?base_version=`.
 * - `Idempotency-Key` se genera al encolar y se reutiliza en cada reintento.
 *   Solo cambia cuando el usuario cambia el envío (422 corregido o «Mantener
 *   la mía» en un conflicto), porque el servidor rechaza la misma llave con
 *   otro cuerpo.
 * - `occurred_at` = momento de la acción en el teléfono. `X-Queued: 1` si se
 *   guardó sin conexión o es un reintento.
 * - Dependencias: las altas sin internet tienen id `local:<client_id>`; los
 *   campos relation que apuntan a ellas llevan `local:<client_id>` y el envío
 *   espera hasta que el padre se confirma; entonces se sustituye por el id real
 *   (mapa persistente `equiterm.outbox.idmap.v1`). Varios cambios del mismo
 *   registro salen en orden (FIFO) y el `base_version` se encadena.
 * - Errores (§ 5): 400/403/404/409/422 definitivos (409 con `retry_after` se
 *   reintenta); red/408/429/5xx se reintentan con backoff.
 * - Al confirmar: SQLite se actualiza con `data.row/detail/version` y el folio
 *   oficial (`title`). Mientras están en cola, los cambios se aplican de forma
 *   optimista en SQLite (marcados como pendientes).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import type { ModuleRecordDetail, ModuleRecordSummary } from '../api/types';
import type { WriteResponse } from '../api/forms';
import { isTokenExpired, notifyUnauthorized, SESSION_EXPIRED_MSG } from '../api/client';
import {
  applyOptimistic,
  confirmServerRecord,
  deleteLocalRecord,
  revertOptimistic,
  clearPending,
} from './db';
import {
  createIdempotencyKey,
  enqueue,
  flushOutbox,
  getOutboxSnapshot,
  loadOutbox,
  persistEntryFiles,
  readToken,
  registerOutboxHandler,
  removeOutboxItem,
  updateOutboxEntry,
  xhrSend,
  OUTBOX_MSG,
  type FailureDecision,
  type ModuleWriteMeta,
  type OutboxEntry,
  type SendOutcome,
  type XhrRequest,
} from './outbox';

export const LOCAL_PREFIX = 'local:';
const IDMAP_KEY = 'equiterm.outbox.idmap.v1';

export type ModuleOp = ModuleWriteMeta['op'];

export const MODULE_WRITE_MSG = {
  needsInternet: 'Necesitas internet para esto',
  pendingFolio: 'Pendiente de folio',
  waitingParent: (label: string) => `Espera a que se envíe «${label}».`,
  waitingPrevious: 'Espera a que se envíen los cambios anteriores de este registro.',
  orphan: 'El registro relacionado se descartó. Edita o elimina este envío.',
};

/* ------------------------------------------------------------------ */
/* Mapa client_id → id real                                            */
/* ------------------------------------------------------------------ */

let idMap: Record<string, string> | null = null;
let idMapLoad: Promise<Record<string, string>> | null = null;

async function getIdMap(): Promise<Record<string, string>> {
  if (idMap) return idMap;
  if (!idMapLoad) {
    idMapLoad = AsyncStorage.getItem(IDMAP_KEY)
      .then((raw) => {
        const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
        idMap = parsed && typeof parsed === 'object' ? parsed : {};
        return idMap;
      })
      .catch(() => {
        idMap = {};
        return idMap;
      });
  }
  return idMapLoad;
}

async function setMapped(clientId: string, realId: string) {
  const map = await getIdMap();
  map[clientId] = realId;
  try {
    await AsyncStorage.setItem(IDMAP_KEY, JSON.stringify(map));
  } catch {
    // ignorar
  }
}

/** Id real de un alta hecha sin internet (si ya se sincronizó). */
export async function resolveLocalId(id: string): Promise<string | null> {
  if (!id.startsWith(LOCAL_PREFIX)) return id;
  const map = await getIdMap();
  return map[id.slice(LOCAL_PREFIX.length)] ?? null;
}

export function isLocalRef(v: unknown): v is string {
  return typeof v === 'string' && v.startsWith(LOCAL_PREFIX);
}

/** Sustituye `local:<cid>` por el id real; devuelve los cid que faltan. */
function substitute(value: unknown, map: Record<string, string>, missing: Set<string>): unknown {
  if (isLocalRef(value)) {
    const cid = value.slice(LOCAL_PREFIX.length);
    const real = map[cid];
    if (real === undefined) {
      missing.add(cid);
      return value;
    }
    return /^\d+$/.test(real) ? Number(real) : real;
  }
  if (Array.isArray(value)) return value.map((v) => substitute(v, map, missing));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = substitute(v, map, missing);
    return out;
  }
  return value;
}

/* ------------------------------------------------------------------ */
/* Construcción de la petición                                         */
/* ------------------------------------------------------------------ */

const enc = encodeURIComponent;

function endpointFor(meta: ModuleWriteMeta): { method: string; path: string } {
  const base = `/modulos/${enc(meta.module)}`;
  const id = meta.recordId ? enc(meta.recordId) : '';
  switch (meta.op) {
    case 'create':
      return { method: 'POST', path: base };
    case 'update':
      return { method: 'PUT', path: `${base}/${id}` };
    case 'delete': {
      const q: string[] = [];
      if (meta.baseVersion && !meta.noVersion) q.push(`base_version=${enc(meta.baseVersion)}`);
      q.push(`occurred_at=${enc(meta.occurredAt)}`);
      return { method: 'DELETE', path: `${base}/${id}?${q.join('&')}` };
    }
    case 'action':
      return { method: 'POST', path: `${base}/${id}/acciones/${enc(meta.action ?? '')}` };
  }
}

function bodyFor(meta: ModuleWriteMeta): Record<string, unknown> | undefined {
  if (meta.op === 'delete') return undefined;
  const body: Record<string, unknown> = { data: meta.data, occurred_at: meta.occurredAt };
  if (meta.op === 'create') body.client_id = meta.clientId;
  else if (!meta.noVersion) body.base_version = meta.baseVersion ?? null;
  return body;
}

export interface LocalFile {
  /** Campo del formulario. */
  key: string;
  uri: string;
  name: string;
  type: string;
  /** `files[campo][]` (photos) en vez de `files[campo]`. */
  multiple?: boolean;
}

function buildRequest(
  meta: ModuleWriteMeta,
  files: { field: string; uri: string; name: string; type: string }[],
  idempotencyKey: string,
  token: string,
  queued: boolean,
): XhrRequest {
  const { method, path } = endpointFor(meta);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Idempotency-Key': idempotencyKey,
  };
  if (queued) headers['X-Queued'] = '1';
  const body = bodyFor(meta);
  if (!body) return { method, endpoint: path, headers };
  if (!files.length) {
    headers['Content-Type'] = 'application/json';
    return { method, endpoint: path, headers, body: JSON.stringify(body) };
  }
  const form = new FormData();
  form.append('payload', JSON.stringify(body));
  if (method === 'PUT') form.append('_method', 'PUT');
  for (const f of files) form.append(f.field, { uri: f.uri, name: f.name, type: f.type } as unknown as Blob);
  return { method: method === 'PUT' ? 'POST' : method, endpoint: path, headers, body: form };
}

/* ------------------------------------------------------------------ */
/* Clasificación de errores (§ 5)                                       */
/* ------------------------------------------------------------------ */

function messageOf(out: SendOutcome): string | undefined {
  return out.message;
}

function validationErrors(data: unknown): Record<string, string[]> | undefined {
  const e = data && typeof data === 'object' ? (data as { errors?: unknown }).errors : undefined;
  if (!e || typeof e !== 'object' || Array.isArray(e)) return undefined;
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(e as Record<string, unknown>)) {
    if (Array.isArray(v)) out[k] = v.map(String);
    else if (typeof v === 'string') out[k] = [v];
  }
  return out;
}

export function classifyModuleFailure(meta: ModuleWriteMeta, out: SendOutcome): FailureDecision {
  const s = out.status;
  const data = out.data as Record<string, unknown> | null;
  if (s === 0) return { lastError: out.timeout ? OUTBOX_MSG.timeout : OUTBOX_MSG.network, autoRetry: true, stop: true };
  if (s === 401 || s === 419) return { lastError: OUTBOX_MSG.session, autoRetry: true, stop: true };
  if (s === 409) {
    const retryAfter = Number(data?.retry_after);
    if (Number.isFinite(retryAfter) && retryAfter > 0) {
      return { lastError: messageOf(out) || 'El servidor aún procesa este envío. Se reintentará.', autoRetry: true, nextAttemptAt: Date.now() + retryAfter * 1000 };
    }
    const c = data?.conflict as { server_version?: string | null; server_values?: Record<string, unknown> } | undefined;
    const message = messageOf(out) || 'El registro cambió en el servidor.';
    return {
      lastError: message,
      autoRetry: false,
      extra: c
        ? {
            module: {
              ...meta,
              conflict: { message, server_version: c.server_version ?? null, server_values: c.server_values && typeof c.server_values === 'object' ? c.server_values : {} },
            },
          }
        : undefined,
    };
  }
  if (s === 422) {
    const errors = validationErrors(out.data);
    const first = errors ? Object.values(errors).find((v) => v[0])?.[0] : undefined;
    return { lastError: messageOf(out) || first || 'Los datos no son válidos.', autoRetry: false, extra: { module: { ...meta, errors } } };
  }
  if (s === 400 || s === 403 || s === 404) {
    const fallback = s === 403 ? 'No tienes permiso para esta operación.' : s === 404 ? 'El registro ya no existe en el servidor.' : `El servidor rechazó el envío (${s}).`;
    return { lastError: messageOf(out) || fallback, autoRetry: false };
  }
  if (s === 413) return { lastError: OUTBOX_MSG.tooLarge, autoRetry: false };
  if (s === 408 || s === 425 || s === 429 || s >= 500) {
    return { lastError: s >= 500 ? OUTBOX_MSG.server : messageOf(out) || `El servidor no pudo procesarlo (${s}). Se reintentará.`, autoRetry: true };
  }
  return { lastError: messageOf(out) || `Error inesperado (${s}).`, autoRetry: false };
}

/* ------------------------------------------------------------------ */
/* Resultado confirmado                                                */
/* ------------------------------------------------------------------ */

function unsentForRecord(meta: ModuleWriteMeta, excludeId?: string): OutboxEntry[] {
  const ids = new Set([meta.recordId, meta.clientId ? `${LOCAL_PREFIX}${meta.clientId}` : undefined, meta.serverId].filter(Boolean) as string[]);
  return getOutboxSnapshot().items.filter(
    (i) => i.id !== excludeId && i.status !== 'sent' && i.module && i.module.module === meta.module && !!i.module.recordId && ids.has(i.module.recordId),
  );
}

async function applyServerResult(entryId: string | null, meta: ModuleWriteMeta, response: unknown): Promise<{ id: string; title?: string } | null> {
  const data = (response as WriteResponse | null)?.data;
  if (!data || data.id === undefined || data.id === null) return null;
  const realId = String(data.id);
  const title = data.title ?? data.row?.title ?? undefined;
  const row = data.row ? { ...data.row, title: data.row.title || title || `Registro #${realId}` } : title ? ({ id: data.id, title } as ModuleRecordSummary) : null;

  if (meta.op === 'create' && meta.clientId) {
    await setMapped(meta.clientId, realId);
  }
  // Cambios posteriores del mismo registro que siguen en cola.
  const later = unsentForRecord({ ...meta, serverId: realId }, entryId ?? undefined);

  if (meta.op === 'delete' || data.deleted) {
    await deleteLocalRecord(meta.module, realId);
    if (meta.recordId && meta.recordId !== realId) await deleteLocalRecord(meta.module, meta.recordId);
  } else {
    await confirmServerRecord(
      meta.module,
      { id: realId, version: data.version ?? null, row, detail: data.detail ?? null },
      { replaceLocalId: meta.recordId && meta.recordId !== realId ? meta.recordId : undefined, stillPending: later.length > 0 },
    );
  }

  // Encadenar base_version: lo que se encoló sobre nuestra versión anterior
  // ahora debe partir de la versión nueva (si no, el servidor respondería 409).
  const newVersion = data.version ?? null;
  for (const e of later) {
    const m = e.module!;
    const changes: Partial<ModuleWriteMeta> = {};
    if (m.recordId && isLocalRef(m.recordId) && meta.clientId && m.recordId === `${LOCAL_PREFIX}${meta.clientId}`) changes.recordId = realId;
    // Se encolaron después que esta y sobre el mismo registro: parten de la versión nueva.
    if (newVersion && !m.noVersion && m.baseVersion !== newVersion) changes.baseVersion = newVersion;
    if (Object.keys(changes).length) await updateOutboxEntry(e.id, { module: { ...m, ...changes } });
  }

  if (entryId) {
    await updateOutboxEntry(entryId, {
      module: { ...meta, serverId: realId, serverTitle: title ?? undefined, conflict: undefined, errors: undefined },
      label: labelFor(meta, title ?? meta.title),
    });
  }
  return { id: realId, title: title ?? undefined };
}

/* ------------------------------------------------------------------ */
/* Manejador de la Bandeja                                             */
/* ------------------------------------------------------------------ */

registerOutboxHandler('module.', {
  async blockedReason(item, all) {
    const meta = item.module;
    if (!meta) return null;
    const map = await getIdMap();
    const missing = new Set<string>();
    const data = substitute(meta.data, map, missing) as Record<string, unknown>;
    let recordId = meta.recordId;
    if (recordId && isLocalRef(recordId) && meta.op !== 'create') {
      const cid = recordId.slice(LOCAL_PREFIX.length);
      if (map[cid]) recordId = map[cid];
      else missing.add(cid);
    }
    if (missing.size) {
      for (const cid of missing) {
        const parent = all.find((e) => e.module?.clientId === cid && e.status !== 'sent');
        if (parent) return MODULE_WRITE_MSG.waitingParent(parent.label || parent.module?.title || 'el registro relacionado');
      }
      return MODULE_WRITE_MSG.orphan;
    }
    // FIFO por registro: no adelantarse a cambios anteriores sin enviar.
    if (meta.op !== 'create' && recordId) {
      const earlier = all.find(
        (e) =>
          e.id !== item.id &&
          e.createdAt < item.createdAt &&
          e.status !== 'sent' &&
          e.module?.module === meta.module &&
          (e.module?.recordId === recordId || e.module?.recordId === meta.recordId),
      );
      if (earlier) return MODULE_WRITE_MSG.waitingPrevious;
    }
    if (recordId !== meta.recordId || JSON.stringify(data) !== JSON.stringify(meta.data)) {
      await updateOutboxEntry(item.id, { module: { ...meta, data, recordId } });
    }
    return null;
  },

  send(item, token) {
    const meta = item.module!;
    const queued = !!meta.queuedOffline || item.attempts > 0;
    return xhrSend(item, buildRequest(meta, item.files, item.idempotencyKey, token, queued));
  },

  classify(item, out) {
    return classifyModuleFailure(item.module!, out);
  },

  async onSent(item, data) {
    if (!item.module) return;
    await applyServerResult(item.id, item.module, data);
  },

  async onRemoved(item) {
    const meta = item.module;
    if (!meta || item.status === 'sent') return;
    try {
      if (meta.op === 'create' && meta.recordId) {
        await deleteLocalRecord(meta.module, meta.recordId);
      } else if (meta.recordId) {
        const others = unsentForRecord(meta, item.id);
        if (!others.length) await revertOptimistic(meta.module, meta.recordId);
      }
    } catch {
      // ignorar
    }
  },
});

/* ------------------------------------------------------------------ */
/* API pública                                                         */
/* ------------------------------------------------------------------ */

const OP_LABEL: Record<ModuleOp, string> = { create: 'Alta', update: 'Edición', delete: 'Eliminar', action: 'Acción' };

export function labelFor(meta: ModuleWriteMeta, title?: string): string {
  const what = meta.op === 'action' ? meta.actionLabel || meta.action || 'Acción' : OP_LABEL[meta.op];
  const t = title || meta.title;
  return [what, t].filter(Boolean).join(' · ');
}

export interface ModuleWriteInput {
  module: string;
  moduleLabel?: string;
  op: ModuleOp;
  action?: string;
  actionLabel?: string;
  /** Id del registro (update/delete/action); puede ser `local:<cid>`. */
  recordId?: string;
  baseVersion?: string | null;
  /** Acción con `check_version: false`: no se manda `base_version`. */
  noVersion?: boolean;
  data: Record<string, unknown>;
  files?: LocalFile[];
  /** Título del registro (o «Pendiente de folio» en altas). */
  title?: string;
  offline?: string;
  /** Valores del formulario tal cual (para «Editar y reenviar»). */
  formValues?: Record<string, unknown>;
  /** Cambio optimista en SQLite. */
  optimistic?: {
    row?: ModuleRecordSummary;
    detail?: ModuleRecordDetail | null;
    pendingValues?: Record<string, unknown> | null;
  };
}

export type WriteOutcome =
  | { kind: 'sent'; entryId: string | null; id: string; title?: string; response: unknown }
  | { kind: 'queued'; entryId: string; reason?: string }
  | {
      kind: 'error';
      entryId: string | null;
      status: number;
      message: string;
      errors?: Record<string, string[]>;
      conflict?: ModuleWriteMeta['conflict'];
      /** El item quedó en la Bandeja (p. ej. conflicto). */
      kept: boolean;
    };

async function isOnline(): Promise<boolean> {
  try {
    const s = await NetInfo.fetch();
    return s.isConnected !== false;
  } catch {
    return true;
  }
}

/** Cambia las rutas de archivos locales de `formValues` por las copias persistentes de la Bandeja. */
function remapUris(v: unknown, map: Map<string, string>): unknown {
  if (Array.isArray(v)) return v.map((x) => remapUris(x, map));
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) out[k] = k === 'uri' && typeof x === 'string' && map.has(x) ? map.get(x) : remapUris(x, map);
    return out;
  }
  return v;
}

function toOutboxFiles(files: LocalFile[] = []) {
  return files.map((f) => ({ uri: f.uri, name: f.name, type: f.type, field: f.multiple ? `files[${f.key}][]` : `files[${f.key}]` }));
}

/** Encola la operación y aplica el cambio optimista en SQLite. No envía. */
export async function enqueueModuleWrite(input: ModuleWriteInput): Promise<OutboxEntry> {
  const online = await isOnline();
  const clientId = input.op === 'create' ? createIdempotencyKey() : undefined;
  const recordId = input.op === 'create' ? `${LOCAL_PREFIX}${clientId}` : input.recordId;
  const meta: ModuleWriteMeta = {
    module: input.module,
    moduleLabel: input.moduleLabel,
    op: input.op,
    action: input.action,
    actionLabel: input.actionLabel,
    recordId,
    clientId,
    baseVersion: input.baseVersion ?? null,
    noVersion: input.noVersion,
    occurredAt: new Date().toISOString(),
    data: input.data,
    title: input.title ?? (input.op === 'create' ? MODULE_WRITE_MSG.pendingFolio : undefined),
    offline: input.offline,
    queuedOffline: !online,
    formValues: input.formValues,
  };
  const { method } = endpointFor(meta);
  const entry = await enqueue({
    type: `module.${input.op}`,
    endpoint: `/modulos/${input.module}`,
    method: method as 'POST' | 'PUT' | 'DELETE',
    files: toOutboxFiles(input.files),
    label: labelFor(meta),
    subtitle: input.moduleLabel,
    module: meta,
    flush: false,
  });
  if (input.formValues && input.files?.length) {
    const map = new Map<string, string>();
    input.files.forEach((f, i) => {
      if (entry.files[i]) map.set(f.uri, entry.files[i].uri);
    });
    await updateOutboxEntry(entry.id, { module: { ...meta, formValues: remapUris(input.formValues, map) as Record<string, unknown> } });
  }
  if (recordId) {
    try {
      const row = input.optimistic?.row ? { ...input.optimistic.row, id: recordId } : undefined;
      const detail = input.optimistic?.detail ? { ...input.optimistic.detail, id: recordId } : input.optimistic?.detail;
      await applyOptimistic(input.module, recordId, {
        row,
        detail,
        pendingValues: input.optimistic?.pendingValues ?? null,
        deleted: input.op === 'delete',
        isLocal: input.op === 'create',
        clientId,
      });
    } catch {
      // la operación ya está en la Bandeja
    }
  }
  return entry;
}

function outcomeFromEntry(e: OutboxEntry | undefined, entryId: string): WriteOutcome {
  if (!e) return { kind: 'queued', entryId };
  if (e.status === 'sent') {
    return { kind: 'sent', entryId, id: e.module?.serverId ?? '', title: e.module?.serverTitle, response: e.response };
  }
  if (e.status === 'error' && !e.autoRetry) {
    return {
      kind: 'error',
      entryId,
      status: e.lastStatusCode ?? 0,
      message: e.lastError || 'No se pudo guardar.',
      errors: e.module?.errors,
      conflict: e.module?.conflict,
      kept: true,
    };
  }
  return { kind: 'queued', entryId, reason: e.blockedReason || e.lastError };
}

/**
 * Encola y, si hay red, intenta enviarlo de inmediato.
 * - `sent`: confirmado por el servidor.
 * - `queued`: sin red o error transitorio: queda en la Bandeja.
 * - `error` definitivo: con 400/403/404/422 se quita de la Bandeja (el usuario
 *   sigue en el formulario para corregir); un conflicto 409 se queda para
 *   resolverlo en la Bandeja.
 */
export async function submitModuleWrite(input: ModuleWriteInput): Promise<WriteOutcome> {
  const entry = await enqueueModuleWrite(input);
  if (!(await isOnline())) return { kind: 'queued', entryId: entry.id };
  await flushOutbox();
  let e = getOutboxSnapshot().items.find((i) => i.id === entry.id);
  if (e && e.status === 'pending' && !e.blockedReason) {
    await flushOutbox({ force: true, onlyIds: [entry.id] });
    e = getOutboxSnapshot().items.find((i) => i.id === entry.id);
  }
  const out = outcomeFromEntry(e, entry.id);
  if (out.kind === 'error' && !out.conflict) {
    await removeOutboxItem(entry.id);
    return { ...out, kept: false, entryId: null };
  }
  return out;
}

/**
 * Operaciones `offline: online` (o módulos `online_only`): se envían directo,
 * sin pasar por la Bandeja. Sin conexión no se permiten.
 */
export async function sendModuleWriteOnline(input: ModuleWriteInput): Promise<WriteOutcome> {
  const token = await readToken();
  if (!token) return { kind: 'error', entryId: null, status: 401, message: SESSION_EXPIRED_MSG, kept: false };
  if (isTokenExpired()) {
    notifyUnauthorized();
    return { kind: 'error', entryId: null, status: 401, message: SESSION_EXPIRED_MSG, kept: false };
  }
  if (!(await isOnline())) return { kind: 'error', entryId: null, status: 0, message: MODULE_WRITE_MSG.needsInternet, kept: false };
  const meta: ModuleWriteMeta = {
    module: input.module,
    moduleLabel: input.moduleLabel,
    op: input.op,
    action: input.action,
    actionLabel: input.actionLabel,
    recordId: input.recordId,
    clientId: input.op === 'create' ? createIdempotencyKey() : undefined,
    baseVersion: input.baseVersion ?? null,
    noVersion: input.noVersion,
    occurredAt: new Date().toISOString(),
    data: input.data,
    title: input.title,
    offline: 'online',
  };
  const key = createIdempotencyKey();
  const fake: OutboxEntry = {
    id: `direct-${key}`,
    type: `module.${input.op}`,
    idempotencyKey: key,
    method: 'POST',
    endpoint: '',
    files: [],
    status: 'sending',
    attempts: 0,
    progress: 0,
    autoRetry: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  const out = await xhrSend(fake, buildRequest(meta, toOutboxFiles(input.files), key, token, false));
  if (out.status === 401 || out.status === 419) {
    notifyUnauthorized(); // regresar al login
    return { kind: 'error', entryId: null, status: out.status, message: SESSION_EXPIRED_MSG, kept: false };
  }
  if (out.ok) {
    const res = await applyServerResult(null, meta, out.data).catch(() => null);
    return { kind: 'sent', entryId: null, id: res?.id ?? '', title: res?.title, response: out.data };
  }
  const d = classifyModuleFailure(meta, out);
  return {
    kind: 'error',
    entryId: null,
    status: out.status,
    message: out.status === 0 ? MODULE_WRITE_MSG.needsInternet : d.lastError,
    errors: d.extra?.module?.errors,
    conflict: d.extra?.module?.conflict,
    kept: false,
  };
}

/** «Usar la del servidor»: descarta el envío y vuelve a la versión del servidor. */
export async function discardModuleWrite(entryId: string): Promise<void> {
  await removeOutboxItem(entryId);
}

/** «Mantener la mía»: reintenta con el `base_version` del servidor y una llave nueva. */
export async function keepMineModuleWrite(entryId: string): Promise<void> {
  await loadOutbox();
  const e = getOutboxSnapshot().items.find((i) => i.id === entryId);
  if (!e?.module) return;
  const serverVersion = e.module.conflict?.server_version ?? e.module.baseVersion ?? null;
  await updateOutboxEntry(entryId, {
    module: { ...e.module, baseVersion: serverVersion, conflict: undefined, errors: undefined, occurredAt: e.module.occurredAt },
    idempotencyKey: createIdempotencyKey(),
    status: 'pending',
    autoRetry: true,
    nextAttemptAt: undefined,
    lastError: undefined,
    progress: 0,
  });
  void flushOutbox({ force: true, onlyIds: [entryId] });
}

/**
 * Reenvío de un 422 corregido desde el formulario: mismo item (conserva su
 * lugar en la cola y su `client_id`), datos nuevos y llave nueva.
 */
export async function resubmitModuleWrite(
  entryId: string,
  changes: { data: Record<string, unknown>; files?: LocalFile[]; formValues?: Record<string, unknown>; optimistic?: ModuleWriteInput['optimistic'] },
): Promise<WriteOutcome> {
  await loadOutbox();
  const e = getOutboxSnapshot().items.find((i) => i.id === entryId);
  if (!e?.module) return { kind: 'error', entryId, status: 0, message: 'El envío ya no está en la Bandeja.', kept: false };
  const meta = e.module;
  // Archivos nuevos: se reemplazan los del item (se copian a su carpeta persistente).
  const files = changes.files ? await persistEntryFiles(entryId, toOutboxFiles(changes.files)) : e.files;
  let formValues = changes.formValues;
  if (formValues && changes.files?.length) {
    const map = new Map<string, string>();
    changes.files.forEach((f, i) => {
      if (files[i]) map.set(f.uri, files[i].uri);
    });
    formValues = remapUris(formValues, map) as Record<string, unknown>;
  }
  await updateOutboxEntry(entryId, {
    module: { ...meta, data: changes.data, formValues: formValues ?? meta.formValues, errors: undefined, conflict: undefined },
    files,
    idempotencyKey: createIdempotencyKey(),
    status: 'pending',
    autoRetry: true,
    nextAttemptAt: undefined,
    lastError: undefined,
    lastStatusCode: undefined,
    progress: 0,
  });
  if (meta.recordId) {
    const recId = meta.recordId;
    await applyOptimistic(meta.module, recId, {
      row: changes.optimistic?.row ? { ...changes.optimistic.row, id: recId } : undefined,
      detail: changes.optimistic?.detail ? { ...changes.optimistic.detail, id: recId } : changes.optimistic?.detail,
      pendingValues: changes.optimistic?.pendingValues ?? null,
      isLocal: meta.op === 'create',
      clientId: meta.clientId,
    }).catch(() => undefined);
  }
  if (!(await isOnline())) return { kind: 'queued', entryId };
  await flushOutbox({ force: true, onlyIds: [entryId] });
  return outcomeFromEntry(getOutboxSnapshot().items.find((i) => i.id === entryId), entryId);
}

/** Quita la marca «pendiente» de un registro si ya no tiene envíos en la Bandeja. */
export async function settleRecord(module: string, recordId: string): Promise<void> {
  const others = getOutboxSnapshot().items.filter((i) => i.status !== 'sent' && i.module?.module === module && i.module?.recordId === recordId);
  if (!others.length) await clearPending(module, recordId);
}

/** Envíos sin confirmar de un registro (para avisos en el detalle). */
export function unsentEntriesFor(module: string, recordId: string): OutboxEntry[] {
  return getOutboxSnapshot().items.filter((i) => i.status !== 'sent' && i.module?.module === module && i.module?.recordId === recordId);
}
