import React, { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useOnline } from '../../hooks/useOnline';
import { formatDate } from '../../lib/format';
import { useTheme } from '../../theme';
import { Button, Icon, StatusChip, Text, useToast } from '../../ui';
import { entregaTitle, statusLabel } from './api';
import { statusTone } from './EntregasList';
import { callPhone, openGoogleNavigation, openWaze } from './links';
import { RouteMap } from './RouteMap';
import type { EntregaView } from './useEntregas';
import { useDeviceLocation, useGeocode } from './useLocation';

export interface DestinationPaneProps {
  view: EntregaView;
  /** Botones en columna angosta (teléfono vertical). */
  compact: boolean;
  bottomInset: number;
  startingRoute: boolean;
  onStartRoute: () => void;
  onArrived: () => void;
}

/** Mapa (o dirección en grande) + acciones de la entrega seleccionada. */
export function DestinationPane({ view, compact, bottomInset, startingRoute, onStartRoute, onArrived }: DestinationPaneProps) {
  const { colors, s } = useTheme();
  const toast = useToast();
  const online = useOnline();
  const e = view.entrega;
  const { position, permission } = useDeviceLocation(true);
  const geo = useGeocode(e.address, permission);
  // Falla del mapa por estado de conexión: al recuperar internet se vuelve a intentar
  // (el panel se monta de nuevo por entrega, con key).
  const [failedWhen, setFailedWhen] = useState<string | null>(null);
  const mapFailed = failedWhen === String(online);

  const showMap = online !== false && !mapFailed && geo.status === 'ok' && !!geo.point;
  const canStart = !view.delivered && (view.status === 'programada' || view.status === 'recolectada');
  const when = [e.scheduled_date ? formatDate(e.scheduled_date, '') : null, e.time_window?.trim() || null].filter(Boolean).join(' · ');

  const navigate = async () => {
    const ok = await openGoogleNavigation(e.address, geo.point);
    if (!ok) toast.show({ kind: 'error', title: 'No se pudo abrir Google Maps' });
  };
  const waze = async () => {
    const ok = await openWaze(e.address, geo.point);
    if (!ok) toast.show({ kind: 'error', title: 'No se pudo abrir Waze' });
  };
  const call = async () => {
    if (!e.contact_phone) return;
    const ok = await callPhone(e.contact_phone);
    if (!ok) toast.show({ kind: 'error', title: 'No se pudo llamar', message: e.contact_phone });
  };

  let mapArea: React.ReactNode;
  if (showMap && geo.point) {
    mapArea = <RouteMap dest={geo.point} me={position} destLabel={entregaTitle(e)} onFail={() => setFailedWhen(String(online))} />;
  } else {
    const reason =
      geo.status === 'loading'
        ? 'Buscando la dirección en el mapa…'
        : online === false
          ? 'Sin internet: el mapa no está disponible.'
          : permission === 'denied'
            ? 'Sin permiso de ubicación no se puede ubicar la dirección en el mapa.'
            : mapFailed
              ? 'No se pudo cargar el mapa.'
              : 'No se pudo ubicar la dirección en el mapa.';
    mapArea = (
      <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: s(24), gap: s(14) }}>
        <View style={{ width: s(84), height: s(84), borderRadius: s(42), backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="place" size={48} color="brand" />
        </View>
        <Text size={15} color="muted" align="center">
          Dirección de entrega
        </Text>
        <Text size={compact ? 24 : 30} weight="bold" align="center" selectable style={{ maxWidth: 720 }}>
          {e.address?.trim() || 'Sin dirección registrada'}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: s(6) }}>
          <Icon name={geo.status === 'loading' ? 'travel_explore' : 'info'} size={18} color="muted" />
          <Text size={14} color="muted" align="center">
            {reason}
          </Text>
        </View>
        {permission === 'denied' ? (
          <Button title="Dar permiso de ubicación" icon="settings" variant="secondary" size="md" block={false} onPress={() => void Linking.openSettings()} />
        ) : null}
      </ScrollView>
    );
  }

  const btnStyle = compact ? undefined : { flexGrow: 1, flexBasis: s(170) };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Encabezado de la entrega */}
      <View style={{ paddingHorizontal: s(16), paddingVertical: s(12), gap: s(4), borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.card }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: s(10), flexWrap: 'wrap' }}>
          <Text size={22} weight="bold" style={{ flexShrink: 1 }} numberOfLines={2} accessibilityRole="header">
            {entregaTitle(e)}
          </Text>
          <StatusChip label={statusLabel(e, view.status)} tone={statusTone(view.status)} />
          {view.pendingSend ? <StatusChip label="Pendiente de envío" tone="warn" icon="cloud_upload" /> : null}
        </View>
        <Text size={15} color="ink2" numberOfLines={2}>
          {[e.number, e.type_label, when].filter(Boolean).join(' · ')}
        </Text>
        {e.contact_name || e.contact_phone ? (
          <Text size={15} color="ink2" numberOfLines={1}>
            {[e.contact_name, e.contact_phone].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
        {e.notes?.trim() ? (
          <View style={{ flexDirection: 'row', gap: s(6), alignItems: 'flex-start', marginTop: s(4) }}>
            <Icon name="sticky_note_2" size={18} color="warn" />
            <Text size={14} color="ink2" style={{ flex: 1 }} numberOfLines={3}>
              {e.notes.trim()}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={{ flex: 1 }}>{mapArea}</View>

      {/* Acciones */}
      <View
        style={{
          padding: s(12),
          paddingBottom: s(12) + bottomInset,
          gap: s(10),
          borderTopWidth: 1,
          borderTopColor: colors.line,
          backgroundColor: colors.card,
        }}
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: s(10) }}>
          <Button title="Navegar" icon="navigation" variant="dark" size="lg" onPress={() => void navigate()} style={compact ? { flex: 1 } : btnStyle} block={compact} />
          <Button title="Waze" icon="directions_car" variant="secondary" size="lg" onPress={() => void waze()} style={compact ? { flex: 1 } : btnStyle} block={compact} />
          {e.contact_phone ? (
            <Button
              title="Llamar"
              icon="call"
              variant="secondary"
              size="lg"
              onPress={() => void call()}
              style={compact ? { flex: 1 } : btnStyle}
              block={compact}
              accessibilityLabel={`Llamar a ${e.contact_name || entregaTitle(e)}`}
            />
          ) : null}
        </View>
        <View style={{ flexDirection: compact ? 'column' : 'row', gap: s(10) }}>
          {canStart ? (
            <Button
              title="Iniciar ruta"
              icon="play_arrow"
              variant="tonal"
              size="lg"
              loading={startingRoute}
              onPress={onStartRoute}
              style={compact ? undefined : { flex: 1 }}
            />
          ) : null}
          <Button
            title={view.delivered ? 'Ya entregada' : 'Ya llegué'}
            icon={view.delivered ? 'check_circle' : 'where_to_vote'}
            size="lg"
            disabled={view.delivered}
            onPress={onArrived}
            style={compact ? undefined : { flex: 2 }}
          />
        </View>
      </View>
    </View>
  );
}
