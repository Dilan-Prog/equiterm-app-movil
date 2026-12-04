import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFormSchema } from '../formularios/hooks';
import { responseWarnings } from '../formularios/submit';
import { useAuth } from '../../context/AuthContext';
import { useOnline } from '../../hooks/useOnline';
import { useResponsive } from '../../hooks/useResponsive';
import { formatSavedAt } from '../../lib/cache';
import { useTheme } from '../../theme';
import { Badge, EmptyState, Icon, SegmentedControl, Text, useToast } from '../../ui';
import { generatedReports, isAlreadyDelivered, outcomeMessage, submitDeliver, submitStartRoute, type DeliverInput } from './actions';
import { PICKUPS_MODULE, type Entrega } from './api';
import { ArrivedSheet } from './ArrivedSheet';
import { DeliveryReport } from './DeliveryReport';
import { DestinationPane } from './DestinationPane';
import { EntregasList } from './EntregasList';
import { useEntregas } from './useEntregas';

type PhoneTab = 'lista' | 'destino';

/**
 * Modo gallo: pantalla del repartidor. Tablet en horizontal: «Mis entregas»
 * (~25 %) a la izquierda y mapa + acciones a la derecha. Vertical/teléfono:
 * pestañas «Mis entregas» / «Destino».
 */
