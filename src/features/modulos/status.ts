import { statusTone, type ChipTone } from '../../ui';

/**
 * Tono del chip de estatus en «Más módulos» por palabra clave (etiqueta en
 * español o código crudo del API). El orden importa: lo negativo y lo parcial
 * se revisan antes que lo positivo («Inactivo», «Pendiente de pago»,
 * «Parcialmente entregado»).
 */
const RULES: [RegExp, ChipTone][] = [
  [/(inactiv|inactive|suspend|archiv|eliminad|deleted|reembols|refund)/, 'neutral'],
  [/(no_disponible|unavailable|sin_existencia|cancel|rechaz|reject|abandon|vencid|overdue|expir|perdid|lost|descart|discard|agotad|out_of_stock|error|fall|fail|bloquead|blocked)/, 'err'],
  [/(pendient|pending|borrador|draft|parcial|partial|sobre_pedido|backorder|espera|waiting|on_hold|por_cotizar|sin_leer|unread|por_vencer|programad|scheduled)/, 'warn'],
  [/(proceso|progress|enviad|sent|envian|sending|transit|preparac|preparando|curso|abiert|open|nuev|new|contactad|cotizad|quoted|solicitad|requested|iniciad|started|conteo|en_compra|lead)/, 'info'],
  [/(pagad|paid|aceptad|accepted|activ|complet|aprobad|approved|firmad|signed|entregad|delivered|ganad|won|disponib|available|in_stock|conciliad|reconcil|cobrad|recibid|received|terminad|finaliz|finished|done|publicad|published|liberad|released|aplicad|applied|cubiert)/, 'ok'],
];

function norm(s?: unknown): string {
  return (s == null ? '' : String(s))
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

export function moduleStatusTone(status?: string | null, label?: string | null): ChipTone {
  for (const text of [norm(label), norm(status)]) {
    if (!text) continue;
    for (const [re, tone] of RULES) if (re.test(text)) return tone;
  }
  return statusTone(status ?? label).tone;
}
