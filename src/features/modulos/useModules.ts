import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useCallback, useMemo } from 'react';
import { api } from '../../api/client';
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

/** Catálogo de módulos de solo lectura (`GET /modulos`), con caché sin conexión. */
export function useModules(enabled = true): ModulesState {
  const fetcher = useCallback(() => api.modules(), []);
  const state = useCachedFetch<MobileModule[]>(enabled ? cacheKeys.modules : null, fetcher);
  const modules = useMemo(() => (Array.isArray(state.data) ? state.data : []), [state.data]);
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
