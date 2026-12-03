import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../../api/client';
import type { ModuleRecordSummary } from '../../api/types';
import { useOnline } from '../../hooks/useOnline';
import { cacheKeys, getCache, setCache } from '../../lib/cache';

export const PER_PAGE = 20;
export const SEARCH_DEBOUNCE_MS = 500;

type CachedList = { items: ModuleRecordSummary[]; lastPage: number; total: number | null; label: string | null };

export interface ModuleRecordsState {
  query: string;
  setQuery: (q: string) => void;
  /** Búsqueda aplicada (con debounce). */
  search: string;
  submitSearch: () => void;
  items: ModuleRecordSummary[];
  total: number | null;
  /** Nombre del módulo según el servidor (`meta.label`). */
  label: string | null;
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  error: ApiError | null;
  fromCache: boolean;
  savedAt: number | null;
  hasMore: boolean;
  reload: () => void;
  refresh: () => void;
  loadMore: () => void;
}

/**
 * Registros paginados de un módulo (`GET /modulos/{key}`) con búsqueda (debounce),
 * caché de la primera página, deslizar para actualizar y scroll infinito.
 * Mismo comportamiento que `useReportList`.
 */
export function useModuleRecords(moduleKey: string, enabled = true): ModuleRecordsState {
  const online = useOnline();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<ModuleRecordSummary[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState<number | null>(null);
  const [label, setLabel] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const reqId = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  const applyCached = (c: CachedList) => {
    setItems(c.items ?? []);
    setTotal(c.total ?? null);
    if (c.label) setLabel(c.label);
  };

  const loadFirstPage = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (!moduleKey || !enabled) return;
      const id = ++reqId.current;
      const key = cacheKeys.moduleRecords(moduleKey, search);
      setError(null);
      if (mode === 'refresh') {
        setRefreshing(true);
      } else {
        setLoading(true);
        const cached = await getCache<CachedList>(key);
        if (id !== reqId.current) return;
        setPage(1);
        setLastPage(1);
        if (cached) {
          applyCached(cached.data);
          setSavedAt(cached.savedAt);
          setLoading(false);
        } else {
          setItems([]);
          setTotal(null);
        }
      }
      try {
        const res = await api.moduleRecords(moduleKey, { search, page: 1, per_page: PER_PAGE });
        if (id !== reqId.current) return;
        const data = res.data;
        const lp = Number(res.meta?.last_page ?? 1) || 1;
        const tot = res.meta?.total ?? null;
        const lbl = res.meta?.label ?? null;
        setItems(data);
        setPage(1);
        setLastPage(lp);
        setTotal(tot);
        if (lbl) setLabel(lbl);
        setFromCache(false);
        setSavedAt(Date.now());
        setCache<CachedList>(key, { items: data, lastPage: lp, total: tot, label: lbl });
      } catch (e) {
        if (id !== reqId.current) return;
        const err = e instanceof ApiError ? e : new ApiError('Error inesperado', 0);
        setError(err);
        if (err.status === 0 || err.status >= 500) {
          const cached = await getCache<CachedList>(key);
          if (id !== reqId.current) return;
          if (cached) {
            applyCached(cached.data);
            setPage(1);
            setLastPage(1);
            setFromCache(true);
            setSavedAt(cached.savedAt);
            return;
          }
        }
        setItems([]);
        setTotal(null);
        setFromCache(false);
      } finally {
        if (id === reqId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [moduleKey, search, enabled],
  );

  useEffect(() => {
    loadFirstPage('initial');
  }, [loadFirstPage]);

  // Al volver la conexión, si lo mostrado es de la caché, actualizar.
  const wasOffline = useRef(false);
  useEffect(() => {
    if (online === false) wasOffline.current = true;
    else if (online && wasOffline.current) {
      wasOffline.current = false;
      if (fromCache) loadFirstPage('refresh');
    }
  }, [online, fromCache, loadFirstPage]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || refreshing || fromCache || page >= lastPage) return;
    const id = reqId.current;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const res = await api.moduleRecords(moduleKey, { search, page: next, per_page: PER_PAGE });
      if (id !== reqId.current) return;
      setItems((prev) => {
        const seen = new Set(prev.map((x) => String(x.id)));
        return [...prev, ...res.data.filter((x) => !seen.has(String(x.id)))];
      });
      setPage(next);
      setLastPage(Number(res.meta?.last_page ?? next) || next);
    } catch {
      // Se reintenta en el siguiente onEndReached.
    } finally {
      if (id === reqId.current) setLoadingMore(false);
    }
  }, [loading, loadingMore, refreshing, fromCache, page, lastPage, search, moduleKey]);

  return {
    query,
    setQuery,
    search,
    submitSearch: () => setSearch(query.trim()),
    items,
    total,
    label,
    loading,
    refreshing,
    loadingMore,
    error,
    fromCache,
    savedAt,
    hasMore: !fromCache && page < lastPage,
    reload: () => loadFirstPage('initial'),
    refresh: () => loadFirstPage('refresh'),
    loadMore,
  };
}
