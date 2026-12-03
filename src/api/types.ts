/**
 * Tipos del API móvil (Laravel: /api/mobile/v1).
 * Todos los campos se tratan como opcionales/nullable para ser tolerantes
 * a cambios del backend.
 */

export type Permissions = Record<string, string[]>;

export interface Role {
  id: number;
  name: string;
}

export interface User {
  id: number;
  name: string;
  email: string;
  role?: Role | null;
  is_admin?: boolean;
  permissions?: Permissions | null;
}

export interface LoginResponse {
  token: string;
  user: User;
  /** ISO 8601: vencimiento del token (`MOBILE_TOKEN_DAYS`, 90 días). */
  expires_at?: string | null;
}

export interface CustomerRef {
  id?: number;
  name?: string | null;
  company?: string | null;
}

export interface TechnicianRef {
  id?: number;
  name?: string | null;
}

export interface ReportSummary {
  id: number;
  folio?: string | null;
  status?: string | null;
  status_label?: string | null;
  service_date?: string | null;
  customer?: CustomerRef | null;
  technician?: TechnicianRef | null;
  service_type?: string | null;
  is_signed?: boolean | null;
  updated_at?: string | null;
}

export interface ReportImage {
  id: number | string;
  url: string;
  caption?: string | null;
}

export interface ReportDetail extends ReportSummary {
  images?: ReportImage[] | null;
  pdf_url?: string | null;
  // El resto de campos se desconoce: se renderizan de forma genérica.
  [key: string]: unknown;
}

export interface PaginationMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export interface Paginated<T> {
  data: T[];
  meta?: Partial<PaginationMeta> | null;
}

export interface ServiceItem {
  id: number;
  title?: string | null;
  status?: string | null;
  status_label?: string | null;
  scheduled_at?: string | null;
  customer?: CustomerRef | string | null;
  technician?: TechnicianRef | string | null;
  address?: string | null;
}

/* ------------------------------------------------------------------ */
/* Más módulos (consulta genérica de solo lectura: /modulos)           */
/* ------------------------------------------------------------------ */

/** Módulo del panel visible para el rol (`GET /modulos`). */
export interface MobileModule {
  key: string;
  label: string;
  group?: string | null;
  /** Nombre MaterialIcons en snake_case (puede no existir: usar `apps`). */
  icon?: string | null;
}

/** Registro de un módulo en la lista (`GET /modulos/{key}`). */
export interface ModuleRecordSummary {
  id: number | string;
  title: string;
  subtitle?: string | null;
  status?: string | null;
  status_label?: string | null;
  amount?: number | null;
  /** Qué es el monto (p. ej. «Saldo», «Existencia»); lo deduce el backend del campo declarado. */
  amount_label?: string | null;
  /** `money` (default) o `number` (cantidades: existencia, calificación…). */
  amount_type?: 'money' | 'number' | (string & {}) | null;
  /** ISO 8601. */
  date?: string | null;
}

export interface ModuleRecordsMeta extends PaginationMeta {
  module?: string;
  label?: string;
}

export interface ModuleRecordsPage {
  data: ModuleRecordSummary[];
  meta?: Partial<ModuleRecordsMeta> | null;
}

export type ModuleFieldType =
  | 'text'
  | 'longtext'
  | 'money'
  | 'number'
  | 'date'
  | 'datetime'
  | 'bool'
  | 'status'
  | 'email'
  | 'phone'
  | 'url'
  | 'image';

export interface ModuleField {
  label: string;
  /** Tipos desconocidos se muestran como texto. */
  type: ModuleFieldType | (string & {});
  value: string | number | boolean | null;
}

export interface ModuleChildItem {
  title: string;
  subtitle?: string | null;
  amount?: number | null;
}

export interface ModuleChildSection {
  label: string;
  items: ModuleChildItem[];
}

/** Detalle de un registro (`GET /modulos/{key}/{id}`). */
export interface ModuleRecordDetail extends ModuleRecordSummary {
  module?: string | null;
  module_label?: string | null;
  fields?: ModuleField[] | null;
  children?: ModuleChildSection[] | null;
}
