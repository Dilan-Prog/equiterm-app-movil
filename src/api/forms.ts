/**
 * Escrituras genéricas de módulos (contrato `simari-calderas/docs/api-movil-escrituras.md`).
 * Tipos del esquema de formularios, catálogos, valores y sincronización + endpoints de lectura.
 * Las escrituras (POST/PUT/DELETE) NO van aquí: pasan por la Bandeja (`src/lib/moduleWrites.ts`).
 */
import { apiRequest } from './client';
import type { ModuleRecordDetail, ModuleRecordSummary } from './types';

/* ------------------------------------------------------------------ */
/* Esquema                                                             */
/* ------------------------------------------------------------------ */

export type FormFieldType =
  | 'text'
  | 'longtext'
  | 'email'
  | 'phone'
  | 'url'
  | 'number'
  | 'integer'
  | 'money'
  | 'percent'
  | 'date'
  | 'time'
  | 'datetime'
  | 'bool'
  | 'select'
  | 'multiselect'
  | 'relation'
  | 'lines'
  | 'photo'
  | 'photos'
  | 'file'
  | 'signature'
  | 'secret'
  | 'color'
  | 'tags'
  | 'keyvalue';

export interface FormOption {
  value: string | number | boolean;
  label: string;
  subtitle?: string | null;
}

/** `{campo: [valores]}` sobre los valores actuales del formulario/registro. */
export type VisibleWhen = Record<string, (string | number | boolean | null)[]>;

export interface FormField {
  key: string;
  label: string;
  /** Tipos desconocidos se capturan como texto. */
  type: FormFieldType | (string & {});
  required?: boolean;
  min?: number;
  max?: number;
  step?: number;
  pattern?: string;
  options?: FormOption[];
  /** `relation`: varios valores. */
  multiple?: boolean;
  /** `lines`: subcampos de cada renglón. */
  fields?: FormField[];
  section?: string | null;
  help?: string | null;
  placeholder?: string | null;
  visible_when?: VisibleWhen | null;
  default?: unknown;
  readonly_on_update?: boolean;
  /** Solo se captura al editar: al crear no se muestra ni se manda. */
  readonly_on_create?: boolean;
  /**
   * Solo escritura (p. ej. `cost` de productos): nunca llega en `values`; en
   * edición vacío = conservar (placeholder «Sin cambios»).
   */
  write_only?: boolean;
  /** `secret`: el servidor indica si ya hay valor guardado. */
  has_value?: boolean;
  /** Unidad opcional para números ("kg", "L"). */
  unit?: string | null;
  /** No se muestra; la app lo llena sola (default / default_from_record / valores). */
  hidden?: boolean;
  /** Acciones: valor inicial = valor actual del registro en ese campo. */
  default_from_record?: string | null;
  /**
   * `relation`: campos de los que depende el catálogo (`depends[campo]=valor`).
   * Se resuelven: hermano del renglón → campo del formulario/diálogo → atributo del registro.
   */
  depends_on?: string[] | null;
  /** `relation`: el catálogo se acota con el registro abierto (`record_id` obligatorio). */
  filter_by_record?: boolean | null;
  /** `relation`: módulo de «Más módulos» al que apunta (registros `local:` y abrir el relacionado). */
  target_module?: string | null;
  /** Archivos: tipos aceptados / tamaño máximo (orientativos). */
  accept?: string | string[] | null;
  max_kb?: number | null;
}

export type OfflineMode = 'full' | 'validate' | 'online';

export interface OperationDef {
  offline?: OfflineMode;
  confirm?: string | null;
  label?: string | null;
  /** `false`: el servidor no compara versión; la app no manda `base_version`. */
  check_version?: boolean;
  /** Permiso del panel (`view|create|edit|delete|log` u `otro-modulo,accion`). */
  permission?: string | null;
  visible_when?: VisibleWhen | null;
}

export interface ActionDef extends OperationDef {
  key?: string;
  label: string;
  icon?: string | null;
  /** Permiso del panel requerido (`edit` por omisión). */
  permission?: string | null;
  visible_when?: VisibleWhen | null;
  fields?: FormField[] | null;
  danger?: boolean;
  admin_only?: boolean;
  help?: string | null;
}

export interface FormSchema {
  key: string;
  label: string;
  schema_version: string;
  online_only?: boolean;
  /** Solo administradores (credenciales, configuración, consola SQL). */
  admin_only?: boolean;
  fields: FormField[];
  create?: OperationDef | null;
  update?: OperationDef | null;
  delete?: OperationDef | null;
  actions?: Record<string, ActionDef> | ActionDef[] | null;
  permissions?: {
    create?: boolean;
    edit?: boolean;
    delete?: boolean;
    /** Permiso del usuario por acción. */
    actions?: Record<string, boolean>;
  } | null;
}

/** `GET /formularios`. */
export interface WritableModule {
  key: string;
  label: string;
  group?: string | null;
  icon?: string | null;
  create?: boolean | OperationDef | null;
  update?: boolean | OperationDef | null;
  delete?: boolean | OperationDef | null;
  actions?: string[];
  online_only?: boolean;
  admin_only?: boolean;
  schema_version?: string;
}

/* ------------------------------------------------------------------ */
/* Catálogos, valores, sync                                            */
/* ------------------------------------------------------------------ */

export interface CatalogOption {
  value: string | number;
  label: string;
  subtitle?: string | null;
  /** `payments.allocations.document_id`: saldo y moneda del documento. */
  balance?: number | string | null;
  currency?: string | null;
}

/** Contexto de un catálogo dependiente (§ 1.1). */
export interface CatalogContext {
  /** Id del registro abierto (`filter_by_record`). */
  recordId?: string | null;
  /** `depends[campo]=valor`. */
  depends?: Record<string, string> | null;
}

