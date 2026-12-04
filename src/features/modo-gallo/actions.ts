/**
 * Acciones del Modo gallo sobre el módulo genérico `pickups`, con el mismo
 * mecanismo que `ActionSheet` (src/features/formularios): `submitAction` →
 * Bandeja (`Idempotency-Key`, `occurred_at`, multipart con `files[photos][]`,
 * firma en data URI, 409/422, «pendiente de envío»).
 */
import type { ActionDef, FormField, FormSchema } from '../../api/forms';
import { schemaActions } from '../../api/forms';
import type { WriteOutcome } from '../../lib/moduleWrites';
import { actionInitialValues, type FormValues, type LocalFileValue } from '../formularios/schema';
import { submitAction } from '../formularios/submit';
import { PICKUPS_LABEL, PICKUPS_MODULE, entregaTitle, type Entrega } from './api';

export const MAX_PHOTOS = 10;

/** Campos de `deliver` según el contrato (si el esquema aún no está guardado). */
export const DELIVER_FIELDS: FormField[] = [
  { key: 'photos', label: 'Fotos de la entrega', type: 'photos', required: true, min: 1, max: MAX_PHOTOS },
  { key: 'signature_data', label: 'Firma de quien recibe', type: 'signature', required: true },
  { key: 'signed_by_name', label: 'Nombre de quien recibe', type: 'text', required: true },
];

type ActionWithKey = ActionDef & { key: string };

/**
 * Definición de la acción en el esquema de `pickups`; sin esquema (primera vez
 * sin internet) se asume `offline: full` para que quede en la Bandeja y sin
 * `base_version` (el servidor revalida el estatus: `start_route` repetido = 200
 * sin cambios; `deliver` repetido = 422 «ya se registró»).
 */
function actionDef(schema: FormSchema | null | undefined, key: 'start_route' | 'deliver', label: string): ActionWithKey {
  const found = schemaActions(schema).find((a) => a.key === key);
  return found ?? { key, label, offline: 'full', check_version: false };
}

function base(e: Entrega) {
  return {
    module: PICKUPS_MODULE,
    moduleLabel: PICKUPS_LABEL,
    recordId: String(e.id),
    baseVersion: e.updated_at ?? null,
    recordTitle: [e.number, entregaTitle(e)].filter(Boolean).join(' · '),
  };
}

export function submitStartRoute(e: Entrega, schema: FormSchema | null | undefined): Promise<WriteOutcome> {
  const action = actionDef(schema, 'start_route', 'Iniciar ruta');
  const fields = (action.fields ?? []).filter((f) => f.hidden);
  return submitAction({
    ...base(e),
    action,
    fields,
    values: actionInitialValues(fields, null),
  });
}

export interface DeliverInput {
  photos: LocalFileValue[];
  /** `data:image/png;base64,…` */
  signature: string;
  signedBy: string;
}

export function submitDeliver(e: Entrega, schema: FormSchema | null | undefined, input: DeliverInput): Promise<WriteOutcome> {
  const action = actionDef(schema, 'deliver', 'Entregar');
  const serverFields = action.fields ?? [];
  const hasAll = DELIVER_FIELDS.every((f) => serverFields.some((s) => s.key === f.key));
  // Campos del servidor (incluidos ocultos con default) si traen los tres del contrato.
  const fields = hasAll ? serverFields : DELIVER_FIELDS;
  const values: FormValues = {
    ...actionInitialValues(fields, null),
    photos: input.photos,
    signature_data: input.signature,
    signed_by_name: input.signedBy.trim(),
  };
  return submitAction({ ...base(e), action, fields, values });
}

/** 422 «Esta entrega ya se registró.»: se trata como entregada, no como error. */
export function isAlreadyDelivered(out: WriteOutcome): boolean {
  if (out.kind !== 'error' || out.status !== 422) return false;
  const texts = [out.message, ...Object.values(out.errors ?? {}).flat()];
  return texts.some((t) => typeof t === 'string' && /ya se registr/i.test(t));
}

/** Folios de las entregas de material generadas (`result.material_delivery_reports`). */
export function generatedReports(response: unknown): string[] {
  const r = response && typeof response === 'object' ? (response as { result?: unknown }).result : undefined;
  const list = r && typeof r === 'object' ? (r as { material_delivery_reports?: unknown }).material_delivery_reports : undefined;
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => (x && typeof x === 'object' ? (x as { report_number?: unknown; id?: unknown }).report_number ?? (x as { id?: unknown }).id : null))
    .filter((v) => v !== null && v !== undefined && v !== '')
    .map(String);
}

/** Mensaje de un rechazo definitivo (422 con errores por campo). */
export function outcomeMessage(out: Extract<WriteOutcome, { kind: 'error' }>): string {
  const firsts = out.errors ? Object.values(out.errors).map((v) => v?.[0]).filter(Boolean) : [];
  return [out.message, ...firsts.filter((m) => m !== out.message)].filter(Boolean).join(' ');
}
