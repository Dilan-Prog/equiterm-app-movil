import React, { memo } from 'react';
import { Image, Linking, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import type { ModuleChildSection, ModuleField, ModuleRecordSummary } from '../../api/types';
import { formatDate, formatDateTime, formatMoney, formatNumber } from '../../lib/format';
import { focusRing, fontFamily, useTheme } from '../../theme';
import { Icon, Skeleton, StatusChip, Text, type IconName } from '../../ui';
import { moduleStatusTone } from './status';

/** Monto principal del resumen: dinero (default) o cantidad según `amount_type`. */
export function formatSummaryAmount(r: Pick<ModuleRecordSummary, 'amount' | 'amount_type'>): string {
  return r.amount_type === 'number' ? formatNumber(r.amount) : formatMoney(r.amount);
}

/** Chip de estatus de un registro de módulo, con color por palabra clave. */
export function ModuleStatusChip({ status, label, size }: { status?: string | null; label?: string | null; size?: 'sm' | 'md' }) {
  return <StatusChip status={status} label={label} tone={moduleStatusTone(status, label)} size={size} />;
}

/** Monto con su etiqueta arriba (p. ej. «Saldo» / $0.00), alineado a la derecha. */
export function SummaryAmount({ record, size = 15 }: { record: ModuleRecordSummary; size?: number }) {
  const text = formatSummaryAmount(record);
  const label = record.amount_label?.trim();
  return (
    <View
      style={{ marginLeft: 'auto', alignItems: 'flex-end' }}
      accessible
      accessibilityLabel={label ? `${label}: ${text}` : text}
    >
      {label ? (
        <Text variant="legend" weight="regular" color="muted" numberOfLines={1}>
          {label}
        </Text>
      ) : null}
      <Text size={size} weight="bold" tabular>
        {text}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Lista                                                               */
/* ------------------------------------------------------------------ */

export interface ModuleRecordCardProps {
  /** `pending`: tiene cambios en la Bandeja sin enviar. */
  record: ModuleRecordSummary & { pending?: boolean };
  onPress?: (r: ModuleRecordSummary) => void;
  selected?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Tarjeta de registro: título + chip de estatus · subtítulo · monto (MXN) y fecha. */
export const ModuleRecordCard = memo(function ModuleRecordCard({ record, onPress, selected, style }: ModuleRecordCardProps) {
  const { colors, cardShadow } = useTheme();
  const hasAmount = typeof record.amount === 'number' && isFinite(record.amount);
  const date = formatDate(record.date, '');
  return (
    <Pressable
      onPress={onPress ? () => onPress(record) : undefined}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [
        {
          padding: 16,
          gap: 8,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: selected ? colors.brand : colors.line,
          backgroundColor: pressed ? colors.soft : colors.card,
          boxShadow: selected ? focusRing(colors.brandSoft) : cardShadow,
        },
        style,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <Text size={16} style={{ flex: 1, fontFamily: fontFamily.semibold }} numberOfLines={2}>
          {record.title || `Registro #${record.id}`}
        </Text>
        <ModuleStatusChip status={record.status} label={record.status_label} />
      </View>
      {record.subtitle ? (
        <Text size={14} color="muted" numberOfLines={2}>
          {record.subtitle}
        </Text>
      ) : null}
      {record.pending ? (
        <StatusChip tone="warn" icon="schedule_send" label="Pendiente de envío" dot={false} style={{ alignSelf: 'flex-start' }} />
      ) : null}
      {hasAmount || date ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 16, rowGap: 4 }}>
          {date ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Icon name="event" size={17} color="muted" />
              <Text size={13} color="ink2">
                {date}
              </Text>
            </View>
          ) : null}
          {hasAmount ? <SummaryAmount record={record} /> : null}
        </View>
      ) : null}
    </Pressable>
  );
});

export function RecordListSkeleton({ count = 4 }: { count?: number }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 12 }} accessibilityLabel="Cargando registros">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ padding: 16, gap: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
            <Skeleton w="60%" h={16} tone="line" />
            <Skeleton w={72} h={24} r={12} />
          </View>
          <Skeleton w="45%" h={12} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Skeleton w={90} h={12} />
            <Skeleton w={80} h={14} tone="line" />
          </View>
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Detalle                                                             */
/* ------------------------------------------------------------------ */

