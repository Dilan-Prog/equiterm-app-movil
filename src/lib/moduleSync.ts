/**
 * Sincronización en segundo plano de «Más módulos» con la base local.
 * - `GET /modulos/{m}/sync?desde=` (200 por página) → `upsertServerRecords`.
 * - Poda con `?ids=1` (como máximo cada 10 min por módulo, o forzada).
 * - Se dispara al abrir el módulo (`syncModule`) y al reconectar (todos los
 *   módulos ya sincronizados alguna vez).
 * - Si el servidor aún no tiene `/sync` (404/405) se marca `unsupported` y la
 *   lista usa la consulta en línea de siempre.
 */
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { ApiError } from '../api/client';
import { formsApi } from '../api/forms';
import { getSyncState, pruneRecords, saveSyncState, syncedModules, upsertServerRecords } from './db';

const PRUNE_EVERY_MS = 10 * 60 * 1000;
const MAX_PAGES = 100;

export interface SyncResult {
  ok: boolean;
  unsupported?: boolean;
  changed: number;
  pruned: number;
  error?: ApiError;
}

const inflight = new Map<string, Promise<SyncResult>>();
const statusListeners = new Set<(module: string, syncing: boolean) => void>();
const syncing = new Set<string>();

export function isSyncing(module: string): boolean {
  return syncing.has(module);
}

export function onSyncStatus(l: (module: string, syncing: boolean) => void): () => void {
  statusListeners.add(l);
  return () => {
    statusListeners.delete(l);
  };
}

function setSyncing(module: string, v: boolean) {
  if (v) syncing.add(module);
  else syncing.delete(module);
  for (const l of statusListeners) {
    try {
      l(module, v);
    } catch {
      // ignorar
    }
  }
}

/** Sincroniza un módulo (single-flight por módulo). `full` ignora `desde`. */
export function syncModule(module: string, opts: { full?: boolean; prune?: boolean } = {}): Promise<SyncResult> {
  initModuleSync();
  const running = inflight.get(module);
  if (running) return running;
  const p = doSync(module, opts).finally(() => {
    inflight.delete(module);
    setSyncing(module, false);
  });
  inflight.set(module, p);
  setSyncing(module, true);
  return p;
}

async function doSync(module: string, opts: { full?: boolean; prune?: boolean }): Promise<SyncResult> {
  const state = await getSyncState(module);
  const desde = opts.full ? null : (state?.desde ?? null);
  let changed = 0;
  let serverTime: string | null = null;
  try {
    let page = 1;
    let last = 1;
    do {
      const res = await formsApi.sync(module, desde, page);
      if (page === 1) serverTime = res.meta?.server_time ?? null;
      await upsertServerRecords(
        module,
        res.data.filter((d) => d && d.id !== undefined && d.id !== null).map((d) => ({ id: d.id, version: d.version, row: d.row, detail: d.detail })),
      );
      changed += res.data.length;
      last = Number(res.meta?.last_page ?? page) || page;
      page++;
    } while (page <= last && page <= MAX_PAGES);

    let pruned = 0;
    const now = Date.now();
    if (desde && (opts.prune || !state?.lastPrune || now - state.lastPrune > PRUNE_EVERY_MS)) {
      try {
        const ids = await formsApi.syncIds(module);
        pruned = await pruneRecords(module, ids);
        await saveSyncState(module, { lastPrune: now });
      } catch {
        // la poda es opcional
      }
    } else if (!desde) {
      // Descarga completa: lo que no llegó ya no existe.
      await saveSyncState(module, { lastPrune: now });
    }
    await saveSyncState(module, {
      desde: serverTime ?? state?.desde ?? null,
      lastSync: now,
      unsupported: false,
      lastError: null,
    });
    return { ok: true, changed, pruned };
  } catch (e) {
    const err = e instanceof ApiError ? e : new ApiError(e instanceof Error ? e.message : 'Error inesperado', 0);
    const unsupported = err.status === 404 || err.status === 405;
    await saveSyncState(module, { unsupported, lastError: err.message }).catch(() => undefined);
    return { ok: false, unsupported, changed, pruned: 0, error: err };
  }
}

let initialized = false;

/** Al reconectar: sincroniza en segundo plano los módulos ya usados. */
export function initModuleSync() {
  if (initialized) return;
  initialized = true;
  let wasConnected: boolean | null = null;
  NetInfo.addEventListener((s: NetInfoState) => {
    const now = s.isConnected;
    if (now && wasConnected === false) void syncAllKnown();
    wasConnected = now;
  });
}

export async function syncAllKnown(): Promise<void> {
  try {
    const mods = await syncedModules();
    for (const m of mods) await syncModule(m, { prune: true });
  } catch {
    // ignorar
  }
}
