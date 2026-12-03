import React, { useCallback } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../api/client';
import type { ModuleRecordDetail as ModuleRecordDetailData } from '../../api/types';
import { useCachedFetch } from '../../hooks/useCachedFetch';
import { useOnline } from '../../hooks/useOnline';
import { useResponsive } from '../../hooks/useResponsive';
import { cacheKeys } from '../../lib/cache';
import { formatDateTime, formatMoney } from '../../lib/format';
import { useTheme } from '../../theme';
import { EmptyState, Header, Icon, StatusChip, Text } from '../../ui';
import { CachedNotice } from '../reportes/components/States';
import { ChildSectionCard, FieldsCard, RecordDetailSkeleton } from './components';

export interface ModuleRecordDetailProps {
  moduleKey: string;
  id: number | string;
  /** Título conocido (de la lista) mientras carga. */
  initialTitle?: string;
  /** Nombre del módulo conocido (de la lista) mientras carga. */
  moduleLabel?: string;
  /** `screen` (teléfono, ruta propia) o `pane` (tablet, panel derecho de la lista). */
  variant?: 'screen' | 'pane';
  onBack?: () => void;
}

/** Detalle de solo lectura de un registro de «Más módulos». */
export function ModuleRecordDetail({ moduleKey, id, initialTitle, moduleLabel, variant = 'screen', onBack }: ModuleRecordDetailProps) {
  const { colors, cardShadow } = useTheme();
  const { isTablet } = useResponsive();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const pane = variant === 'pane';
  const fetcher = useCallback(() => api.moduleRecord(moduleKey, id), [moduleKey, id]);
  const { data, loading, refreshing, error, fromCache, savedAt, refresh, reload } = useCachedFetch<ModuleRecordDetailData>(
    cacheKeys.moduleRecord(moduleKey, id),
    fetcher,
  );

  const title = data?.title || initialTitle || 'Registro';
  const modLabel = data?.module_label || moduleLabel || '';
  const fields = Array.isArray(data?.fields) ? data!.fields! : [];
  const children = Array.isArray(data?.children) ? data!.children!.filter((c) => c && c.label) : [];

  const header = pane ? (
    <View
      style={{
        paddingTop: 18 + insets.top,
        paddingBottom: 18,
        paddingHorizontal: 24,
        backgroundColor: colors.card,
        borderBottomWidth: 1,
        borderBottomColor: colors.line,
      }}
    >
      {modLabel ? (
        <Text size={13} weight="semibold" color="muted" numberOfLines={1}>
          {modLabel}
        </Text>
      ) : null}
      <Text size={20} weight="bold" numberOfLines={2} accessibilityRole="header">
        {title}
      </Text>
    </View>
  ) : (
    <Header variant="compact" title={title} subtitle={modLabel || undefined} onBack={onBack} />
  );

  let body: React.ReactNode;
  if (!data && loading) {
    body = (
      <View style={{ padding: pane ? 24 : 16, paddingTop: 16 }}>
        <RecordDetailSkeleton />
      </View>
    );
  } else if (!data) {
    const forbidden = error?.status === 403;
    const notFound = error?.status === 404;
    body = (
      <EmptyState
        icon={forbidden ? 'lock' : notFound ? 'search_off' : 'cloud_off'}
        title={forbidden ? 'Sin permiso' : notFound ? 'Registro no encontrado' : 'No se pudo cargar el registro'}
        text={
          forbidden
            ? 'No tienes permiso para ver este registro.'
            : notFound
              ? 'Es posible que se haya eliminado o que el módulo ya no esté disponible.'
              : error?.message ?? 'Revisa tu conexión e inténtalo de nuevo.'
        }
        action={forbidden || notFound ? undefined : { label: 'Reintentar', icon: 'refresh', onPress: reload }}
      />
    );
  } else {
    const hasAmount = typeof data.amount === 'number' && isFinite(data.amount);
    const dateText = data.date ? formatDateTime(data.date, '') : '';
    body = (
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: pane ? 24 : 16,
          paddingTop: 16,
          paddingBottom: (pane ? 32 : 24) + (pane ? 0 : insets.bottom),
          gap: 12,
          width: '100%',
          maxWidth: pane ? undefined : 760,
          alignSelf: 'center',
        }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} colors={[colors.brand]} />}
      >
        {fromCache && online !== false ? <CachedNotice savedAt={savedAt} message={error?.message} /> : null}

        {/* Encabezado: título, estatus, monto y fecha */}
        <View
          style={{
            backgroundColor: colors.card,
            borderWidth: 1,
            borderColor: colors.line,
            borderRadius: 12,
            boxShadow: cardShadow,
            padding: 18,
            gap: 12,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              {modLabel ? (
                <Text size={13} weight="semibold" color="muted" numberOfLines={1}>
                  {modLabel}
                </Text>
              ) : null}
              <Text size={20} weight="bold" style={{ lineHeight: 25, marginTop: modLabel ? 4 : 0 }} selectable>
                {data.title || `Registro #${data.id}`}
              </Text>
              {data.subtitle ? (
                <Text size={14} color="ink2" style={{ marginTop: 4 }} selectable>
                  {data.subtitle}
                </Text>
              ) : null}
            </View>
            <StatusChip status={data.status} label={data.status_label} size="md" />
          </View>
          {hasAmount || dateText ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 20, rowGap: 6 }}>
              {dateText ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="event" size={18} color="muted" />
                  <Text size={14} color="ink2">
                    {dateText}
                  </Text>
                </View>
              ) : null}
              {hasAmount ? (
                <Text size={20} weight="bold" tabular style={{ marginLeft: 'auto' }}>
                  {formatMoney(data.amount)}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>

        <FieldsCard fields={fields} columns={isTablet ? 2 : 1} />

        {children.map((c, i) => (
          <ChildSectionCard key={`${c.label}-${i}`} section={c} />
        ))}

        {!fields.length && !children.length ? (
          <Text size={14} color="muted" align="center" style={{ paddingVertical: 12 }}>
            Este registro no tiene más información.
          </Text>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {header}
      {body}
    </View>
  );
}
