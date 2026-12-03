/**
 * «Más módulos» sin internet: lista y detalle leen primero de SQLite y se
 * refrescan con la sincronización en segundo plano (`src/lib/moduleSync.ts`).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../../api/client';
import { formsApi, type RecordValues } from '../../api/forms';
import type { ModuleRecordDetail, ModuleRecordSummary } from '../../api/types';
import { useOnline } from '../../hooks/useOnline';
import {
  countLocalRecords,
  getLocalRecord,
  getRecordValues,
  getSyncState,
  listLocalRecords,
  onLocalChange,
  saveRecordValues,
  saveServerDetail,
  type LocalRecord,
} from '../../lib/db';
import { onSyncStatus, syncModule } from '../../lib/moduleSync';
import { resolveLocalId } from '../../lib/moduleWrites';
import { SEARCH_DEBOUNCE_MS } from './useModuleRecords';

const PAGE = 30;

export type LocalRecordItem = ModuleRecordSummary & { pending?: boolean; isLocal?: boolean };

export interface LocalModuleRecordsState {
  /** `local`: SQLite · `legacy`: el servidor aún no tiene /sync (consulta en línea de siempre) · `unknown`: cargando. */
  mode: 'unknown' | 'local' | 'legacy';
  query: string;
  setQuery: (q: string) => void;
  search: string;
  submitSearch: () => void;
  items: LocalRecordItem[];
  total: number | null;
  loading: boolean;
  syncing: boolean;
  refreshing: boolean;
  error: ApiError | null;
  lastSync: number | null;
  hasMore: boolean;
  loadMore: () => void;
  refresh: () => void;
}

function toItem(r: LocalRecord): LocalRecordItem {
  return { ...r.row, id: r.id, pending: r.pending, isLocal: r.isLocal };
}

export function useLocalModuleRecords(module: string): LocalModuleRecordsState {
  const online = useOnline();
  const [mode, setMode] = useState<LocalModuleRecordsState['mode']>('unknown');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<LocalRecordItem[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const req = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => setLimit(PAGE), [search]);

  const read = useCallback(async () => {
    const id = ++req.current;
    try {
      const res = await listLocalRecords(module, { search, limit });
      if (id !== req.current) return;
      setItems(res.items.map(toItem));
      setTotal(res.total);
    } catch {
      // base no disponible: queda en modo en línea
    } finally {
      if (id === req.current) setLoading(false);
    }
  }, [module, search, limit]);

  // Modo inicial según el estado guardado.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const st = await getSyncState(module);
        const count = await countLocalRecords(module);
        if (!alive) return;
        setLastSync(st?.lastSync ?? null);
        if (st?.unsupported) setMode('legacy');
        else if (count > 0 || st?.lastSync) setMode('local');
        else setMode(online === false ? 'legacy' : 'unknown');
      } catch {
        if (alive) setMode('legacy');
      }
    })();
    return () => {
      alive = false;
    };
  }, [module, online]);

  useEffect(() => {
    if (mode === 'local' || mode === 'unknown') void read();
  }, [mode, read]);

  useEffect(() => onLocalChange((m) => (m === module || m === '*') && void read()), [module, read]);
  useEffect(() => onSyncStatus((m, s) => m === module && setSyncing(s)), [module]);

  const runSync = useCallback(
    async (opts: { prune?: boolean } = {}) => {
      const r = await syncModule(module, opts);
      if (r.ok) {
        setMode('local');
        setError(null);
        setLastSync(Date.now());
      } else if (r.unsupported) {
        setMode('legacy');
      } else {
        setError(r.error ?? null);
        const count = await countLocalRecords(module).catch(() => 0);
        setMode((m) => (m === 'unknown' ? (count > 0 ? 'local' : 'legacy') : m));
      }
      setLoading(false);
    },
    [module],
  );

  // Al abrir el módulo y al reconectar.
  useEffect(() => {
    if (online === false) return;
    void runSync();
  }, [online, runSync]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await runSync({ prune: true });
    } finally {
      setRefreshing(false);
    }
  }, [runSync]);

  return {
    mode,
    query,
    setQuery,
    search,
    submitSearch: () => setSearch(query.trim()),
    items,
    total,
    loading: loading && !items.length,
    syncing,
    refreshing,
    error,
    lastSync,
    hasMore: total !== null && items.length < total,
    loadMore: () => setLimit((l) => l + PAGE),
    refresh: () => void refresh(),
  };
}

/* ------------------------------------------------------------------ */
/* Detalle                                                             */
/* ------------------------------------------------------------------ */

