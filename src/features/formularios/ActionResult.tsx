/**
 * `result` de una respuesta de escritura (contrato § 3, «Respuesta de escritura»).
 * Hoy solo lo manda `devops.execute_sql` (docs/api-movil-modulos/sistema.md):
 *   lectura  → {ok, type:'read', columns, rows, row_count, truncated}
 *   escritura→ {ok, type:'write', message, affected, backup_file}
 *   rechazo  → {ok:false, message, requires_confirmation?}
 * Cualquier otro `result` se muestra como lista clave/valor.
 */
import React from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useTheme } from '../../theme';
import { Text } from '../../ui';
import { Notice } from './ModuleFormScreen';

export interface SqlResult {
  ok?: boolean;
  type?: 'read' | 'write' | string;
  columns?: string[];
  rows?: unknown[][];
  row_count?: number;
  truncated?: boolean;
  message?: string;
  affected?: number;
  backup_file?: string;
  requires_confirmation?: boolean;
}

export function asSqlResult(r: unknown): SqlResult | null {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const o = r as Record<string, unknown>;
  return typeof o.ok === 'boolean' ? (o as SqlResult) : null;
}

/** Rechazo que se puede repetir confirmando (`requires_confirmation`). */
export function needsConfirmation(r: unknown): boolean {
  const s = asSqlResult(r);
  return !!s && s.ok === false && !!s.requires_confirmation;
}

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

function cellText(v: unknown): { text: string; isNull: boolean } {
  if (v === null || v === undefined) return { text: 'NULL', isNull: true };
  if (typeof v === 'object') {
    try {
      return { text: JSON.stringify(v), isNull: false };
    } catch {
      return { text: String(v), isNull: false };
    }
  }
  return { text: String(v), isNull: false };
}

function ResultTable({ columns, rows }: { columns: string[]; rows: unknown[][] }) {
  const { colors } = useTheme();
  // Ancho por columna según el contenido (acotado), para leer sin envolver todo.
  const widths = columns.map((c, i) => {
    let max = c.length;
    for (const r of rows.slice(0, 100)) max = Math.max(max, cellText(r?.[i]).text.length);
    return Math.min(280, Math.max(72, max * 8 + 20));
  });
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator accessibilityLabel="Tabla de resultados; desliza a los lados para ver más columnas">
      <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 8, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', backgroundColor: colors.soft, borderBottomWidth: 1, borderBottomColor: colors.line }}>
          {columns.map((c, i) => (
            <View key={i} style={{ width: widths[i], paddingHorizontal: 8, paddingVertical: 8 }}>
              <Text size={13} weight="semibold" numberOfLines={1} style={{ fontFamily: MONO }}>
                {c}
              </Text>
            </View>
          ))}
        </View>
        {rows.map((r, ri) => (
          <View
            key={ri}
            style={{
              flexDirection: 'row',
              backgroundColor: ri % 2 ? colors.soft : colors.card,
              borderBottomWidth: ri < rows.length - 1 ? 1 : 0,
              borderBottomColor: colors.line,
            }}
          >
            {columns.map((_, ci) => {
              const { text, isNull } = cellText(r?.[ci]);
              return (
                <View key={ci} style={{ width: widths[ci], paddingHorizontal: 8, paddingVertical: 6 }}>
                  <Text size={13} color={isNull ? 'muted' : 'ink'} numberOfLines={4} selectable style={{ fontFamily: MONO }}>
                    {text}
                  </Text>
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function KeyValues({ data }: { data: Record<string, unknown> }) {
  return (
    <View style={{ gap: 6 }}>
      {Object.entries(data).map(([k, v]) => (
        <View key={k} style={{ flexDirection: 'row', gap: 8 }}>
          <Text size={14} color="muted" style={{ minWidth: 110 }}>
            {k}
          </Text>
          <Text size={14} style={{ flex: 1 }} selectable>
            {cellText(v).text}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Pinta el `result` de una acción (consola SQL u otro). */
export function ActionResultView({ result, warnings }: { result: unknown; warnings?: string[] }) {
  const sql = asSqlResult(result);
  if (!sql) {
    return (
      <View style={{ gap: 10 }}>
        {warnings?.length ? <Notice icon="info" tone="info" text={warnings.join(' ')} /> : null}
        {result && typeof result === 'object' && !Array.isArray(result) ? (
          <KeyValues data={result as Record<string, unknown>} />
        ) : (
          <Text size={14} selectable>
            {cellText(result).text}
          </Text>
        )}
      </View>
    );
  }
  if (!sql.ok) {
    return (
      <Notice
        icon={sql.requires_confirmation ? 'warning' : 'error'}
        tone={sql.requires_confirmation ? 'warn' : 'err'}
        text={sql.message || warnings?.join(' ') || 'La sentencia no se ejecutó.'}
      />
    );
  }
  if (sql.type === 'write') {
    return (
      <View style={{ gap: 10 }}>
        <Notice icon="check_circle" tone="ok" text={sql.message || 'Sentencia ejecutada correctamente.'} />
        <KeyValues
          data={{
            'Filas afectadas': typeof sql.affected === 'number' ? sql.affected : '—',
            Respaldo: sql.backup_file || '—',
          }}
        />
      </View>
    );
  }
  const columns = Array.isArray(sql.columns) ? sql.columns.map(String) : [];
  const rows = Array.isArray(sql.rows) ? sql.rows.map((r) => (Array.isArray(r) ? r : [])) : [];
  const count = typeof sql.row_count === 'number' ? sql.row_count : rows.length;
  return (
    <View style={{ gap: 10 }}>
      <Text size={14} color="ink2" accessibilityRole="summary">
        {count === 1 ? '1 fila' : `${count} filas`}
        {columns.length ? ` · ${columns.length} columna${columns.length === 1 ? '' : 's'}` : ''}
      </Text>
      {sql.truncated ? <Notice icon="warning" tone="warn" text="Se muestran solo las primeras 500 filas: el resultado tenía más. Acota la consulta (WHERE / LIMIT)." /> : null}
      {columns.length ? (
        rows.length ? (
          <ResultTable columns={columns} rows={rows} />
        ) : (
          <Text size={14} color="muted">
            La consulta no devolvió filas.
          </Text>
        )
      ) : null}
    </View>
  );
}
