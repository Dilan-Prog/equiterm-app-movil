import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { schemaActions, type FormField, type FormSchema } from '../../api/forms';
import { useResponsive } from '../../hooks/useResponsive';
import { getSchema } from '../../lib/db';
import type { OutboxEntry } from '../../lib/outbox';
import { fontFamily, useTheme } from '../../theme';
import { Button, Icon, Sheet, Text } from '../../ui';
import { isLocalFile, remoteUrl } from '../formularios/schema';

function show(v: unknown, f?: FormField): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (f?.options && (typeof v === 'string' || typeof v === 'number')) {
    const o = f.options.find((x) => String(x.value) === String(v));
    if (o) return o.label;
  }
  if (f?.type === 'secret') return '••••••';
  if (isLocalFile(v)) return v.name;
  if (Array.isArray(v)) {
    if (f?.type === 'lines') return `${v.length} renglón(es)`;
    if (v.every((x) => typeof x !== 'object' || x === null)) return v.map((x) => show(x, f)).join(', ') || '—';
    return `${v.length} elemento(s)`;
  }
  if (typeof v === 'object') return remoteUrl(v) ?? JSON.stringify(v);
  if (typeof v === 'string' && v.startsWith('data:image')) return 'Firma';
  return String(v);
}

function same(a: unknown, b: unknown): boolean {
  const norm = (x: unknown) => (x === null || x === undefined || x === '' ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x));
  return norm(a) === norm(b);
}

/**
 * Conflicto 409: «tu versión» contra «la del servidor», campo por campo.
 * «Usar la del servidor» descarta el envío; «Mantener la mía» lo reintenta con
 * el `base_version` nuevo y una llave nueva.
 */
export function ConflictDialog({
  entry,
  onClose,
  onUseServer,
  onKeepMine,
}: {
  entry: OutboxEntry | null;
  onClose: () => void;
  onUseServer: (e: OutboxEntry) => void;
  onKeepMine: (e: OutboxEntry) => void;
}) {
  const { colors } = useTheme();
  const { isTablet } = useResponsive();
  const [schema, setSchema] = useState<FormSchema | null>(null);
  const meta = entry?.module;

  useEffect(() => {
    if (!meta) return;
    let alive = true;
    void getSchema(meta.module).then((s) => alive && setSchema(s ?? null));
    return () => {
      alive = false;
    };
  }, [meta?.module]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    if (!meta?.conflict) return [];
    const fields: FormField[] =
      meta.op === 'action' ? (schemaActions(schema).find((a) => a.key === meta.action)?.fields ?? []) : (schema?.fields ?? []);
    const mine = meta.data ?? {};
    const server = meta.conflict.server_values ?? {};
    const keys = Object.keys(mine).length ? Object.keys(mine) : Object.keys(server);
    return keys
      .filter((k) => !fields.find((f) => f.key === k)?.hidden)
      .map((k) => {
        const f = fields.find((x) => x.key === k);
        return { key: k, label: f?.label ?? k, mine: show(mine[k], f), server: show(server[k], f), differs: !same(mine[k], server[k]) && k in server };
      })
      .sort((a, b) => Number(b.differs) - Number(a.differs));
  }, [meta, schema]);

  if (!entry || !meta?.conflict) return null;
  const diffCount = rows.filter((r) => r.differs).length;

  return (
    <Sheet
      visible
      title="Conflicto con el servidor"
      subtitle={entry.label}
      onClose={onClose}
      maxHeight={0.92}
      tabletMaxWidth={680}
      footer={
        <>
          <Button title="Usar la del servidor" variant="secondary" icon="cloud_download" onPress={() => onUseServer(entry)} style={{ flex: 1 }} />
          <Button title="Mantener la mía" icon="upload" onPress={() => onKeepMine(entry)} style={{ flex: 1 }} />
        </>
      }
    >
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 8, padding: 12, borderRadius: 10, backgroundColor: colors.warnBg }}>
          <Icon name="sync_problem" size={20} color="warn" />
          <Text size={14} color="warn" style={{ flex: 1 }}>
            {meta.conflict.message} Alguien cambió este registro después de que lo editaste.
            {diffCount ? ` ${diffCount === 1 ? '1 campo es distinto' : `${diffCount} campos son distintos`}.` : ''}
          </Text>
        </View>
        {meta.op === 'delete' ? (
          <Text size={14} color="muted">
            Querías eliminar el registro. «Mantener la mía» lo elimina de todos modos con la versión actual.
          </Text>
        ) : null}
        {rows.length ? (
          <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 12, overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row', backgroundColor: colors.soft, paddingHorizontal: 12, paddingVertical: 8, gap: 8 }}>
              {isTablet ? (
                <Text variant="legend" color="muted" style={{ flex: 1.2 }}>
                  Campo
                </Text>
              ) : null}
              <Text variant="legend" color="muted" style={{ flex: 1 }}>
                Tu versión
              </Text>
              <Text variant="legend" color="muted" style={{ flex: 1 }}>
                La del servidor
              </Text>
            </View>
            {rows.map((r, i) => (
              <View
                key={r.key}
                accessible
                accessibilityLabel={`${r.label}. Tu versión: ${r.mine}. Servidor: ${r.server}.${r.differs ? ' Distinto.' : ''}`}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  gap: 4,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: colors.line,
                  backgroundColor: r.differs ? colors.brandSoft : colors.card,
                }}
              >
                {!isTablet ? (
                  <Text size={13} style={{ fontFamily: fontFamily.semibold }} color={r.differs ? 'brandInk' : 'muted'}>
                    {r.label}
                    {r.differs ? ' · distinto' : ''}
                  </Text>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {isTablet ? (
                    <Text size={14} style={{ flex: 1.2, fontFamily: fontFamily.semibold }} color={r.differs ? 'brandInk' : 'ink2'}>
                      {r.label}
                    </Text>
                  ) : null}
                  <Text size={14} style={{ flex: 1 }} weight={r.differs ? 'semibold' : 'regular'}>
                    {r.mine}
                  </Text>
                  <Text size={14} style={{ flex: 1 }} color={r.differs ? 'ink' : 'muted'}>
                    {r.server}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <Text size={14} color="muted">
            El servidor no envió los valores actuales.
          </Text>
        )}
      </ScrollView>
    </Sheet>
  );
}
