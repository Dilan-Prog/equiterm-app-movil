import React from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { formatDate } from '../../lib/format';
import { useTheme, type ColorToken } from '../../theme';
import { EmptyState, Icon, StatusChip, Text, type ChipTone } from '../../ui';
import { entregaTitle, statusLabel } from './api';
import type { EntregaView } from './useEntregas';

const TONE: Record<string, ChipTone> = { programada: 'neutral', en_ruta: 'info', recolectada: 'warn', entregada: 'ok' };

export function statusTone(status: string): ChipTone {
  return TONE[status] ?? 'neutral';
}

export function EntregaCard({ view, selected, onPress }: { view: EntregaView; selected: boolean; onPress: () => void }) {
  const { colors, cardShadow, s } = useTheme();
  const e = view.entrega;
  const when = [e.scheduled_date ? formatDate(e.scheduled_date, '') : null, e.time_window?.trim() || null].filter(Boolean).join(' · ');
  const border: ColorToken = selected ? 'brand' : 'line';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={[entregaTitle(e), e.address, when, e.number, statusLabel(e, view.status), view.pendingSend ? 'pendiente de envío' : null]
        .filter(Boolean)
        .join(', ')}
      style={({ pressed }) => ({
        borderRadius: s(16),
        borderWidth: selected ? 3 : 1,
        borderColor: colors[border],
        backgroundColor: selected ? colors.brandSoft : pressed ? colors.soft : colors.card,
        padding: s(selected ? 14 : 16),
        gap: s(8),
        opacity: view.delivered ? 0.65 : 1,
        boxShadow: selected ? undefined : cardShadow,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: s(8) }}>
        <Text size={19} weight="bold" style={{ flex: 1 }} numberOfLines={2}>
          {entregaTitle(e)}
        </Text>
        {view.delivered ? <Icon name="check_circle" size={26} color="ok" /> : null}
      </View>
      {e.address ? (
        <View style={{ flexDirection: 'row', gap: s(6), alignItems: 'flex-start' }}>
          <Icon name="place" size={20} color="muted" />
          <Text size={15} color="ink2" style={{ flex: 1 }} numberOfLines={3}>
            {e.address}
          </Text>
        </View>
      ) : null}
      {when ? (
        <View style={{ flexDirection: 'row', gap: s(6), alignItems: 'center' }}>
          <Icon name="schedule" size={20} color="muted" />
          <Text size={15} color="ink2" style={{ flex: 1 }} numberOfLines={1}>
            {when}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: s(8) }}>
        {e.number ? (
          <Text size={14} weight="semibold" color="muted" tabular>
            {e.number}
          </Text>
        ) : null}
        <View style={{ flex: 1 }} />
        {view.pendingSend ? <StatusChip label="Por enviar" tone="warn" icon="cloud_upload" /> : null}
        <StatusChip label={statusLabel(e, view.status)} tone={statusTone(view.status)} />
      </View>
    </Pressable>
  );
}

export interface EntregasListProps {
  list: EntregaView[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  refreshing: boolean;
  onRefresh: () => void;
  loading: boolean;
  errorMessage?: string | null;
  bottomInset: number;
}

export function EntregasList({ list, selectedId, onSelect, refreshing, onRefresh, loading, errorMessage, bottomInset }: EntregasListProps) {
  const { colors, s } = useTheme();
  return (
    <FlatList
      data={list}
      keyExtractor={(v) => String(v.entrega.id)}
      renderItem={({ item }) => (
        <EntregaCard view={item} selected={String(item.entrega.id) === selectedId} onPress={() => onSelect(String(item.entrega.id))} />
      )}
      ItemSeparatorComponent={() => <View style={{ height: s(12) }} />}
      ListEmptyComponent={
        loading ? (
          <EmptyState icon="local_shipping" title="Cargando entregas…" />
        ) : errorMessage ? (
          <EmptyState icon="cloud_off" title="No se pudieron cargar" text={errorMessage} action={{ label: 'Reintentar', icon: 'refresh', onPress: onRefresh }} />
        ) : (
          <EmptyState icon="celebration" title="Sin entregas pendientes" text="Cuando te asignen una entrega aparecerá aquí. Jala hacia abajo para actualizar." />
        )
      }
      contentContainerStyle={{ padding: s(12), paddingBottom: s(24) + bottomInset, flexGrow: 1 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.brand}
          colors={[colors.brand]}
          progressBackgroundColor={colors.card}
          title="Actualizando…"
          titleColor={colors.muted}
        />
      }
    />
  );
}
