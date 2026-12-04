/**
 * Modo gallo — datos del repartidor.
 * GET /modo-gallo/entregas: recolecciones (módulo `pickups`) asignadas al usuario
 * como chofer y pendientes. Las acciones (`start_route`, `deliver`) van por la
 * Bandeja como cualquier acción de módulo (ver ./actions.ts).
 */
import { apiRequest } from '../../api/client';
import { getCache, setCache } from '../../lib/cache';

export const PICKUPS_MODULE = 'pickups';
export const PICKUPS_LABEL = 'Recolecciones';

export type EntregaStatus = 'programada' | 'en_ruta' | 'recolectada' | (string & {});

export interface EntregaItem {
  id: number | string;
  description?: string | null;
  quantity?: number | string | null;
  unit?: string | null;
  product_id?: number | string | null;
  product_name?: string | null;
  sales_order_id?: number | string | null;
  sales_order_number?: string | null;
}

export interface Entrega {
  id: number | string;
  number?: string | null;
  type?: string | null;
  type_label?: string | null;
  status: EntregaStatus;
  status_label?: string | null;
  /** `YYYY-MM-DD` */
  scheduled_date?: string | null;
  time_window?: string | null;
  counterpart?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  address?: string | null;
  notes?: string | null;
  /** También es el `base_version` de las acciones. */
  updated_at?: string | null;
  items?: EntregaItem[] | null;
}

export async function fetchEntregas(): Promise<Entrega[]> {
  const res = await apiRequest<{ data?: Entrega[] } | Entrega[]>('/modo-gallo/entregas');
  const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
  return list.filter((e) => e && e.id !== undefined && e.id !== null);
}

export const ENTREGAS_CACHE_KEY = 'modogallo.entregas';

/* ------------------------------------------------------------------ */
/* Marcas locales «entregada» (se mandó por la Bandeja, quizá sin red)  */
/* ------------------------------------------------------------------ */

const DELIVERED_KEY = 'modogallo.entregadas';

export type DeliveredMarks = Record<string, number>;

export async function loadDeliveredMarks(): Promise<DeliveredMarks> {
  const c = await getCache<DeliveredMarks>(DELIVERED_KEY);
  return c?.data && typeof c.data === 'object' ? c.data : {};
}

export async function saveDeliveredMarks(marks: DeliveredMarks): Promise<void> {
  await setCache(DELIVERED_KEY, marks);
}

/* ------------------------------------------------------------------ */
/* Geocodificación guardada (para no repetirla y tenerla sin red)       */
/* ------------------------------------------------------------------ */

export interface LatLng {
  lat: number;
  lng: number;
}

const geoKey = (address: string) => `modogallo.geo.${address.trim().toLowerCase()}`;

export async function getCachedGeocode(address: string): Promise<LatLng | null> {
  const c = await getCache<LatLng>(geoKey(address));
  const d = c?.data;
  return d && Number.isFinite(d.lat) && Number.isFinite(d.lng) ? d : null;
}

export async function setCachedGeocode(address: string, p: LatLng): Promise<void> {
  await setCache(geoKey(address), p);
}

/* ------------------------------------------------------------------ */
/* Presentación                                                        */
/* ------------------------------------------------------------------ */

export const STATUS_LABEL: Record<string, string> = {
  programada: 'Programada',
  en_ruta: 'En ruta',
  recolectada: 'Recolectada',
  entregada: 'Entregada',
};

export function statusLabel(e: Entrega, status: string): string {
  if (status === e.status && e.status_label) return e.status_label;
  return STATUS_LABEL[status] ?? e.status_label ?? status;
}

export function entregaTitle(e: Entrega): string {
  return e.counterpart?.trim() || e.contact_name?.trim() || e.number || `Entrega #${e.id}`;
}

export function formatQuantity(q: unknown): string {
  const n = typeof q === 'number' ? q : typeof q === 'string' && q.trim() !== '' ? Number(q) : NaN;
  if (!Number.isFinite(n)) return typeof q === 'string' ? q : '';
  return n.toLocaleString('es-MX', { maximumFractionDigits: 3 });
}

export function itemName(it: EntregaItem): string {
  return it.product_name?.trim() || it.description?.trim() || 'Material';
}
