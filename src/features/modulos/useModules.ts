import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useCallback, useMemo } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import type { MobileModule } from '../../api/types';
import { useCachedFetch, type CachedFetchState } from '../../hooks/useCachedFetch';
import { cacheKeys } from '../../lib/cache';
import { resolveIconName, type IconName } from '../../ui';

const FALLBACK_ICON: IconName = 'apps';

/**
 * Ícono del módulo enviado por el servidor (MaterialIcons en snake_case).
 * Si no existe en `MaterialIcons.glyphMap` se usa `apps`.
 */
export function moduleIcon(name?: string | null): IconName {
  if (!name || typeof name !== 'string') return FALLBACK_ICON;
  const candidate = name.trim().toLowerCase() as IconName;
  const glyph = resolveIconName(candidate);
  return glyph in MaterialIcons.glyphMap ? candidate : FALLBACK_ICON;
}

export type ModulesState = CachedFetchState<MobileModule[]> & {
  modules: MobileModule[];
  /**
   * Mostrar el acceso a «Más módulos»: mientras carga o si el servidor
   * devolvió (o hay en caché) al menos un módulo. El servidor decide qué ve cada rol.
   */
  visible: boolean;
};

/**
 * Configuración sensible: el servidor solo la expone a administradores
 * (`ModuleCatalogValidator::allowedFor`). Se filtra también aquí por si la
 * caché local quedó de otra sesión.
 */
export const ADMIN_ONLY_MODULES = new Set(['credentials', 'settings', 'erp-settings', 'devops']);

/** Grupo por omisión de los módulos nuevos si el servidor no manda `group`. */
const DEFAULT_GROUPS: Record<string, string> = {
  users: 'Sistema',
  roles: 'Sistema',
  credentials: 'Sistema',
  settings: 'Sistema',
  'erp-settings': 'Sistema',
  devops: 'Sistema',
  'technical-services': 'Administración',
  goals: 'Administración',
};

/** Catálogo de módulos de solo lectura (`GET /modulos`), con caché sin conexión. */
export function useModules(enabled = true): ModulesState {
  const { user } = useAuth();
  const isAdmin = !!user?.is_admin;
  const fetcher = useCallback(() => api.modules(), []);
  const state = useCachedFetch<MobileModule[]>(enabled ? cacheKeys.modules : null, fetcher);
  const modules = useMemo(
    () =>
      (Array.isArray(state.data) ? state.data : [])
        .filter((m) => isAdmin || !ADMIN_ONLY_MODULES.has(m.key))
        .map((m) => ((m.group ?? '').trim() || !DEFAULT_GROUPS[m.key] ? m : { ...m, group: DEFAULT_GROUPS[m.key] })),
    [state.data, isAdmin],
  );
  const visible = enabled && ((state.loading && !state.error) || modules.length > 0);
  return { ...state, modules, visible };
}

/** Agrupa por `group` conservando el orden del servidor. */
export function groupModules(modules: MobileModule[]): { group: string; items: MobileModule[] }[] {
  const map = new Map<string, MobileModule[]>();
  for (const m of modules) {
    const g = (m.group ?? '').trim() || 'Otros';
    const arr = map.get(g);
    if (arr) arr.push(m);
    else map.set(g, [m]);
  }
  return [...map.entries()].map(([group, items]) => ({ group, items }));
}

/** Búsqueda local sin acentos ni mayúsculas. */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}