export interface LocalRecordState {
  /** Id efectivo (el real si el alta sin internet ya se sincronizó). */
  id: string;
  record: LocalRecord | null;
  detail: ModuleRecordDetail | null;
  loading: boolean;
  refreshing: boolean;
  error: ApiError | null;
  /** Lo mostrado viene del teléfono y no se pudo actualizar. */
  fromLocal: boolean;
  refresh: () => void;
}

export function useLocalRecord(module: string, rawId: string): LocalRecordState {
  const online = useOnline();
  const [id, setId] = useState(rawId);
  const [record, setRecord] = useState<LocalRecord | null>(null);
  const [detail, setDetail] = useState<ModuleRecordDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [fromLocal, setFromLocal] = useState(false);

  useEffect(() => {
    let alive = true;
    void resolveLocalId(rawId).then((real) => alive && setId(real ?? rawId));
    return () => {
      alive = false;
    };
  }, [rawId]);

  const readLocal = useCallback(async () => {
    try {
      let r = await getLocalRecord(module, id);
      // Alta sin internet que ya se confirmó: seguir al id real.
      if (!r && id.startsWith('local:')) {
        const real = await resolveLocalId(id);
        if (real && real !== id) {
          setId(real);
          return null;
        }
      }
      setRecord(r);
      if (r) setDetail(r.detail ?? ({ ...r.row, fields: [], children: [] } as ModuleRecordDetail));
      return r;
    } catch {
      return null;
    }
  }, [module, id]);

  const fetchRemote = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (id.startsWith('local:')) {
        setFromLocal(true);
        return;
      }
      if (mode === 'refresh') setRefreshing(true);
      try {
        const d = await api.moduleRecord(module, id);
        await saveServerDetail(module, id, d).catch(() => undefined);
        const r = await getLocalRecord(module, id).catch(() => null);
        setRecord(r);
        setDetail(r?.pending && r.detail ? r.detail : d);
        setError(null);
        setFromLocal(false);
      } catch (e) {
        setError(e instanceof ApiError ? e : new ApiError('Error inesperado', 0));
        setFromLocal(true);
      } finally {
        setRefreshing(false);
        setLoading(false);
      }
    },
    [module, id],
  );

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void (async () => {
      const r = await readLocal();
      if (!alive) return;
      if (r) setLoading(false);
      if (online !== false) await fetchRemote('initial');
      else {
        setFromLocal(true);
        setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [module, id]);

  // Cambios locales (Bandeja confirmó, edición optimista, sincronización).
  useEffect(() => onLocalChange((m) => (m === module || m === '*') && void readLocal()), [module, readLocal]);

  return { id, record, detail, loading, refreshing, error, fromLocal, refresh: () => void fetchRemote('refresh') };
}

/* ------------------------------------------------------------------ */
/* Valores para editar / acciones habilitadas                          */
/* ------------------------------------------------------------------ */

export interface RecordValuesState {
  values: RecordValues | null;
  loading: boolean;
  /** Guardados en el teléfono (sin red). */
  cached: boolean;
  error: ApiError | null;
  reload: () => void;
}

/** `GET /modulos/{m}/{id}/valores` con copia en SQLite para usar sin internet. */
export function useRecordValues(module: string, id: string, enabled: boolean): RecordValuesState {
  const online = useOnline();
  const [values, setValues] = useState<RecordValues | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [cached, setCached] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!enabled || id.startsWith('local:')) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    (async () => {
      const local = await getRecordValues(module, id).catch(() => null);
      if (!alive) return;
      if (local) {
        setValues(local);
        setCached(true);
      }
      if (online === false) {
        setLoading(false);
        return;
      }
      try {
        const v = await formsApi.values(module, id);
        await saveRecordValues(module, id, v).catch(() => undefined);
        if (!alive) return;
        setValues(v);
        setCached(false);
        setError(null);
      } catch (e) {
        if (alive) setError(e instanceof ApiError ? e : new ApiError('Error inesperado', 0));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [module, id, enabled, online, nonce]);

  // Tras confirmarse una escritura los valores guardados se invalidan: recargar.
  const hadValues = useRef(false);
  hadValues.current = !!values;
  useEffect(
    () =>
      onLocalChange((m) => {
        if (m !== module || !hadValues.current || id.startsWith('local:')) return;
        void getRecordValues(module, id).then((v) => {
          if (!v) setNonce((n) => n + 1);
        });
      }),
    [module, id],
  );

  return { values, loading, cached, error, reload: () => setNonce((n) => n + 1) };
}
