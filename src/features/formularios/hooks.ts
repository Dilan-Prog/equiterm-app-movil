import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { formsApi, schemaActions, type ActionDef, type CatalogContext, type CatalogOption, type FormField, type FormSchema, type OperationDef } from '../../api/forms';
import { useAuth } from '../../context/AuthContext';
import { useOnline } from '../../hooks/useOnline';
import { getCatalogLabels, getSchema, saveCatalogOptions, saveSchema, searchCatalogOptions } from '../../lib/db';
import { catalogCacheKey, isDependent } from './schema';

/* ------------------------------------------------------------------ */
/* Esquema (cacheado en SQLite por schema_version)                      */
/* ------------------------------------------------------------------ */

export interface SchemaState {
  /** `undefined` = desconocido (sin caché y sin red) · `null` = módulo sin escrituras. */
  schema: FormSchema | null | undefined;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
}

const refreshedThisSession = new Map<string, number>();
const SCHEMA_TTL_MS = 5 * 60 * 1000;
const prefetched = new Set<string>();

export function useFormSchema(module: string): SchemaState {
  const online = useOnline();
  const [schema, setSchema] = useState<FormSchema | null | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      let cached: FormSchema | null | undefined;
      try {
        cached = await getSchema(module);
      } catch {
        cached = undefined;
      }
      if (!alive) return;
      if (cached !== undefined) setSchema(cached);
      const last = refreshedThisSession.get(module) ?? 0;
      const fresh = cached !== undefined && Date.now() - last < SCHEMA_TTL_MS && nonce === 0;
      if (online === false || fresh) {
        setLoading(false);
        return;
      }
      try {
        const s = await formsApi.schema(module);
        refreshedThisSession.set(module, Date.now());
        if (!cached || cached.schema_version !== s.schema_version || JSON.stringify(cached) !== JSON.stringify(s)) await saveSchema(module, s);
        if (!alive) return;
        setSchema(s);
        setError(null);
        void prefetchCatalogs(module, s.fields).then(async () => {
          for (const a of schemaActions(s)) if (a.fields?.length) await prefetchCatalogs(module, a.fields, 2, `${a.key}.`);
        });
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError('Error inesperado', 0);
        if (err.status === 404 || err.status === 403) {
          // Módulo sin formulario en la app (o sin permiso): solo lectura.
          refreshedThisSession.set(module, Date.now());
          await saveSchema(module, null).catch(() => undefined);
          if (alive) setSchema(null);
        } else if (alive) setError(err);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [module, online, nonce]);

  return { schema, loading, error, reload: () => setNonce((n) => n + 1) };
}

/**
 * Descarga en segundo plano las primeras páginas de cada catálogo `relation`
 * (también los de `lines`) para poder elegir sin internet. Una vez por sesión.
 */