export interface CatalogPage {
  data: CatalogOption[];
  meta?: { current_page?: number; last_page?: number } | null;
}

export interface RecordValues {
  values: Record<string, unknown>;
  version: string | null;
  actions: { key: string; enabled: boolean }[];
}

export interface SyncItem {
  id: number | string;
  version: string | null;
  row: ModuleRecordSummary;
  detail: ModuleRecordDetail | null;
}

export interface SyncPage {
  data: SyncItem[];
  meta?: { server_time?: string; current_page?: number; last_page?: number } | null;
}

/** Respuesta correcta de escritura. */
export interface WriteResponse {
  data: {
    id: number | string;
    title?: string | null;
    version?: string | null;
    row?: ModuleRecordSummary | null;
    detail?: ModuleRecordDetail | null;
    deleted?: boolean;
  };
  warnings?: string[];
  /** Resultado del adaptador (p. ej. filas de `devops.execute_sql`). */
  result?: unknown;
}

/** 409 con conflicto de versión. */
export interface ConflictInfo {
  server_version: string | null;
  server_values: Record<string, unknown>;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const enc = encodeURIComponent;

/** Acciones del esquema como lista `[{key, ...}]` (el servidor puede mandar objeto o lista). */
export function schemaActions(schema: FormSchema | null | undefined): (ActionDef & { key: string })[] {
  const a = schema?.actions;
  if (!a) return [];
  if (Array.isArray(a)) return a.filter((x) => x && x.key).map((x) => ({ ...x, key: String(x.key) }));
  return Object.entries(a).map(([key, def]) => ({ ...(def ?? { label: key }), key }));
}

/**
 * Opciones con `balance`/`currency` (documentos abiertos de
 * `payments.allocations.document_id`): el saldo va al subtítulo para que
 * también quede en la caché local.
 */
function withBalance(o: CatalogOption): CatalogOption {
  if (!o || o.balance === undefined || o.balance === null || o.balance === '') return o;
  const n = Number(o.balance);
  if (!Number.isFinite(n)) return o;
  let amount: string;
  try {
    amount = n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  } catch {
    amount = n.toFixed(2);
  }
  const saldo = `Saldo $${amount}${o.currency ? ` ${o.currency}` : ''}`;
  const sub = o.subtitle ? String(o.subtitle) : '';
  return { ...o, subtitle: sub.includes(saldo) ? sub : [sub, saldo].filter(Boolean).join(' · ') };
}

/* ------------------------------------------------------------------ */
/* Endpoints                                                           */
/* ------------------------------------------------------------------ */

export const formsApi = {
  async writableModules(): Promise<WritableModule[]> {
    const res = await apiRequest<{ data?: WritableModule[] } | WritableModule[]>('/formularios');
    const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
    return list.filter((m) => m && typeof m.key === 'string');
  },

  async schema(module: string): Promise<FormSchema> {
    const res = await apiRequest<{ data?: FormSchema } & Partial<FormSchema>>(`/modulos/${enc(module)}/esquema`);
    const s = (res?.data ?? res) as FormSchema;
    return { ...s, fields: Array.isArray(s?.fields) ? s.fields : [] };
  },

  /**
   * `field`: `campo`, `lineas.subcampo` o `accion.campo`. Catálogos dependientes
   * (§ 1.1): `record_id=<id>` y `depends[<campo>]=<valor>`.
   */
  async catalog(
    module: string,
    field: string,
    params: { q?: string; page?: number; ids?: (string | number)[] } & CatalogContext = {},
  ): Promise<CatalogPage> {
    const parts: string[] = [];
    if (params.recordId) parts.push(`record_id=${enc(params.recordId)}`);
    for (const [k, v] of Object.entries(params.depends ?? {})) parts.push(`depends[${enc(k)}]=${enc(v)}`);
    if (params.q) parts.push(`q=${enc(params.q)}`);
    if (params.page) parts.push(`page=${params.page}`);
    for (const id of params.ids ?? []) parts.push(`ids[]=${enc(String(id))}`);
    const qs = parts.length ? `?${parts.join('&')}` : '';
    const res = await apiRequest<CatalogPage>(`/modulos/${enc(module)}/catalogo/${enc(field)}${qs}`);
    return { data: Array.isArray(res?.data) ? res.data.map(withBalance) : [], meta: res?.meta ?? null };
  },

  async values(module: string, id: string | number): Promise<RecordValues> {
    const res = await apiRequest<{ data?: RecordValues } & Partial<RecordValues>>(`/modulos/${enc(module)}/${enc(String(id))}/valores`);
    const v = (res?.data && typeof res.data === 'object' && 'values' in res.data ? res.data : res) as RecordValues;
    return {
      values: v?.values && typeof v.values === 'object' ? v.values : {},
      version: v?.version ?? null,
      actions: Array.isArray(v?.actions) ? v.actions : [],
    };
  },

  async sync(module: string, desde: string | null, page: number): Promise<SyncPage> {
    const res = await apiRequest<SyncPage>(`/modulos/${enc(module)}/sync`, { query: { desde: desde ?? undefined, page } });
    return { data: Array.isArray(res?.data) ? res.data : [], meta: res?.meta ?? null };
  },

  async syncIds(module: string): Promise<string[]> {
    const res = await apiRequest<{ ids?: (string | number)[]; data?: { ids?: (string | number)[] } }>(`/modulos/${enc(module)}/sync`, {
      query: { ids: 1 },
    });
    const ids = res?.ids ?? res?.data?.ids ?? [];
    return Array.isArray(ids) ? ids.map(String) : [];
  },
};
