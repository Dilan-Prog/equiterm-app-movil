import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { AGENDA_VIEW_KEY } from './api';
import type { AgendaView } from './types';

const VIEWS: readonly AgendaView[] = ['list', 'week', 'month'];
const isView = (v: unknown): v is AgendaView => typeof v === 'string' && (VIEWS as readonly string[]).includes(v);

/**
 * Última vista de la Agenda elegida en el dispositivo (`equiterm.agendaView`).
 * Sin preferencia guardada usa `fallback` (Lista en teléfono, Semana en tablet).
 * `ready` es `false` mientras se lee AsyncStorage (para no pedir datos de una vista que se va a cambiar).
 */
export function useAgendaViewPref(fallback: AgendaView): { view: AgendaView; setView: (v: AgendaView) => void; ready: boolean } {
  const [stored, setStored] = useState<AgendaView | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(AGENDA_VIEW_KEY)
      .then((v) => {
        if (alive && isView(v)) setStored(v);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const setView = useCallback((v: AgendaView) => {
    setStored(v);
    AsyncStorage.setItem(AGENDA_VIEW_KEY, v).catch(() => undefined);
  }, []);

  return { view: stored ?? fallback, setView, ready };
}