export async function prefetchCatalogs(module: string, fields: FormField[], pages = 4, prefix = ''): Promise<void> {
  const paths: string[] = [];
  // Los dependientes se guardan por combinación al usarlos (no se pueden adivinar).
  for (const f of fields) {
    if (f.type === 'relation' && !isDependent(f)) paths.push(`${prefix}${f.key}`);
    if (f.type === 'lines') for (const s of f.fields ?? []) if (s.type === 'relation' && !isDependent(s)) paths.push(`${prefix}${f.key}.${s.key}`);
  }
  for (const p of paths) {
    const k = `${module}|${p}`;
    if (prefetched.has(k)) continue;
    prefetched.add(k);
    try {
      for (let page = 1; page <= pages; page++) {
        const res = await formsApi.catalog(module, p, { page });
        await saveCatalogOptions(module, p, res.data);
        if (!res.meta?.last_page || page >= res.meta.last_page) break;
      }
    } catch {
      prefetched.delete(k);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Catálogo con buscador (en línea → caché local; sin red → caché)     */
/* ------------------------------------------------------------------ */

export interface CatalogState {
  options: CatalogOption[];
  loading: boolean;
  offline: boolean;
  search: (q: string) => void;
  loadMore: () => void;
}

/**
 * `ctx`: `record_id` / `depends` del catálogo dependiente. La caché local es
 * por combinación (`campo?record_id=…&depends[x]=…`) para no mezclar opciones.
 */
export function useCatalog(module: string, field: string, active: boolean, ctx?: CatalogContext | null): CatalogState {
  const cacheField = catalogCacheKey(field, ctx);
  const filterKey = cacheField;
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const online = useOnline();
  const [options, setOptions] = useState<CatalogOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const [q, setQ] = useState('');
  const page = useRef({ current: 1, last: 1 });
  const req = useRef(0);

  const run = useCallback(
    async (term: string) => {
      const id = ++req.current;
      setLoading(true);
      // Primero lo guardado (instantáneo).
      try {
        const local = await searchCatalogOptions(module, cacheField, term);
        if (id === req.current) setOptions(local);
      } catch {
        // ignorar
      }
      if (online === false) {
        if (id === req.current) {
          setOffline(true);
          setLoading(false);
        }
        return;
      }
      try {
        const res = await formsApi.catalog(module, field, { q: term || undefined, page: 1, ...(ctxRef.current ?? {}) });
        await saveCatalogOptions(module, cacheField, res.data).catch(() => undefined);
        if (id !== req.current) return;
        page.current = { current: 1, last: Number(res.meta?.last_page ?? 1) || 1 };
        setOptions(res.data);
        setOffline(false);
      } catch {
        if (id === req.current) setOffline(true);
      } finally {
        if (id === req.current) setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [module, field, online, filterKey],
  );

  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => void run(q.trim()), q ? 350 : 0);
    return () => clearTimeout(t);
  }, [active, q, run]);

  const loadMore = useCallback(async () => {
    if (offline || loading || page.current.current >= page.current.last) return;
    const id = req.current;
    setLoading(true);
    try {
      const next = page.current.current + 1;
      const res = await formsApi.catalog(module, field, { q: q.trim() || undefined, page: next, ...(ctxRef.current ?? {}) });
      await saveCatalogOptions(module, cacheField, res.data).catch(() => undefined);
      if (id !== req.current) return;
      page.current = { current: next, last: Number(res.meta?.last_page ?? next) || next };
      setOptions((prev) => {
        const seen = new Set(prev.map((o) => String(o.value)));
        return [...prev, ...res.data.filter((o) => !seen.has(String(o.value)))];
      });
    } catch {
      // se reintenta al seguir bajando
    } finally {
      if (id === req.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offline, loading, module, field, q, filterKey]);

  return { options, loading, offline, search: setQ, loadMore };
}

/**
 * Etiquetas de valores ya elegidos: caché local y, si falta alguna y hay red,
 * `ids[]` (con el mismo `record_id`/`depends`: `filter_by_record` exige el registro).
 */
export function useCatalogLabels(module: string, field: string, values: string[], ctx?: CatalogContext | null): Record<string, CatalogOption> {
  const cacheField = catalogCacheKey(field, ctx);
  const online = useOnline();
  const [labels, setLabels] = useState<Record<string, CatalogOption>>({});
  const key = values.join('|');
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  useEffect(() => {
    let alive = true;
    const real = values.filter((v) => v && !v.startsWith('local:'));
    if (!real.length) {
      setLabels({});
      return;
    }
    (async () => {
      const local = {
        ...(await getCatalogLabels(module, field, real).catch(() => ({}) as Record<string, CatalogOption>)),
        ...(cacheField !== field ? await getCatalogLabels(module, cacheField, real).catch(() => ({}) as Record<string, CatalogOption>) : {}),
      };
      if (!alive) return;
      setLabels(local);
      const missing = real.filter((v) => !local[v]);
      if (!missing.length || online === false) return;
      try {
        // Con ids[] el servidor no aplica los filtros (muestra la etiqueta aunque ya no cumpla).
        const res = await formsApi.catalog(module, field, { ids: missing, ...(ctxRef.current ?? {}) });
        await saveCatalogOptions(module, cacheField, res.data).catch(() => undefined);
        if (!alive) return;
        const next = { ...local };
        for (const o of res.data) next[String(o.value)] = o;
        setLabels(next);
      } catch {
        // se muestra el id
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [module, field, key, online, cacheField]);
  return labels;
}

/* ------------------------------------------------------------------ */
/* Permisos y disponibilidad sin internet                              */
/* ------------------------------------------------------------------ */

export interface ModuleAbilities {
  /** El usuario no puede usar este módulo para escribir (admin_only sin ser admin). */
  hidden: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  /** La operación exige conexión (`online_only` u `offline: online`). */
  needsInternet: (op: OperationDef | null | undefined) => boolean;
  actions: (ActionDef & { key: string })[];
  canAction: (a: ActionDef) => boolean;
}

/**
 * Permisos: manda `permissions` del esquema (ya calculado por el servidor con el
 * permiso propio de cada operación, p. ej. `chemical-planning` crea con `edit` o
 * `goals` usa `crm-reports`). Solo si no llega se usa el `permission` de la
 * operación/acción contra los permisos del usuario.
 */
export function useModuleAbilities(module: string, schema: FormSchema | null | undefined): ModuleAbilities {
  const { user, can } = useAuth();
  return useMemo(() => {
    const isAdmin = !!user?.is_admin;
    const hidden = !schema || (!!schema.admin_only && !isAdmin);
    const perms = schema?.permissions ?? {};
    const panelCan = (perm: string) => {
      // `otro-modulo,accion`
      if (perm.includes(',')) {
        const [m, act] = perm.split(',');
        return can(m.trim(), act.trim());
      }
      return can(module, perm);
    };
    const opAllowed = (key: 'create' | 'edit' | 'delete', op: OperationDef | null | undefined) => {
      if (hidden || !op) return false;
      const p = (perms as Record<string, unknown>)[key];
      return typeof p === 'boolean' ? p : panelCan(op.permission || key);
    };
    const needsInternet = (op: OperationDef | null | undefined) => !!schema?.online_only || op?.offline === 'online';
    const actions = schemaActions(schema);
    return {
      hidden,
      canCreate: opAllowed('create', schema?.create),
      canEdit: opAllowed('edit', schema?.update),
      canDelete: opAllowed('delete', schema?.delete),
      needsInternet,
      actions,
      canAction: (a: ActionDef) => {
        if (hidden || (a.admin_only && !isAdmin)) return false;
        const byAction = a.key ? perms.actions?.[a.key] : undefined;
        if (typeof byAction === 'boolean') return byAction;
        return panelCan(a.permission || 'edit');
      },
    };
  }, [schema, user, can, module]);
}
