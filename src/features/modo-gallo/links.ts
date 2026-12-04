import { Linking, Platform } from 'react-native';
import type { LatLng } from './api';

/** Texto del destino: la dirección tal cual (Maps la busca mejor) o `lat,lng`. */
function destination(address: string | null | undefined, point: LatLng | null): string | null {
  const a = address?.trim();
  if (a) return a;
  return point ? `${point.lat},${point.lng}` : null;
}

async function openFirst(urls: string[]): Promise<boolean> {
  for (const url of urls) {
    try {
      await Linking.openURL(url);
      return true;
    } catch {
      // siguiente opción
    }
  }
  return false;
}

/** Google Maps con navegación paso a paso; respaldo: Maps en el navegador. */
export function openGoogleNavigation(address: string | null | undefined, point: LatLng | null): Promise<boolean> {
  const q = destination(address, point);
  if (!q) return Promise.resolve(false);
  const e = encodeURIComponent(q);
  const web = `https://www.google.com/maps/dir/?api=1&destination=${e}&travelmode=driving`;
  const urls = Platform.OS === 'android' ? [`google.navigation:q=${e}&mode=d`, web] : [`comgooglemaps://?daddr=${e}&directionsmode=driving`, web];
  return openFirst(urls);
}

/** Waze; respaldo: enlace web de Waze (abre la app si está instalada). */
export function openWaze(address: string | null | undefined, point: LatLng | null): Promise<boolean> {
  const urls: string[] = [];
  const q = address?.trim();
  if (q) urls.push(`waze://?q=${encodeURIComponent(q)}&navigate=yes`);
  if (point) urls.push(`waze://?ll=${point.lat},${point.lng}&navigate=yes`);
  if (q) urls.push(`https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes`);
  else if (point) urls.push(`https://waze.com/ul?ll=${point.lat},${point.lng}&navigate=yes`);
  return openFirst(urls);
}

export function callPhone(phone: string): Promise<boolean> {
  const clean = phone.replace(/[^\d+]/g, '');
  if (!clean) return Promise.resolve(false);
  return openFirst([`tel:${clean}`]);
}
