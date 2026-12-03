import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { customerName, parseDate, personName } from '../../lib/format';
import { fontFamily, useTheme } from '../../theme';
import { Button, Icon, StatusChip, Text } from '../../ui';
import type { AgendaService } from './types';
import { createReportFor, durationMinutes, formatDuration, openDirections, pad2, serviceDescription, technicianNames } from './utils';

/** Hora en dos renglones fijos: { main: "11:00", period: "a. m." } (sin cortar números). */
export function splitTime(value: unknown): { main: string; period: string } | null {
  if (typeof value !== 'string' || !/\d{2}:\d{2}/.test(value)) return null;
  const d = parseDate(value);
  if (!d) return null;
  const h = d.getHours();
  return { main: `${h % 12 || 12}:${pad2(d.getMinutes())}`, period: h < 12 ? 'a. m.' : 'p. m.' };
}

/**
 * Tarjeta de servicio de la Agenda (O·05) con «Cómo llegar» y «Crear reporte».
 * Misma composición que `ServiceCard` de `src/ui`, pero la hora va en dos
 * renglones fijos («11:00» / «a. m.») para que no se parta en la vista Semana
 * (anotación 6).
 */
export function AgendaServiceCard({
  service,
  canCreateReport = true,
  style,
}: {
  service: AgendaService;
  canCreateReport?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const address = service.address?.trim();
  const customer = customerName(service.customer);
  const heading = customer || service.title || `Servicio #${service.id}`;
  const desc = serviceDescription(service) ?? (customer ? service.title ?? undefined : undefined);
  const techs = technicianNames(service);
  const tech = techs.length ? techs.join(', ') : personName(service.technician);
  const time = splitTime(service.scheduled_at);
  const duration = formatDuration(durationMinutes(service.estimated_duration));
  const a11yTime = time ? `${time.main} ${time.period}` : 'Sin hora';

  return (
    <View style={[{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 16, gap: 14 }, style]}>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <View style={{ width: 64 }} accessible accessibilityLabel={duration ? `${a11yTime}, duración ${duration}` : a11yTime}>
          <Text size={19} style={{ fontFamily: fontFamily.bold }} tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {time ? time.main : '—'}
          </Text>
          {time ? (
            <Text size={13} color="ink2" numberOfLines={1} style={{ fontFamily: fontFamily.semibold }}>
              {time.period}
            </Text>
          ) : null}
          {duration ? (
            <Text size={12} color="muted" numberOfLines={2} style={{ marginTop: 2 }}>
              {duration}
            </Text>
          ) : null}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
            <Text size={16} style={{ flex: 1, fontFamily: fontFamily.semibold }} numberOfLines={2}>
              {heading}
            </Text>
            <StatusChip status={service.status} label={service.status_label} />
          </View>
          {desc ? (
            <Text size={14} color="ink2">
              {desc}
            </Text>
          ) : null}
          {address ? (
            <View style={{ flexDirection: 'row', gap: 5 }} accessible accessibilityLabel={`Dirección: ${address}`}>
              <Icon name="location_on" size={17} color="muted" />
              <Text size={13} color="muted" style={{ flex: 1 }}>
                {address}
              </Text>
            </View>
          ) : null}
          {tech ? (
            <View style={{ flexDirection: 'row', gap: 5 }} accessible accessibilityLabel={`Técnico: ${tech}`}>
              <Icon name="engineering" size={17} color="muted" />
              <Text size={13} color="muted" style={{ flex: 1 }}>
                {tech}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      {address || canCreateReport ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {address ? <Button title="Cómo llegar" icon="directions" variant="secondary" size="sm" onPress={() => openDirections(address)} style={{ flex: 1 }} /> : null}
          {canCreateReport ? <Button title="Crear reporte" icon="note_add" variant="tonal" size="sm" onPress={() => createReportFor(service)} style={{ flex: 1 }} /> : null}
        </View>
      ) : null}
    </View>
  );
}