function isEmptyValue(v: unknown) {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
}

/** Valores que ocupan todo el ancho (no caben en media columna). */
export function isWideField(f: ModuleField) {
  return f.type === 'longtext' || f.type === 'image';
}

function openSafe(url: string) {
  Linking.openURL(url).catch(() => undefined);
}

function LinkValue({ text, url, icon }: { text: string; url: string; icon: IconName }) {
  return (
    <Pressable
      onPress={() => openSafe(url)}
      accessibilityRole="link"
      hitSlop={8}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1, minHeight: 28 })}
    >
      <Icon name={icon} size={18} color="brandInk" />
      <Text size={15} weight="medium" color="brandInk" style={{ flexShrink: 1 }} selectable>
        {text}
      </Text>
    </Pressable>
  );
}

/** Valor formateado según `type` (text, longtext, money, number, date, datetime, bool, status, email, phone, url, image). */
export function FieldValue({ field }: { field: ModuleField }) {
  const { colors } = useTheme();
  const v = field.value;
  if (isEmptyValue(v)) {
    return (
      <Text size={15} color="muted">
        —
      </Text>
    );
  }
  const str = String(v);
  switch (field.type) {
    case 'money':
      return (
        <Text size={15} weight="semibold" tabular selectable>
          {formatMoney(v, str)}
        </Text>
      );
    case 'number':
      return (
        <Text size={15} weight="medium" tabular selectable>
          {formatNumber(v, str)}
        </Text>
      );
    case 'date':
      return (
        <Text size={15} weight="medium" selectable>
          {formatDate(v, str)}
        </Text>
      );
    case 'datetime':
      return (
        <Text size={15} weight="medium" selectable>
          {formatDateTime(v, str)}
        </Text>
      );
    case 'bool': {
      const yes = v === true || v === 1 || str === '1' || str.toLowerCase() === 'true';
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name={yes ? 'check_circle' : 'cancel'} size={18} color={yes ? 'ok' : 'muted'} />
          <Text size={15} weight="medium">
            {yes ? 'Sí' : 'No'}
          </Text>
        </View>
      );
    }
    case 'status':
      return <StatusChip status={str} label={str} tone={moduleStatusTone(str, str)} style={{ marginTop: 2 }} />;
    case 'email':
      return <LinkValue text={str} url={`mailto:${str.trim()}`} icon="mail" />;
    case 'phone':
      return <LinkValue text={str} url={`tel:${str.replace(/[^\d+]/g, '')}`} icon="phone" />;
    case 'url': {
      const url = /^[a-z][a-z\d+.-]*:/i.test(str.trim()) ? str.trim() : `https://${str.trim()}`;
      return <LinkValue text={str} url={url} icon="open_in_new" />;
    }
    case 'image':
      return (
        <Pressable onPress={() => openSafe(str)} accessibilityRole="imagebutton" accessibilityLabel={`${field.label}. Abrir imagen`}>
          <Image
            source={{ uri: str }}
            style={{ width: '100%', height: 200, borderRadius: 8, backgroundColor: colors.soft, marginTop: 4 }}
            resizeMode="contain"
          />
        </Pressable>
      );
    case 'longtext':
      return (
        <Text size={15} style={{ lineHeight: 22 }} selectable>
          {str}
        </Text>
      );
    default:
      return (
        <Text size={15} weight="medium" selectable>
          {str}
        </Text>
      );
  }
}

