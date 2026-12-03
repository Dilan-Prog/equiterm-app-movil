import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ModuleRecordSummary } from '../../../../src/api/types';
import { ModuleRecordCard, RecordListSkeleton } from '../../../../src/features/modulos/components';
import { ModuleRecordDetail } from '../../../../src/features/modulos/ModuleRecordDetail';
import { useModuleRecords } from '../../../../src/features/modulos/useModuleRecords';
import { CachedNotice } from '../../../../src/features/reportes/components/States';
import { useOnline } from '../../../../src/hooks/useOnline';
import { useResponsive } from '../../../../src/hooks/useResponsive';
import { useTheme } from '../../../../src/theme';
import { EmptyState, Header, IconButton, SearchBar, Spinner, Text } from '../../../../src/ui';

type Selected = { id: string; title?: string };

/**
 * Registros de un módulo (solo lectura). Teléfono: lista → /modulos/[key]/[id].
 * Tablet (≥ 768): lista 40 % a la izquierda y detalle a la derecha.
 */
export default function ModuloRegistrosScreen() {
  const params = useLocalSearchParams<{ key: string; label?: string }>();
  const moduleKey = String(params.key ?? '');
  const { isTablet } = useResponsive();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const list = useModuleRecords(moduleKey);
  const [selected, setSelected] = useState<Selected | null>(null);
  const label = list.label || (params.label ? String(params.label) : '') || 'Módulo';

  const back = () => (router.canGoBack() ? router.back() : router.navigate('/modulos'));

  // Tablet: seleccionar el primero para que el panel derecho no quede vacío.
  useEffect(() => {
    if (isTablet && !selected && list.items.length) setSelected({ id: String(list.items[0].id), title: list.items[0].title });
  }, [isTablet, selected, list.items]);

  const onPressRecord = useCallback(
    (rec: ModuleRecordSummary) => {
      if (isTablet) setSelected({ id: String(rec.id), title: rec.title });
      else
        router.push({
          pathname: '/modulos/[key]/[id]',
          params: { key: moduleKey, id: String(rec.id), title: rec.title ?? '', label },
        });
    },
    [isTablet, moduleKey, label],
  );

  /* Estados vacíos --------------------------------------------------- */
  let empty: React.ReactElement;
  if (list.loading) {
    empty = <RecordListSkeleton />;
  } else if (list.error && !list.fromCache && !list.items.length) {
    const forbidden = list.error.status === 403;
    const notFound = list.error.status === 404;
    empty = (
      <EmptyState
        icon={forbidden ? 'lock' : notFound ? 'search_off' : 'cloud_off'}
        title={forbidden ? 'Sin permiso' : notFound ? 'Módulo no disponible' : 'No se pudieron cargar los registros'}
        text={
          forbidden
            ? 'No tienes permiso para consultar este módulo.'
            : notFound
              ? 'Este módulo no está disponible para consulta en la app.'
              : list.error.message || 'Revisa tu conexión e inténtalo de nuevo.'
        }
        action={forbidden || notFound ? undefined : { label: 'Reintentar', icon: 'refresh', onPress: list.reload }}
      />
    );
  } else if (!list.items.length && !list.search) {
    empty = <EmptyState icon="inbox" title="Sin registros" text={`Todavía no hay registros en ${label}.`} />;
  } else {
    empty = (
      <EmptyState
        icon="search_off"
        title="Sin resultados"
        text="No encontramos registros con esa búsqueda."
        action={{ label: 'Limpiar búsqueda', icon: 'filter_alt_off', onPress: () => list.setQuery('') }}
      />
    );
  }

  const search = (
    <View style={{ paddingTop: 12, paddingHorizontal: 16, paddingBottom: 8 }}>
      <SearchBar
        value={list.query}
        onChangeText={list.setQuery}
        placeholder={`Buscar en ${label}`}
        loading={list.query.trim() !== list.search || (list.loading && !!list.search)}
        onSubmitEditing={list.submitSearch}
        returnKeyType="search"
      />
      {list.total !== null && !list.loading ? (
        <Text size={13} color="muted" style={{ marginTop: 8, paddingHorizontal: 4 }}>
          {list.total === 1 ? '1 registro' : `${list.total.toLocaleString('es-MX')} registros`}
        </Text>
      ) : null}
    </View>
  );

  const listView = (
    <FlatList
      data={list.items}
      keyExtractor={(it) => String(it.id)}
      renderItem={({ item }) => (
        <ModuleRecordCard record={item} onPress={onPressRecord} selected={isTablet && String(item.id) === selected?.id} />
      )}
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={
        list.fromCache && online !== false ? (
          <CachedNotice savedAt={list.savedAt} message={list.error?.message} style={{ marginBottom: 12 }} />
        ) : undefined
      }
      ListEmptyComponent={empty}
      ListFooterComponent={
        list.loadingMore ? (
          <View style={{ paddingVertical: 16, alignItems: 'center' }}>
            <Spinner size="sm" />
          </View>
        ) : undefined
      }
      contentContainerStyle={{ paddingTop: 4, paddingHorizontal: 16, paddingBottom: 24 + (isTablet ? 0 : insets.bottom), flexGrow: 1 }}
      onEndReached={list.hasMore ? list.loadMore : undefined}
      onEndReachedThreshold={0.4}
      refreshControl={
        <RefreshControl
          refreshing={list.refreshing}
          onRefresh={list.refresh}
          tintColor={colors.brand}
          colors={[colors.brand]}
          progressBackgroundColor={colors.card}
          title="Actualizando…"
          titleColor={colors.muted}
        />
      }
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    />
  );

  if (!isTablet) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <Header variant="compact" title={label} subtitle="Solo consulta" onBack={back} />
        {search}
        {listView}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
      <View style={{ width: '40%', borderRightWidth: 1, borderRightColor: colors.line, backgroundColor: colors.bg }}>
        <View style={{ paddingTop: insets.top + 16, paddingHorizontal: 8, paddingBottom: 4, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <IconButton icon="arrow_back" accessibilityLabel="Regresar a Más módulos" onPress={back} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text size={22} weight="bold" style={{ letterSpacing: -0.22 }} numberOfLines={1} accessibilityRole="header">
              {label}
            </Text>
            <Text size={13} color="muted">
              Solo consulta
            </Text>
          </View>
        </View>
        {search}
        {listView}
      </View>
      <View style={{ flex: 1 }}>
        {selected ? (
          <ModuleRecordDetail key={selected.id} moduleKey={moduleKey} id={selected.id} initialTitle={selected.title} moduleLabel={label} variant="pane" />
        ) : (
          <View style={{ flex: 1, paddingTop: insets.top }}>
            <EmptyState
              icon="apps"
              title={list.loading ? 'Cargando registros…' : 'Selecciona un registro'}
              text={list.loading ? undefined : 'El detalle aparecerá aquí.'}
            />
          </View>
        )}
      </View>
    </View>
  );
}

function Separator() {
  return <View style={{ height: 12 }} />;
}
