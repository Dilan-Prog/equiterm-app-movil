import React from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import type { ServiceItem } from '../../api/types';
import { customerName, formatTime, parseDate, personName } from '../../lib/format';
import { fontFamily, useTheme } from '../../theme';
import { Button } from '../atoms/Button';
import { Icon } from '../atoms/Icon';
import { StatusChip } from '../atoms/StatusChip';
import { Text } from '../atoms/Text';

export interface ServiceCardProps {
  service: ServiceItem;
  /** Duración ("2 h", "1 h 30 min") bajo la hora. */
  duration?: string;
  /** Línea descriptiva ("Correctivo · Calentador de paso"); default: `service.title` si hay cliente. */
  description?: string;
  onPress?: () => void;
  /** Botón secundario "Cómo llegar" (se oculta si no se pasa). */
  onDirections?: () => void;
  /** Botón tonal "Crear reporte" (se oculta si no se pasa). */
  onCreateReport?: () => void;
  style?: StyleProp<ViewStyle>;
}

/** Hora en dos renglones: «11:00» / «a. m.» (sin cortar números; anotación 6). */
function splitTime(value: unknown): { hm: string; period: string; full: string } {
  const full = formatTime(value);
  const d = full ? parseDate(value) : null;
  if (!d) return { hm: '—', period: '', full: '' };
  const h = d.getHours();
  return { hm: `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`, period: h < 12 ? 'a. m.' : 'p. m.', full };
}

/** Tarjeta de servicio (O·05): hora + duración · datos + chip · 2 botones sm (secundario + tonal). */
export function ServiceCard({ service, duration, description, onPress, onDirections, onCreateReport, style }: ServiceCardProps) {
  const { colors, s } = useTheme();
  const customer = customerName(service.customer);
  const heading = customer || service.title || `Servicio #${service.id}`;
  const desc = description ?? (customer ? service.title : undefined);
  const tech = personName(service.technician);
  const time = splitTime(service.scheduled_at);
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        { backgroundColor: pressed ? colors.soft : colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: s(12), padding: s(16), gap: s(14) },
        style,
      ]}
    >
      <View style={{ flexDirection: 'row', gap: s(14) }}>
        {/* Hora en dos renglones fijos («11:00» / «a. m.»), sin cortar números (anotación 6). */}
        <View style={{ width: s(64) }} accessible accessibilityLabel={time.full || 'Sin hora'}>
          <Text size={19} style={{ fontFamily: fontFamily.bold }} tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {time.hm}
          </Text>
          {time.period ? (
            <Text size={12} weight="semibold" color="muted" numberOfLines={1}>
              {time.period}
            </Text>
          ) : null}
          {duration ? (
            <Text size={12} color="muted" numberOfLines={2}>
              {duration}
            </Text>
          ) : null}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: s(6) }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: s(8), alignItems: 'flex-start' }}>
            <Text size={16} style={{ flexGrow: 1, flexShrink: 1, flexBasis: s(140), fontFamily: fontFamily.semibold }} numberOfLines={3}>
              {heading}
            </Text>
            <StatusChip status={service.status} label={service.status_label} />
          </View>
          {desc ? (
            <Text size={14} color="ink2">
              {desc}
            </Text>
          ) : null}
          {service.address ? (
            <View style={{ flexDirection: 'row', gap: s(5) }}>
              <Icon name="location_on" size={17} color="muted" />
              <Text size={13} color="muted" style={{ flex: 1 }}>
                {service.address}
              </Text>
            </View>
          ) : null}
          {tech ? (
            <View style={{ flexDirection: 'row', gap: s(5) }}>
              <Icon name="engineering" size={17} color="muted" />
              <Text size={13} color="muted" style={{ flex: 1 }}>
                {tech}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      {onDirections || onCreateReport ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: s(8) }}>
          {onDirections ? <Button title="Cómo llegar" icon="directions" variant="secondary" size="sm" onPress={onDirections} style={{ flexGrow: 1, flexBasis: s(140) }} /> : null}
          {onCreateReport ? <Button title="Crear reporte" icon="note_add" variant="tonal" size="sm" onPress={onCreateReport} style={{ flexGrow: 1, flexBasis: s(140) }} /> : null}
        </View>
      ) : null}
    </Pressable>
  );
}