/** Tarjeta con todos los campos; en tablet los cortos van a 2 columnas. */
export function FieldsCard({ fields, columns = 1 }: { fields: ModuleField[]; columns?: 1 | 2 }) {
  const { colors, cardShadow } = useTheme();
  if (!fields.length) return null;
  return (
    <View
      style={{
        backgroundColor: colors.card,
        borderWidth: 1,
        borderColor: colors.line,
        borderRadius: 12,
        boxShadow: cardShadow,
        paddingHorizontal: 16,
        paddingVertical: 4,
        flexDirection: 'row',
        flexWrap: 'wrap',
      }}
    >
      {fields.map((f, i) => {
        const half = columns === 2 && !isWideField(f);
        return (
          <View
            key={`${f.label}-${i}`}
            style={{
              width: half ? '50%' : '100%',
              paddingRight: half ? 16 : 0,
              paddingVertical: 12,
              borderBottomWidth: 1,
              borderBottomColor: colors.line,
              marginBottom: -1,
              gap: 2,
            }}
          >
            <Text variant="legend" weight="regular" color="muted">
              {f.label}
            </Text>
            <FieldValue field={f} />
          </View>
        );
      })}
    </View>
  );
}

/** Sección de `children` (partidas, pagos…): título + filas título/subtítulo/monto. */
export function ChildSectionCard({ section }: { section: ModuleChildSection }) {
  const { colors } = useTheme();
  const items = Array.isArray(section.items) ? section.items : [];
  const total = items.reduce((acc, it) => (typeof it.amount === 'number' && isFinite(it.amount) ? acc + it.amount : acc), 0);
  const hasAmounts = items.some((it) => typeof it.amount === 'number');
  return (
    <View style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 12, overflow: 'hidden' }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 16,
          paddingVertical: 14,
          borderBottomWidth: items.length ? 1 : 0,
          borderBottomColor: colors.line,
        }}
      >
        <Icon name="list_alt" size={20} color="brandInk" />
        <Text size={15} style={{ flex: 1, fontFamily: fontFamily.semibold }} accessibilityRole="header">
          {section.label}
        </Text>
        <Text size={13} color="muted" tabular>
          {items.length}
        </Text>
      </View>
      {items.length ? (
        items.map((it, i) => (
          <View
            key={i}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingHorizontal: 16,
              paddingVertical: 12,
              minHeight: 56,
              borderBottomWidth: i === items.length - 1 ? 0 : 1,
              borderBottomColor: colors.line,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text size={15} selectable>
                {it.title || '—'}
              </Text>
              {it.subtitle ? (
                <Text variant="caption" color="muted" style={{ marginTop: 2 }} selectable>
                  {it.subtitle}
                </Text>
              ) : null}
            </View>
            {typeof it.amount === 'number' ? (
              <Text size={15} weight="semibold" tabular>
                {formatMoney(it.amount)}
              </Text>
            ) : null}
          </View>
        ))
      ) : (
        <Text size={14} color="muted" style={{ padding: 16 }}>
          Sin elementos.
        </Text>
      )}
      {hasAmounts && items.length > 1 ? (
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderTopWidth: 1,
            borderTopColor: colors.line,
            backgroundColor: colors.soft,
          }}
        >
          <Text size={14} weight="semibold" color="muted">
            Total
          </Text>
          <Text size={15} weight="bold" tabular>
            {formatMoney(total)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export function RecordDetailSkeleton() {
  const { colors } = useTheme();
  const card = { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 12 } as const;
  return (
    <View style={{ gap: 12 }} accessibilityLabel="Cargando registro">
      <View style={[card, { padding: 18, gap: 12 }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <Skeleton w="65%" h={20} tone="line" />
          <Skeleton w={80} h={26} r={13} />
        </View>
        <Skeleton w="40%" h={12} />
      </View>
      <View style={[card, { padding: 16, gap: 18 }]}>
        {[0, 1, 2, 3, 4].map((i) => (
          <View key={i} style={{ gap: 6 }}>
            <Skeleton w={80} h={10} />
            <Skeleton w={i % 2 ? '50%' : '75%'} h={14} tone="line" />
          </View>
        ))}
      </View>
    </View>
  );
}
