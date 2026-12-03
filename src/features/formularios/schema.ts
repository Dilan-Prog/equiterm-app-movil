/**
 * Lógica pura del formulario genérico: valores iniciales, visible_when,
 * validación en el teléfono, conversión al `data` del contrato y vista
 * optimista del registro mientras espera en la Bandeja.
 */
import type { CatalogContext, FormField, FormOption, VisibleWhen } from '../../api/forms';
import type { ModuleField, ModuleRecordDetail, ModuleRecordSummary } from '../../api/types';
import type { LocalFile } from '../../lib/moduleWrites';

export type FormValues = Record<string, unknown>;
export type FormErrors = Record<string, string>;

/** Archivo elegido en el teléfono (aún no enviado). */
export interface LocalFileValue {
  local: true;
  uri: string;
  name: string;
  type: string;
  width?: number;
  height?: number;
}

export function isLocalFile(v: unknown): v is LocalFileValue {
  return !!v && typeof v === 'object' && (v as { local?: unknown }).local === true && typeof (v as { uri?: unknown }).uri === 'string';
}

/** URL de un archivo del servidor (texto o `{url}`/`{path}`). */
export function remoteUrl(v: unknown): string | null {
  if (typeof v === 'string' && v) return v;
  if (v && typeof v === 'object') {
    const o = v as { url?: unknown; path?: unknown; src?: unknown };
    for (const c of [o.url, o.src, o.path]) if (typeof c === 'string' && c) return c;
  }
  return null;
}

export const NUMERIC_TYPES = new Set(['number', 'integer', 'money', 'percent']);
export const TEXT_TYPES = new Set(['text', 'longtext', 'email', 'phone', 'url', 'secret', 'color']);

/* ------------------------------------------------------------------ */
/* Valores                                                             */
/* ------------------------------------------------------------------ */

export function emptyValue(f: FormField): unknown {
  switch (f.type) {
    case 'bool':
      return false;
    case 'multiselect':
    case 'photos':
    case 'tags':
    case 'keyvalue':
    case 'lines':
      return [];
    case 'relation':
      return f.multiple ? [] : null;
    case 'photo':
    case 'file':
    case 'signature':
    case 'select':
      return null;
    default:
      return '';
  }
}

