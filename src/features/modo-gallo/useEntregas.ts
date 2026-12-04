import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutbox } from '../../context/OutboxContext';
import { useCachedFetch } from '../../hooks/useCachedFetch';
import {
  ENTREGAS_CACHE_KEY,
  PICKUPS_MODULE,
  fetchEntregas,
  loadDeliveredMarks,
  saveDeliveredMarks,
  type DeliveredMarks,
  type Entrega,
} from './api';

export interface EntregaView {
  entrega: Entrega;
  /** Estatus efectivo (con lo que está en la Bandeja): `entregada` si ya se mandó. */
  status: string;
  delivered: boolean;
  /** Tiene acciones sin enviar en la Bandeja. */
  pendingSend: boolean;
}

/** Marcas viejas que ya no sirven (la lista del servidor manda). */
const MARK_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Lista de «Mis entregas» con caché sin internet (última lista guardada) y el
 * estado local de lo que se mandó por la Bandeja:
 * - `deliver` sin enviar en la Bandeja → entregada (aunque no haya red).
 * - Marca local «entregada» (al terminar el reporte) → vale mientras la lista
 *   mostrada sea anterior a la marca; una lista nueva del servidor manda
 *   (si se descartó en la Bandeja, la entrega vuelve a aparecer pendiente).
 * - `start_route` sin enviar → «En ruta».
 */
export function useEntregas() {
  const fetchState = useCachedFetch<Entrega[]>(ENTREGAS_CACHE_KEY, fetchEntregas);
  const { items: outbox } = useOutbox();
  const [marks, setMarks] = useState<DeliveredMarks>({});

  useEffect(() => {
    let alive = true;
    void loadDeliveredMarks().then((m) => {
      if (!alive) return;
      const now = Date.now();
      const kept: DeliveredMarks = {};
      for (const [id, ts] of Object.entries(m)) if (now - ts < MARK_TTL_MS) kept[id] = ts;
      setMarks((p) => ({ ...kept, ...p }));
    });
    return () => {
      alive = false;
    };
  }, []);

  // Acciones de `pickups` aún sin enviar, por registro.
  const unsent = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const i of outbox) {
      const m = i.module;
      if (!m || m.module !== PICKUPS_MODULE || m.op !== 'action' || !m.recordId) continue;
      const set = map.get(m.recordId) ?? new Set<string>();
      set.add(m.action ?? '');
      map.set(m.recordId, set);
    }
    return map;
  }, [outbox]);

  const markDelivered = useCallback((id: string) => {
    setMarks((p) => {
      const n = { ...p, [id]: Date.now() };
      void saveDeliveredMarks(n);
      return n;
    });
  }, []);

  const { data, savedAt } = fetchState;
  const list: EntregaView[] = useMemo(() => {
    const out = (data ?? []).map((e) => {
      const id = String(e.id);
      const actions = unsent.get(id);
      const mark = marks[id];
      const delivered = !!actions?.has('deliver') || (!!mark && mark > (savedAt ?? 0));
      const status = delivered ? 'entregada' : actions?.has('start_route') && e.status === 'programada' ? 'en_ruta' : e.status;
      return { entrega: e, status, delivered, pendingSend: !!actions?.size };
    });
    // Pendientes primero (en el orden del servidor), entregadas al final.
    return [...out.filter((v) => !v.delivered), ...out.filter((v) => v.delivered)];
  }, [data, savedAt, unsent, marks]);

  const pendingCount = list.filter((v) => !v.delivered).length;

  return { ...fetchState, list, pendingCount, markDelivered };
}