export function ModoGalloScreen() {
  const { colors, s } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, isLandscape, isTablet } = useResponsive();
  const toast = useToast();
  const online = useOnline();
  const { can } = useAuth();
  const allowed = can(PICKUPS_MODULE, 'view');
  const data = useEntregas();
  const { schema } = useFormSchema(PICKUPS_MODULE);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<PhoneTab>('lista');
  const [arrived, setArrived] = useState<Entrega | null>(null);
  const [reporting, setReporting] = useState<Entrega | null>(null);
  const [starting, setStarting] = useState(false);

  // En horizontal a partir de 700 dp (la tablet de pruebas mide ~864 dp): lista al 25 % y mapa al lado.
  const split = isLandscape && width >= 700;
  const leftWidth = Math.max(s(220), Math.round(width * 0.25));

  const { list, pendingCount } = data;
  // Seleccionada; si no hay (o ya no existe), la primera pendiente.
  const selected = useMemo(
    () => list.find((v) => String(v.entrega.id) === selectedId) ?? list.find((v) => !v.delivered) ?? list[0] ?? null,
    [list, selectedId],
  );
  const currentId = selected ? String(selected.entrega.id) : null;

  const exit = () => router.replace('/');

  // «Atrás» de Android en la pantalla principal: en teléfono regresa a la lista; si no, sale a Inicio.
  useEffect(() => {
    if (reporting || arrived) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!split && tab === 'destino') setTab('lista');
      else exit();
      return true;
    });
    return () => sub.remove();
  }, [reporting, arrived, split, tab]);

  const select = (id: string) => {
    setSelectedId(id);
    if (!split) setTab('destino');
  };

  const startRoute = async () => {
    if (!selected || starting) return;
    setStarting(true);
    try {
      const out = await submitStartRoute(selected.entrega, schema);
      if (out.kind === 'sent') {
        toast.show({ kind: 'success', title: 'Ruta iniciada', message: responseWarnings(out.response).join(' ') || undefined });
        void data.refresh();
      } else if (out.kind === 'queued') {
        toast.show({ kind: 'info', title: 'Ruta iniciada', message: 'Se enviará al recuperar internet.' });
      } else if (out.conflict) {
        toast.show({ kind: 'warning', title: 'La entrega cambió en el servidor', message: 'Resuélvelo en la Bandeja de salida.' });
      } else {
        toast.show({ kind: 'error', title: 'No se pudo iniciar la ruta', message: outcomeMessage(out) });
      }
    } finally {
      setStarting(false);
    }
  };

  const deliver = async (input: DeliverInput): Promise<string | null> => {
    const e = reporting;
    if (!e) return null;
    const out = await submitDeliver(e, schema, input);
    const already = isAlreadyDelivered(out);
    if (out.kind === 'error' && !out.conflict && !already) return outcomeMessage(out);
    const id = String(e.id);
    data.markDelivered(id);
    if (already) {
      toast.show({ kind: 'info', title: 'Esta entrega ya estaba registrada' });
      void data.refresh();
    } else if (out.kind === 'sent') {
      // Avisos del servidor (p. ej. existencia insuficiente) y entregas de material generadas.
      const warns = responseWarnings(out.response);
      const reports = generatedReports(out.response);
      const message = [reports.length ? `Se generó la entrega de material ${reports.join(', ')}.` : null, ...warns].filter(Boolean).join(' ');
      toast.show({ kind: warns.length ? 'warning' : 'success', title: 'Entrega registrada', message: message || undefined, duration: message ? 6000 : undefined });
      void data.refresh();
    } else if (out.kind === 'queued') {
      toast.show({ kind: 'info', title: 'Entrega registrada', message: 'Se enviará al recuperar internet.' });
    } else {
      toast.show({ kind: 'warning', title: 'La entrega cambió en el servidor', message: 'Quedó en la Bandeja de salida para resolverlo.' });
    }
    // Siguiente pendiente (después de la actual en la lista; si no, la primera).
    const idx = list.findIndex((v) => String(v.entrega.id) === id);
    const after = list.slice(idx + 1).find((v) => !v.delivered && String(v.entrega.id) !== id);
    const next = after ?? list.find((v) => !v.delivered && String(v.entrega.id) !== id);
    setSelectedId(next ? String(next.entrega.id) : id);
    setReporting(null);
    if (!split) setTab(next ? 'destino' : 'lista');
    return null;
  };

  if (reporting) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <DeliveryReport entrega={reporting} onSubmit={deliver} onDiscard={() => setReporting(null)} />
      </View>
    );
  }

  const errorMessage = data.error && !data.list.length ? data.error.message : null;
  const notice =
    data.fromCache && data.savedAt
      ? `Sin conexión · lista guardada ${formatSavedAt(data.savedAt)}`
      : online === false
        ? 'Sin conexión: lo que hagas se enviará después'
        : null;

  const titleBar = (
    <View style={{ paddingTop: insets.top + s(8), paddingHorizontal: s(12), paddingBottom: s(8), gap: s(8), backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: s(10) }}>
        <ExitButton onPress={exit} />
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: s(8) }}>
          <Icon name="local_shipping" size={26} color="brand" />
          <Text size={20} weight="extrabold" numberOfLines={1} accessibilityRole="header">
            Modo gallo
          </Text>
        </View>
      </View>
      {notice ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: s(6) }}>
          <Icon name="cloud_off" size={16} color="warn" />
          <Text size={13} color="warn" style={{ flex: 1 }} numberOfLines={2}>
            {notice}
          </Text>
        </View>
      ) : null}
    </View>
  );

  const listHeader = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: s(10), paddingHorizontal: s(16), paddingTop: s(14), paddingBottom: s(2) }}>
      <Text size={20} weight="bold" style={{ flex: 1 }} accessibilityRole="header">
        Mis entregas
      </Text>
      <View accessible accessibilityLabel={`${pendingCount} pendientes`} style={{ flexDirection: 'row', alignItems: 'center', gap: s(6) }}>
        <Badge count={pendingCount} size="lg" />
        <Text size={14} color="muted">
          {pendingCount === 1 ? 'pendiente' : 'pendientes'}
        </Text>
      </View>
    </View>
  );

  const listView = (
    <EntregasList
      list={list}
      selectedId={currentId}
      onSelect={select}
      refreshing={data.refreshing}
      onRefresh={() => void data.refresh()}
      loading={data.loading && !list.length}
      errorMessage={errorMessage}
      bottomInset={insets.bottom}
    />
  );

  const destination = selected ? (
    <DestinationPane
      key={String(selected.entrega.id)}
      view={selected}
      compact={!split && !isTablet}
      bottomInset={insets.bottom}
      startingRoute={starting}
      onStartRoute={() => void startRoute()}
      onArrived={() => setArrived(selected.entrega)}
    />
  ) : (
    <View style={{ flex: 1, justifyContent: 'center' }}>
      <EmptyState
        icon="local_shipping"
        title={data.loading ? 'Cargando entregas…' : 'Sin entrega seleccionada'}
        text={data.loading ? undefined : 'Elige una entrega de «Mis entregas».'}
      />
    </View>
  );

  const sheets = (
    <ArrivedSheet
      entrega={arrived}
      onClose={() => setArrived(null)}
      onReport={() => {
        const e = arrived;
        setArrived(null);
        setReporting(e);
      }}
    />
  );

  if (!allowed) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {titleBar}
        <EmptyState fill icon="lock" title="Sin permiso" text="Necesitas permiso para ver Recolecciones para usar el Modo gallo." action={{ label: 'Salir', icon: 'logout', onPress: exit }} />
      </View>
    );
  }

  if (split) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
        <View style={{ width: leftWidth, borderRightWidth: 1, borderRightColor: colors.line, backgroundColor: colors.bg }}>
          {titleBar}
          {listHeader}
          {listView}
        </View>
        <View style={{ flex: 1, paddingTop: insets.top }}>{destination}</View>
        {sheets}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {titleBar}
      <View style={{ paddingHorizontal: s(12), paddingTop: s(10), paddingBottom: s(4), backgroundColor: colors.bg }}>
        <SegmentedControl<PhoneTab>
          options={[
            { value: 'lista', label: `Mis entregas (${pendingCount})`, icon: 'list' },
            { value: 'destino', label: 'Destino', icon: 'map' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      {tab === 'lista' ? (
        <>
          {listHeader}
          {listView}
        </>
      ) : (
        destination
      )}
      {sheets}
    </View>
  );
}

/** «Salir» claro y grande (≥ 56 dp) arriba a la izquierda. */
function ExitButton({ onPress }: { onPress: () => void }) {
  const { colors, s, touch } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Salir del Modo gallo"
      accessibilityHint="Regresa a Inicio"
      style={({ pressed }) => ({
        minHeight: Math.max(56, touch(56)),
        paddingHorizontal: s(16),
        borderRadius: s(12),
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: pressed ? colors.soft : colors.card,
        flexDirection: 'row',
        alignItems: 'center',
        gap: s(8),
      })}
    >
      <Icon name="arrow_back" size={24} />
      <Text size={17} weight="semibold">
        Salir
      </Text>
    </Pressable>
  );
}