export function isEmpty(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

/** Convierte un valor del servidor (o `default`) a la forma que usa el formulario. */
export function toFormValue(f: FormField, raw: unknown): unknown {
  if (raw === undefined || raw === null) return emptyValue(f);
  // Solo escritura: el servidor nunca manda el valor (a lo más `{has_value}`).
  if (f.write_only && typeof raw === 'object') return emptyValue(f);
  switch (f.type) {
    case 'number':
    case 'integer':
    case 'money':
    case 'percent':
      return typeof raw === 'number' || typeof raw === 'string' ? String(raw) : '';
    case 'bool':
      return raw === true || raw === 1 || raw === '1' || raw === 'true';
    case 'select':
      return raw === '' ? null : String(raw);
    case 'multiselect':
      return Array.isArray(raw) ? raw.map(String) : [String(raw)];
    case 'relation':
      if (f.multiple) return Array.isArray(raw) ? raw.map(String) : [String(raw)];
      return Array.isArray(raw) ? (raw[0] !== undefined ? String(raw[0]) : null) : String(raw);
    case 'tags':
      return Array.isArray(raw) ? raw.map(String) : String(raw).split(',').map((s) => s.trim()).filter(Boolean);
    case 'keyvalue':
      if (Array.isArray(raw)) return raw.map((r) => ({ key: String((r as { key?: unknown })?.key ?? ''), value: String((r as { value?: unknown })?.value ?? '') }));
      if (typeof raw === 'object') return Object.entries(raw as Record<string, unknown>).map(([key, value]) => ({ key, value: String(value ?? '') }));
      return [];
    case 'lines': {
      const rows = Array.isArray(raw) ? raw : [];
      const sub = f.fields ?? [];
      return rows.map((r) => {
        const row = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
        const out: FormValues = { ...row };
        for (const s of sub) out[s.key] = toFormValue(s, row[s.key]);
        return out;
      });
    }
    case 'photos':
      return Array.isArray(raw) ? raw : [raw];
    case 'date':
      return typeof raw === 'string' ? raw.slice(0, 10) : '';
    case 'time':
      return typeof raw === 'string' ? raw.slice(0, 5) : '';
    case 'secret':
      return '';
    default:
      return typeof raw === 'object' ? raw : String(raw);
  }
}

export function initialValues(fields: FormField[], source: FormValues | null, mode: 'create' | 'update'): FormValues {
  const out: FormValues = {};
  for (const f of fields) {
    if (mode === 'create') out[f.key] = f.default !== undefined ? toFormValue(f, f.default) : emptyValue(f);
    else out[f.key] = toFormValue(f, source?.[f.key]);
  }
  return out;
}

/**
 * Valores iniciales del diálogo de una acción: `default_from_record` toma el
 * valor actual del registro (de `/valores`), si no `default`.
 */
export function actionInitialValues(fields: FormField[], record: FormValues | null): FormValues {
  const out: FormValues = {};
  for (const f of fields) {
    const fromRecord = f.default_from_record ? record?.[f.default_from_record] : undefined;
    if (fromRecord !== undefined && fromRecord !== null) out[f.key] = toFormValue(f, fromRecord);
    // Acciones de estatus: `from_status` = el estatus que el usuario veía.
    else if (f.key === 'from_status' && record?.status !== undefined && record?.status !== null) out[f.key] = toFormValue(f, record.status);
    else out[f.key] = f.default !== undefined ? toFormValue(f, f.default) : emptyValue(f);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Catálogos dependientes (§ 1.1: depends_on / filter_by_record)        */
/* ------------------------------------------------------------------ */

export function isDependent(f: FormField): boolean {
  return !!f.filter_by_record || (Array.isArray(f.depends_on) && f.depends_on.length > 0);
}

export interface CatalogRequest {
  /** `record_id` y `depends[campo]` para el catálogo (y su caché local). */
  ctx: CatalogContext;
  /** Falta algo para pedir el catálogo: mensaje para el usuario («Elige primero X»). */
  blocked: string | null;
}

/**
 * Contexto del catálogo de un `relation` con los valores actuales.
 * `form` = valores del renglón encima de los del formulario/diálogo (así el
 * hermano del renglón gana); si el campo no existe en el formulario se toma
 * del registro (`values`). `labels` da el nombre del campo para el aviso.
 */
export function catalogRequest(
  f: FormField,
  form: FormValues,
  record: FormValues | null,
  recordId: string | null | undefined,
  labels?: Record<string, string>,
): CatalogRequest {
  const depends: Record<string, string> = {};
  let blocked: string | null = null;
  for (const k of Array.isArray(f.depends_on) ? f.depends_on : []) {
    const v = Object.prototype.hasOwnProperty.call(form, k) ? form[k] : record?.[k];
    const name = labels?.[k] ?? k;
    if (isEmpty(v) || Array.isArray(v) || (typeof v === 'object' && v !== null)) {
      blocked ??= `Elige primero «${name}».`;
      continue;
    }
    const s = typeof v === 'boolean' ? (v ? '1' : '0') : String(v);
    if (s.startsWith('local:')) {
      blocked ??= `Disponible cuando se envíe lo elegido en «${name}».`;
      continue;
    }
    depends[k] = s;
  }
  let id: string | null = null;
  if (f.filter_by_record) {
    if (!recordId || String(recordId).startsWith('local:')) blocked ??= 'Disponible cuando el registro ya esté guardado en el servidor.';
    else id = String(recordId);
  }
  return { ctx: { recordId: id, depends: Object.keys(depends).length ? depends : null }, blocked };
}

/** Clave de caché local de un catálogo: una por combinación de registro y dependencias. */
export function catalogCacheKey(field: string, ctx?: CatalogContext | null): string {
  const parts: string[] = [];
  if (ctx?.recordId) parts.push(`record_id=${ctx.recordId}`);
  for (const [k, v] of Object.entries(ctx?.depends ?? {}).sort(([a], [b]) => a.localeCompare(b))) parts.push(`depends[${k}]=${v}`);
  return parts.length ? `${field}?${parts.join('&')}` : field;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/** Valores de un renglón tras cambiar `key`: limpia los subcampos que dependen de él (en cadena). */
export function withRowChange(line: FormField, row: FormValues, key: string, v: unknown): FormValues {
  const next: FormValues = { ...row, [key]: v };
  if (sameValue(row[key], v)) return next;
  const sub = line.fields ?? [];
  const queue = [key];
  const cleared = new Set<string>();
  while (queue.length) {
    const k = queue.shift()!;
    for (const s of sub) {
      if (cleared.has(s.key) || !s.depends_on?.includes(k)) continue;
      cleared.add(s.key);
      next[s.key] = emptyValue(s);
      queue.push(s.key);
    }
  }
  return next;
}

/**
 * Valores del formulario tras cambiar `key`: limpia los campos (y subcampos
 * de renglones sin un hermano con ese nombre) cuyo catálogo depende de él.
 */
export function withChange(fields: FormField[], values: FormValues, key: string, v: unknown): FormValues {
  const next: FormValues = { ...values, [key]: v };
  if (sameValue(values[key], v)) return next;
  const queue = [key];
  const cleared = new Set<string>();
  while (queue.length) {
    const k = queue.shift()!;
    for (const f of fields) {
      if (f.depends_on?.includes(k) && !cleared.has(f.key)) {
        cleared.add(f.key);
        next[f.key] = emptyValue(f);
        queue.push(f.key);
      }
      if (f.type === 'lines' && Array.isArray(next[f.key])) {
        const sub = f.fields ?? [];
        if (sub.some((s) => s.key === k)) continue; // el hermano del renglón manda
        const deps = sub.filter((s) => s.depends_on?.includes(k));
        if (!deps.length) continue;
        next[f.key] = (next[f.key] as FormValues[]).map((row) => {
          let r: FormValues = { ...(row ?? {}) };
          for (const s of deps) if (!isEmpty(r[s.key])) r = withRowChange(f, r, s.key, emptyValue(s));
          return r;
        });
      }
    }
  }
  return next;
}

/** Nuevo renglón de `lines` con los `default` de los subcampos. */
export function newLine(f: FormField): FormValues {
  const row: FormValues = {};
  for (const s of f.fields ?? []) row[s.key] = s.default !== undefined ? toFormValue(s, s.default) : emptyValue(s);
  return row;
}

/* ------------------------------------------------------------------ */
/* visible_when                                                        */
/* ------------------------------------------------------------------ */

function loose(v: unknown): string {
  if (v === true) return '1';
  if (v === false) return '0';
  if (v === null || v === undefined) return '';
  return String(v);
}

/** Cumple `{campo: [valores]}` sobre `values` (comparación como texto; true≈1). */
export function matchesVisibleWhen(rule: VisibleWhen | null | undefined, values: FormValues | null | undefined): boolean {
  if (!rule || typeof rule !== 'object') return true;
  for (const [key, allowed] of Object.entries(rule)) {
    const list = Array.isArray(allowed) ? allowed : [allowed];
    const current = values?.[key];
    const cur = Array.isArray(current) ? current.map(loose) : [loose(current)];
    const ok = list.some((a) => cur.includes(loose(a)) || (loose(a) === 'true' && cur.includes('1')) || (loose(a) === 'false' && cur.includes('0')));
    if (!ok) return false;
  }
  return true;
}

/** Se muestra en el formulario (no `hidden`, cumple `visible_when`, no es `readonly_on_create` al crear). */
export function isFieldShown(f: FormField, values: FormValues, mode: 'create' | 'update'): boolean {
  if (f.hidden) return false;
  if (mode === 'create' && f.readonly_on_create) return false;
  return matchesVisibleWhen(f.visible_when, values);
}

/** En edición vacío = conservar (`secret` y `write_only`). */
export function keepsWhenEmpty(f: FormField): boolean {
  return f.type === 'secret' || !!f.write_only;
}

/* ------------------------------------------------------------------ */
/* Secciones                                                           */
/* ------------------------------------------------------------------ */

export function groupBySection(fields: FormField[]): { section: string | null; fields: FormField[] }[] {
  const out: { section: string | null; fields: FormField[] }[] = [];
  for (const f of fields) {
    const s = f.section?.trim() || null;
    const existing = out.find((g) => g.section === s);
    if (existing) existing.fields.push(f);
    else out.push({ section: s, fields: [f] });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Validación                                                          */
/* ------------------------------------------------------------------ */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_RE = /^(https?:\/\/)?[^\s.]+\.[^\s]+$/i;
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

export function parseNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.replace(/[\s,$%]/g, '');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function validateField(f: FormField, v: unknown, mode: 'create' | 'update'): string | null {
  const t = f.type;
  const required = !!f.required && !(keepsWhenEmpty(f) && mode === 'update') && !(mode === 'update' && f.readonly_on_update);
  if (isEmpty(v)) {
    return required ? (t === 'photo' || t === 'photos' ? 'Agrega una foto.' : t === 'signature' ? 'Falta la firma.' : 'Este campo es obligatorio.') : null;
  }
  if (NUMERIC_TYPES.has(t)) {
    const n = parseNumber(v);
    if (n === null) return 'Escribe un número válido.';
    if (t === 'integer' && !Number.isInteger(n)) return 'Escribe un número entero.';
    if (typeof f.min === 'number' && n < f.min) return `El mínimo es ${f.min}.`;
    if (typeof f.max === 'number' && n > f.max) return `El máximo es ${f.max}.`;
    return null;
  }
  if (typeof v === 'string') {
    const s = v.trim();
    if (t === 'email' && !EMAIL_RE.test(s)) return 'Escribe un correo válido.';
    if (t === 'url' && !URL_RE.test(s)) return 'Escribe una dirección web válida.';
    if (t === 'color' && !COLOR_RE.test(s)) return 'Usa el formato #RRGGBB.';
    if (t === 'phone' && s.replace(/\D/g, '').length < 7) return 'Escribe un teléfono válido.';
    if (t === 'date' && !DATE_RE.test(s)) return 'Fecha inválida.';
    if (t === 'time' && !TIME_RE.test(s)) return 'Hora inválida.';
    if (TEXT_TYPES.has(t)) {
      if (typeof f.min === 'number' && s.length < f.min) return `Escribe al menos ${f.min} caracteres.`;
      if (typeof f.max === 'number' && s.length > f.max) return `Máximo ${f.max} caracteres.`;
    }
    if (f.pattern) {
      const re = phpRegex(f.pattern);
      if (re && !re.test(s)) return 'El formato no es válido.';
    }
  }
  if (Array.isArray(v) && (t === 'lines' || t === 'photos' || t === 'multiselect' || t === 'tags' || t === 'relation' || t === 'keyvalue')) {
    if (typeof f.min === 'number' && v.length < f.min) return t === 'lines' ? `Agrega al menos ${f.min} renglón${f.min === 1 ? '' : 'es'}.` : `Elige al menos ${f.min}.`;
    if (typeof f.max === 'number' && v.length > f.max) return `Máximo ${f.max}.`;
  }
  return null;
}

/**
 * Regla `regex` de Laravel (PCRE con delimitador: `/…/`, `#…#i`, `~…~u`) → RegExp de JS.
 * Sin delimitador se usa tal cual. null si JS no la entiende (la valida el servidor).
 */
export function phpRegex(pattern: string): RegExp | null {
  let body = pattern;
  let flags = '';
  const m = /^([^\w\s\\])([\s\S]*)\1([a-zA-Z]*)$/.exec(pattern);
  if (m) {
    body = m[2];
    flags = [...new Set(m[3].split('').filter((c) => 'imsu'.includes(c)))].join('');
  }
  for (const fl of [flags, flags.replace('u', '')]) {
    try {
      return new RegExp(body, fl);
    } catch {
      // probar sin `u` (más permisivo con escapes de PCRE)
    }
  }
  return null;
}

/** Validación básica (orientativa; la real es la del servidor). Claves tipo Laravel: `items.0.qty`. */
export function validate(fields: FormField[], values: FormValues, mode: 'create' | 'update'): FormErrors {
  const errors: FormErrors = {};
  for (const f of fields) {
    if (!isFieldShown(f, values, mode)) continue;
    if (mode === 'update' && f.readonly_on_update) continue;
    const v = values[f.key];
    const e = validateField(f, v, mode);
    if (e) errors[f.key] = e;
    if (f.type === 'lines' && Array.isArray(v)) {
      v.forEach((row, i) => {
        const r = (row ?? {}) as FormValues;
        for (const s of f.fields ?? []) {
          if (s.hidden || !matchesVisibleWhen(s.visible_when, { ...values, ...r })) continue;
          const se = validateField(s, r[s.key], 'create');
          if (se) errors[`${f.key}.${i}.${s.key}`] = se;
        }
      });
    }
  }
  return errors;
}

/**
 * Errores 422 del servidor → `{ruta: mensaje}`. El contrato final manda la ruta
 * del campo sin prefijo (`customer_id`, `items.0.supplier_id`); por compatibilidad
 * se quitan `data.`/`files.` si llegan. Con `fields`, las rutas se ajustan a lo
 * que pinta el formulario: `photos.0` → `photos`; `items.0.fotos.1` → `items.0.fotos`.
 */
export function serverErrors(errors: Record<string, string[] | string> | undefined | null, fields?: FormField[]): FormErrors {
  const out: FormErrors = {};
  if (!errors) return out;
  for (const [k, v] of Object.entries(errors)) {
    const msg = Array.isArray(v) ? v[0] : typeof v === 'string' ? v : undefined;
    if (!msg) continue;
    let key = k.replace(/^(data|files)\./, '');
    if (fields) {
      const parts = key.split('.');
      const f = fields.find((x) => x.key === parts[0]);
      if (f && f.type !== 'lines' && parts.length > 1) key = f.key;
      else if (f && f.type === 'lines' && parts.length > 3 && /^\d+$/.test(parts[1])) key = parts.slice(0, 3).join('.');
    }
    if (!out[key]) out[key] = String(msg);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Conversión al `data` del contrato                                    */
/* ------------------------------------------------------------------ */

function optionValue(options: FormOption[] | undefined, v: string): unknown {
  const o = options?.find((x) => String(x.value) === v);
  return o ? o.value : v;
}

function relationValue(v: string): unknown {
  return /^\d+$/.test(v) ? Number(v) : v;
}

function convert(f: FormField, v: unknown): unknown {
  switch (f.type) {
    case 'number':
    case 'money':
    case 'percent':
      return parseNumber(v);
    case 'integer': {
      const n = parseNumber(v);
      return n === null ? null : Math.round(n);
    }
    case 'bool':
      return v === true;
    case 'select':
      return isEmpty(v) ? null : optionValue(f.options, String(v));
    case 'multiselect':
      return (Array.isArray(v) ? v : []).map((x) => optionValue(f.options, String(x)));
    case 'relation':
      if (f.multiple) return (Array.isArray(v) ? v : []).map((x) => relationValue(String(x)));
      return isEmpty(v) ? null : relationValue(String(v));
    case 'tags':
      return (Array.isArray(v) ? v : []).map(String).filter((s) => s.trim());
    case 'keyvalue':
      return (Array.isArray(v) ? v : []).filter((r) => r && String((r as { key?: unknown }).key ?? '').trim());
    case 'color':
      return isEmpty(v) ? null : String(v).toUpperCase();
    case 'date':
    case 'time':
    case 'datetime':
    case 'signature':
      return isEmpty(v) ? null : v;
    case 'lines':
      return (Array.isArray(v) ? v : []).map((row) => {
        const r = (row ?? {}) as FormValues;
        const out: FormValues = {};
        // Conserva claves extra del renglón (p. ej. `id` de partidas existentes).
        for (const [k, val] of Object.entries(r)) if (!(f.fields ?? []).some((s) => s.key === k)) out[k] = val;
        for (const s of f.fields ?? []) {
          if (s.type === 'photo' || s.type === 'photos' || s.type === 'file') {
            // Archivos dentro de renglones: los existentes se ignoran en el
            // servidor (§ 3.1) y no hay ruta para subir nuevos: no se mandan.
            delete out[s.key];
          } else if (keepsWhenEmpty(s) && isEmpty(r[s.key])) {
            delete out[s.key];
          } else out[s.key] = convert(s, r[s.key]);
        }
        return out;
      });
    default:
      return typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : (v ?? null);
  }
}

export interface Payload {
  data: Record<string, unknown>;
  files: LocalFile[];
}

/** Valores del formulario → `{data, files}` según el contrato. */
export function toPayload(fields: FormField[], values: FormValues, mode: 'create' | 'update'): Payload {
  const data: Record<string, unknown> = {};
  const files: LocalFile[] = [];
  for (const f of fields) {
    // `hidden` sí se manda (la app lo llena sola); `visible_when` y `readonly_on_*` no.
    if (!matchesVisibleWhen(f.visible_when, values)) continue;
    if (mode === 'update' && f.readonly_on_update) continue;
    if (mode === 'create' && f.readonly_on_create) continue;
    const v = values[f.key];
    if (keepsWhenEmpty(f)) {
      if (isEmpty(v)) continue; // vacío = conservar
      data[f.key] = f.type === 'secret' ? String(v) : convert(f, v);
      continue;
    }
    // Fotos y archivos (§ 3.1): solo se agregan. Los existentes no se mandan
    // (el servidor los ignora); para quitarlos están las acciones del módulo.
    if (f.type === 'photo' || f.type === 'file') {
      if (isLocalFile(v)) files.push({ key: f.key, uri: v.uri, name: v.name, type: v.type });
      continue;
    }
    if (f.type === 'photos') {
      const list = Array.isArray(v) ? v : [];
      for (const x of list) if (isLocalFile(x)) files.push({ key: f.key, uri: x.uri, name: x.name, type: x.type, multiple: true });
      continue;
    }
    if (f.type === 'signature') {
      // Solo una firma nueva (data URI); la guardada no se reenvía.
      if (typeof v === 'string' && v.startsWith('data:')) data[f.key] = v;
      continue;
    }
    data[f.key] = convert(f, v);
  }
  return { data, files };
}

/* ------------------------------------------------------------------ */
/* Vista optimista                                                     */
/* ------------------------------------------------------------------ */

export type LabelLookup = (field: FormField, value: string) => string | undefined;

function displayValue(f: FormField, v: unknown, lookup?: LabelLookup): ModuleField['value'] {
  if (isEmpty(v)) return null;
  switch (f.type) {
    case 'bool':
      return v === true;
    case 'money':
    case 'number':
    case 'integer':
    case 'percent':
      return parseNumber(v);
    case 'select':
      return f.options?.find((o) => String(o.value) === String(v))?.label ?? String(v);
    case 'multiselect':
      return (Array.isArray(v) ? v : []).map((x) => f.options?.find((o) => String(o.value) === String(x))?.label ?? String(x)).join(', ');
    case 'relation': {
      const list = Array.isArray(v) ? v : [v];
      return list.map((x) => lookup?.(f, String(x)) ?? String(x)).join(', ');
    }
    case 'tags':
      return (Array.isArray(v) ? v : []).join(', ');
    case 'keyvalue':
      return (Array.isArray(v) ? v : []).map((r) => `${(r as { key?: string }).key}: ${(r as { value?: string }).value}`).join(' · ');
    case 'lines':
      return `${Array.isArray(v) ? v.length : 0} renglón(es)`;
    case 'photos':
      return `${Array.isArray(v) ? v.length : 0} foto(s)`;
    case 'photo':
      return isLocalFile(v) ? 'Foto nueva' : remoteUrl(v);
    case 'file':
      return isLocalFile(v) ? v.name : remoteUrl(v);
    case 'signature':
      return 'Firmado';
    case 'secret':
      return '••••••';
    default:
      return typeof v === 'object' ? JSON.stringify(v) : String(v);
  }
}

function detailType(f: FormField): string {
  switch (f.type) {
    case 'photo':
      return 'image';
    case 'money':
    case 'date':
    case 'datetime':
    case 'bool':
    case 'email':
    case 'phone':
    case 'url':
    case 'longtext':
      return f.type;
    case 'number':
    case 'integer':
    case 'percent':
      return 'number';
    default:
      return 'text';
  }
}

/** Campos «etiqueta: valor» para el detalle de un registro pendiente. */
export function optimisticFields(fields: FormField[], values: FormValues, lookup?: LabelLookup): ModuleField[] {
  const out: ModuleField[] = [];
  for (const f of fields) {
    if (!matchesVisibleWhen(f.visible_when, values)) continue;
    const v = values[f.key];
    if (isEmpty(v) || f.type === 'secret' || f.write_only || f.hidden) continue;
    const value = displayValue(f, v, lookup);
    const type = detailType(f);
    out.push({ label: f.label, type: type === 'image' && isLocalFile(v) ? 'text' : type, value });
  }
  return out;
}

/** Primer campo de texto con valor (para el subtítulo de un alta pendiente). */
export function firstText(fields: FormField[], values: FormValues, lookup?: LabelLookup): string | undefined {
  for (const f of fields) {
    const v = values[f.key];
    if (isEmpty(v)) continue;
    if (f.type === 'text' || f.type === 'email' || f.type === 'phone') return String(v);
    if (f.type === 'relation' && !f.multiple) return lookup?.(f, String(v));
  }
  return undefined;
}

export function buildOptimisticCreate(
  id: string,
  moduleLabel: string | undefined,
  fields: FormField[],
  values: FormValues,
  lookup?: LabelLookup,
): { row: ModuleRecordSummary; detail: ModuleRecordDetail } {
  const now = new Date().toISOString();
  const money = fields.find((f) => f.type === 'money' && !isEmpty(values[f.key]));
  const row: ModuleRecordSummary = {
    id,
    title: 'Pendiente de folio',
    subtitle: firstText(fields, values, lookup) ?? null,
    status: null,
    status_label: null,
    amount: money ? parseNumber(values[money.key]) : null,
    amount_label: money ? money.label : null,
    amount_type: money ? 'money' : null,
    date: now,
  };
  return { row, detail: { ...row, module_label: moduleLabel ?? null, fields: optimisticFields(fields, values, lookup), children: [] } };
}

/** Detalle existente con los valores editados (por etiqueta). */
export function mergeOptimisticDetail(
  detail: ModuleRecordDetail | null,
  fields: FormField[],
  values: FormValues,
  lookup?: LabelLookup,
): ModuleRecordDetail | null {
  if (!detail) return null;
  const edited = optimisticFields(fields, values, lookup);
  const byLabel = new Map(edited.map((f) => [f.label, f]));
  const current = Array.isArray(detail.fields) ? detail.fields : [];
  const merged = current.map((f) => byLabel.get(f.label) ?? f);
  for (const e of edited) if (!current.some((f) => f.label === e.label)) merged.push(e);
  return { ...detail, fields: merged };
}
