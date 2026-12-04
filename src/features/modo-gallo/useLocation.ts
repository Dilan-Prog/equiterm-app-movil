import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { getCachedGeocode, setCachedGeocode, type LatLng } from './api';

export type PermissionState = 'unknown' | 'granted' | 'denied';

let permissionAsk: Promise<boolean> | null = null;

/** Pide (una vez por sesión de la pantalla) el permiso de ubicación «mientras se usa». */
function ensurePermission(): Promise<boolean> {
  if (!permissionAsk) {
    permissionAsk = (async () => {
      try {
        const cur = await Location.getForegroundPermissionsAsync();
        if (cur.granted) return true;
        if (!cur.canAskAgain) return false;
        const res = await Location.requestForegroundPermissionsAsync();
        return res.granted;
      } catch {
        return false;
      }
    })().finally(() => {
      // Si lo negó, se puede volver a preguntar al reabrir la pantalla.
      setTimeout(() => {
        permissionAsk = null;
      }, 0);
    });
  }
  return permissionAsk;
}

/** Ubicación del dispositivo (última conocida al instante y luego en vivo). */
export function useDeviceLocation(enabled = true): { position: LatLng | null; permission: PermissionState } {
  const [position, setPosition] = useState<LatLng | null>(null);
  const [permission, setPermission] = useState<PermissionState>('unknown');

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let sub: Location.LocationSubscription | null = null;
    (async () => {
      const ok = await ensurePermission();
      if (!alive) return;
      setPermission(ok ? 'granted' : 'denied');
      if (!ok) return;
      try {
        const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60 * 1000 });
        if (alive && last) setPosition({ lat: last.coords.latitude, lng: last.coords.longitude });
      } catch {
        // sin última conocida
      }
      try {
        const s = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, distanceInterval: 25, timeInterval: 10000 },
          (loc) => setPosition({ lat: loc.coords.latitude, lng: loc.coords.longitude }),
        );
        if (alive) sub = s;
        else s.remove();
      } catch {
        // GPS apagado o sin servicio: se queda con la última conocida
      }
    })();
    return () => {
      alive = false;
      sub?.remove();
    };
  }, [enabled]);

  return { position, permission };
}

export type GeocodeStatus = 'idle' | 'loading' | 'ok' | 'failed';

/**
 * Dirección → coordenadas con el geocodificador del sistema (gratis; requiere
 * permiso de ubicación). El resultado se guarda para usarlo sin internet.
 */
export function useGeocode(address: string | null | undefined, permission: PermissionState): { point: LatLng | null; status: GeocodeStatus } {
  const [state, setState] = useState<{ key: string; point: LatLng | null; status: GeocodeStatus }>({ key: '', point: null, status: 'idle' });
  const key = address?.trim() ?? '';

  useEffect(() => {
    if (!key) return;
    let alive = true;
    (async () => {
      const cached = await getCachedGeocode(key);
      if (!alive) return;
      if (cached) {
        setState({ key, point: cached, status: 'ok' });
        return;
      }
      if (permission === 'unknown') return; // esperar al permiso
      if (permission === 'denied') {
        setState({ key, point: null, status: 'failed' });
        return;
      }
      try {
        const res = await Location.geocodeAsync(key);
        const first = res.find((r) => Number.isFinite(r.latitude) && Number.isFinite(r.longitude));
        if (!alive) return;
        if (first) {
          const p = { lat: first.latitude, lng: first.longitude };
          void setCachedGeocode(key, p);
          setState({ key, point: p, status: 'ok' });
        } else setState({ key, point: null, status: 'failed' });
      } catch {
        if (alive) setState({ key, point: null, status: 'failed' });
      }
    })();
    return () => {
      alive = false;
    };
  }, [key, permission]);

  if (!key) return { point: null, status: 'failed' };
  return state.key === key ? { point: state.point, status: state.status } : { point: null, status: 'loading' };
}
