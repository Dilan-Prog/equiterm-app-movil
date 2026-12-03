/**
 * Envío de formularios: decide entre Bandeja (`full`/`validate`) y envío
 * directo (`online`), arma la vista optimista y devuelve el resultado.
 */
import NetInfo from '@react-native-community/netinfo';
import type { FormField, OperationDef } from '../../api/forms';
import { getCatalogLabels, getLocalRecord } from '../../lib/db';
import {
  MODULE_WRITE_MSG,
  resubmitModuleWrite,
  sendModuleWriteOnline,
  submitModuleWrite,
  type ModuleWriteInput,
  type WriteOutcome,
} from '../../lib/moduleWrites';
import { buildOptimisticCreate, mergeOptimisticDetail, toPayload, type FormValues, type LabelLookup } from './schema';

/** Etiquetas guardadas de los valores `relation` elegidos (para la vista optimista). */
export async function labelLookupFor(module: string, fields: FormField[], values: FormValues, prefix = ''): Promise<LabelLookup> {
  const map = new Map<string, string>();
  for (const f of fields) {
    if (f.type !== 'relation') continue;
    const v = values[f.key];
    const list = (Array.isArray(v) ? v : v === null || v === undefined || v === '' ? [] : [v]).map(String);
    if (!list.length) continue;
    const path = `${prefix}${f.key}`;
    const found = { ...(await getCatalogLabels(module, path, list).catch(() => ({}))) } as Record<string, { label: string }>;
    for (const [k, o] of Object.entries(found)) map.set(`${f.key}|${k}`, String(o.label));
  }
  return (f, value) => map.get(`${f.key}|${value}`);
}

async function online(): Promise<boolean> {
  try {
    return (await NetInfo.fetch()).isConnected !== false;
  } catch {
    return true;
  }
}

export interface SubmitFormInput {
  module: string;
  moduleLabel?: string;
  fields: FormField[];
  values: FormValues;
  mode: 'create' | 'update';
  op: OperationDef | null | undefined;
  /** Módulo `online_only`. */
  onlineOnly?: boolean;
  recordId?: string;
  baseVersion?: string | null;
  recordTitle?: string;
  /** Reenviar un item de la Bandeja (422 corregido). */
  outboxId?: string;
}

export async function submitForm(i: SubmitFormInput): Promise<WriteOutcome> {
  const { data, files } = toPayload(i.fields, i.values, i.mode);
  const lookup = await labelLookupFor(i.module, i.fields, i.values);
  let optimistic: ModuleWriteInput['optimistic'];
  if (i.mode === 'create') {
    optimistic = { ...buildOptimisticCreate('local:', i.moduleLabel, i.fields, i.values, lookup), pendingValues: i.values };
  } else if (i.recordId) {
    const rec = await getLocalRecord(i.module, i.recordId).catch(() => null);
    optimistic = { detail: mergeOptimisticDetail(rec?.detail ?? null, i.fields, i.values, lookup) ?? undefined, pendingValues: i.values };
  }

  if (i.outboxId) return resubmitModuleWrite(i.outboxId, { data, files, formValues: i.values, optimistic });

  const input: ModuleWriteInput = {
    module: i.module,
    moduleLabel: i.moduleLabel,
    op: i.mode,
    recordId: i.recordId,
    baseVersion: i.baseVersion ?? null,
    // check_version: false → no se manda base_version.
    noVersion: i.mode === 'update' && i.op?.check_version === false,
    data,
    files,
    title: i.mode === 'create' ? undefined : i.recordTitle,
    offline: i.onlineOnly ? 'online' : (i.op?.offline ?? 'online'),
    formValues: i.values,
    optimistic,
  };
  if (i.onlineOnly || (i.op?.offline ?? 'online') === 'online') {
    if (!(await online())) return { kind: 'error', entryId: null, status: 0, message: MODULE_WRITE_MSG.needsInternet, kept: false };
    return sendModuleWriteOnline(input);
  }
  return submitModuleWrite(input);
}

export interface SubmitActionInput {
  module: string;
  moduleLabel?: string;
  action: { key: string; label: string; offline?: string; check_version?: boolean };
  fields: FormField[];
  values: FormValues;
  /** Datos extra encima del formulario (p. ej. confirmed: true al reenviar la consola SQL). */
  extraData?: Record<string, unknown>;
  onlineOnly?: boolean;
  recordId: string;
  baseVersion?: string | null;
  recordTitle?: string;
}

export async function submitAction(i: SubmitActionInput): Promise<WriteOutcome> {
  const payload = toPayload(i.fields, i.values, 'create');
  const data = { ...payload.data, ...(i.extraData ?? {}) };
  const files = payload.files;
  const input: ModuleWriteInput = {
    module: i.module,
    moduleLabel: i.moduleLabel,
    op: 'action',
    action: i.action.key,
    actionLabel: i.action.label,
    recordId: i.recordId,
    baseVersion: i.baseVersion ?? null,
    noVersion: i.action.check_version === false,
    data,
    files,
    title: i.recordTitle,
    offline: i.onlineOnly ? 'online' : (i.action.offline ?? 'online'),
    formValues: i.values,
  };
  if (input.offline === 'online') {
    if (!(await online())) return { kind: 'error', entryId: null, status: 0, message: MODULE_WRITE_MSG.needsInternet, kept: false };
    return sendModuleWriteOnline(input);
  }
  return submitModuleWrite(input);
}

export async function submitDelete(i: {
  module: string;
  moduleLabel?: string;
  op: OperationDef | null | undefined;
  onlineOnly?: boolean;
  recordId: string;
  baseVersion?: string | null;
  recordTitle?: string;
}): Promise<WriteOutcome> {
  const input: ModuleWriteInput = {
    module: i.module,
    moduleLabel: i.moduleLabel,
    op: 'delete',
    recordId: i.recordId,
    baseVersion: i.baseVersion ?? null,
    noVersion: i.op?.check_version === false,
    data: {},
    title: i.recordTitle,
    offline: i.onlineOnly ? 'online' : (i.op?.offline ?? 'online'),
  };
  if (input.offline === 'online') {
    if (!(await online())) return { kind: 'error', entryId: null, status: 0, message: MODULE_WRITE_MSG.needsInternet, kept: false };
    return sendModuleWriteOnline(input);
  }
  return submitModuleWrite(input);
}

/** warnings de una respuesta de escritura (avisos no bloqueantes). */
export function responseWarnings(response: unknown): string[] {
  const w = response && typeof response === 'object' ? (response as { warnings?: unknown }).warnings : undefined;
  return Array.isArray(w) ? w.filter((x) => typeof x === 'string' && x.trim() !== '').map(String) : [];
}

/** result de una respuesta de escritura (p. ej. la consola SQL), o undefined. */
export function responseResult(response: unknown): unknown {
  const r = response && typeof response === 'object' ? (response as { result?: unknown }).result : undefined;
  return r === null ? undefined : r;
}
