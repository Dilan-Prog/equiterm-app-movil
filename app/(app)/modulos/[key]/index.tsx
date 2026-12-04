import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ModuleRecordSummary } from '../../../../src/api/types';
import { useAuth } from '../../../../src/context/AuthContext';
import { useFormSchema, useModuleAbilities } from '../../../../src/features/formularios/hooks';
import { ModuleRecordCard, RecordListSkeleton } from '../../../../src/features/modulos/components';
import { ModuleRecordDetail } from '../../../../src/features/modulos/ModuleRecordDetail';
import { useLocalModuleRecords } from '../../../../src/features/modulos/useLocalModule';
import { useModuleRecords } from '../../../../src/features/modulos/useModuleRecords';
import { CachedNotice } from '../../../../src/features/reportes/components/States';
import { useOnline } from '../../../../src/hooks/useOnline';
import { useResponsive } from '../../../../src/hooks/useResponsive';
import { formatSavedAt } from '../../../../src/lib/cache';
import { MODULE_WRITE_MSG } from '../../../../src/lib/moduleWrites';
import { useTheme } from '../../../../src/theme';
import { Button, EmptyState, Header, Icon, IconButton, SearchBar, Spinner, Text } from '../../../../src/ui';

type Selected = { id: string; title?: string };

/** Módulos cuya lista muestra el acceso a Modo gallo (requiere ver `pickups`). */
const MODO_GALLO_MODULES = new Set(['material-delivery-reports', 'pickups']);
type Item = ModuleRecordSummary & { pending?: boolean };

/**
 * Registros de un módulo. Lee de la base local (SQLite, sin internet) y se
 * sincroniza en segundo plano; si el servidor aún no tiene `/sync`, usa la
 * consulta en línea de siempre. Teléfono: lista → /modulos/[key]/[id].
 * Tablet (≥ 768): lista 40 % a la izquierda y detalle a la derecha.
 */
export default function ModuloRegistrosScreen() {
  const params = useLocalSearchParams<{ key: string; label?: string }>();
  const moduleKey = String(params.key ?? '');
  const { isTablet } = useResponsive();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const local = useLocalModuleRecords(moduleKey);
  const legacy = useModuleRecords(moduleKey, local.mode === 'legacy');
  const useLegacy = local.mode === 'legacy';
  const { schema } = useFormSchema(moduleKey);
  const ab = useModuleAbilities(moduleKey, schema);
  const [selected, setSelected] = useState<Selected | null>(null);
  const label = schema?.label || legacy.label || (params.label ? String(params.label) : '') || 'Módulo';
  const canCreate = ab.canCreate;
  const createBlocked = canCreate && ab.needsInternet(schema?.create) && online === false;
  const readOnly = !schema || ab.hidden || (!ab.canCreate && !ab.canEdit && !ab.canDelete && !ab.actions.some((a) => ab.canAction(a)));
  const subtitle = readOnly ? 'Solo consulta' : undefined;
  // Modo gallo (repartidor): desde Recolecciones y Reportes de entrega de material.
  const { can } = useAuth();
  const showModoGallo = MODO_GALLO_MODULES.has(moduleKey) && can('pickups', 'view');

  // Vista unificada.
  const items: Item[] = useLegacy ? legacy.items : local.items;
  const query = useLegacy ? legacy.query : local.query;
  const setQuery = useLegacy ? legacy.setQuery : local.setQuery;
  const search = useLegacy ? legacy.search : local.search;
  const total = useLegacy ? legacy.total : local.total;
  const loading = useLegacy ? legacy.loading : local.loading || (local.mode === 'unknown' && !local.items.length);
  const refreshing = useLegacy ? legacy.refreshing : local.refreshing;
  const refresh = useLegacy ? legacy.refresh : local.refresh;
  const hasMore = useLegacy ? legacy.hasMore : local.hasMore;
  const loadMore = useLegacy ? legacy.loadMore : local.loadMore;
  const error = useLegacy ? legacy.error : local.error;

  const back = () => (router.canGoBack() ? router.back() : router.navigate('/modulos'));
  const openNew = () => router.push({ pathname: '/modulos/[key]/nuevo', params: { key: moduleKey, label } });

  // Tablet: seleccionar el primero para que el panel derecho no quede vacío.
  useEffect(() => {
    if (isTablet && !selected && items.length) setSelected({ id: String(items[0].id), title: items[0].title });
  }, [isTablet, selected, items]);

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
  if (loading) {
    empty = <RecordListSkeleton />;
  } else if (error && !items.length && (useLegacy ? !legacy.fromCache : true)) {
    const forbidden = error.status === 403;
    const notFound = error.status === 404;
    empty = (
      <EmptyState
        icon={forbidden ? 'lock' : notFound ? 'search_off' : 'cloud_off'}
        title={forbidden ? 'Sin permiso' : notFound ? 'Módulo no disponible' : 'No se pudieron cargar los registros'}
        text={
          forbidden
            ? 'No tienes permiso para consultar este módulo.'
            : notFound
              ? 'Este módulo no está disponible para consulta en la app.'
              : error.message || 'Revisa tu conexión e inténtalo de nuevo.'
        }
        action={forbidden || notFound ? undefined : { label: 'Reintentar', icon: 'refresh', onPress: refresh }}
      />
    );
  } else if (!items.length && !search) {
    empty = (
      <EmptyState
        icon="inbox"
        title="Sin registros"
        text={online === false && !useLegacy && !local.lastSync ? 'Aún no hay datos guardados de este módulo. Conéctate a internet para descargarlos.' : `Todavía no hay registros en ${label}.`}
        action={canCreate && !createBlocked ? { label: 'Nuevo', icon: 'add', onPress: openNew } : undefined}
      />
    );
  } else {
    empty = (
      <EmptyState
        icon="search_off"
        title="Sin resultados"
        text="No encontramos registros con esa búsqueda."
        action={{ label: 'Limpiar búsqueda', icon: 'filter_alt_off', onPress: () => setQuery('') }}
      />
    );
  }

  const newButton = canCreate ? (
    <View style={{ gap: 4 }}>
      <Button title="Nuevo" icon="add" size="sm" block={false} onPress={openNew} disabled={createBlocked} />
      {createBlocked ? (
        <Text variant="caption" color="muted">
          {MODULE_WRITE_MSG.needsInternet}
        </Text>
      ) : null}
    </View>
  ) : null;

  const status = !useLegacy && local.mode === 'local' ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, paddingHorizontal: 4 }}>
      {local.syncing ? <Spinner size={14} /> : <Icon name={online === false ? 'cloud_off' : 'cloud_done'} size={16} color="muted" />}
      <Text size={13} color="muted" style={{ flex: 1 }} numberOfLines={1}>
        {[
          total !== null ? (total === 1 ? '1 registro' : `${total.toLocaleString('es-MX')} registros`) : null,
          local.syncing ? 'Sincronizando…' : local.lastSync ? `Guardado en el teléfono · ${formatSavedAt(local.lastSync)}` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
    </View>
  ) : total !== null && !loading ? (
    <Text size={13} color="muted" style={{ marginTop: 8, paddingHorizontal: 4 }}>
      {total === 1 ? '1 registro' : `${total.toLocaleString('es-MX')} registros`}
    </Text>
  ) : null;

  const searchBox = (
    <View style={{ paddingTop: 12, paddingHorizontal: 16, paddingBottom: 8 }}>
      {showModoGallo ? (
        <Button
          title="Modo gallo"
          icon="local_shipping"
          variant="dark"
          size="lg"
          onPress={() => router.push('/modo-gallo')}
          accessibilityLabel="Abrir Modo gallo: mis entregas con mapa y reporte de entrega"
          style={{ marginBottom: 12 }}
        />
      ) : null}
      <SearchBar
        value={query}
        onChangeText={setQuery}
        placeholder={`Buscar en ${label}`}
        loading={query.trim() !== search || (loading && !!search)}
        onSubmitEditing={useLegacy ? legacy.submitSearch : local.submitSearch}
        returnKeyType="search"
      />
      {status}
    </View>
  );

  const listView = (
    <FlatList
      data={items}
      keyExtractor={(it) => String(it.id)}
      renderItem={({ item }) => (
        <ModuleRecordCard record={item} onPress={onPressRecord} selected={isTablet && String(item.id) === selected?.id} />
      )}
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={
        useLegacy && legacy.fromCache && online !== false ? (
          <CachedNotice savedAt={legacy.savedAt} message={legacy.error?.message} style={{ marginBottom: 12 }} />
        ) : undefined
      }
      ListEmptyComponent={empty}
      ListFooterComponent={
        useLegacy && legacy.loadingMore ? (
          <View style={{ paddingVertical: 16, alignItems: 'center' }}>
            <Spinner size="sm" />
          </View>
        ) : undefined
      }
      contentContainerStyle={{ paddingTop: 4, paddingHorizontal: 16, paddingBottom: 24 + insets.bottom, flexGrow: 1 }}
      onEndReached={hasMore ? loadMore : undefined}
      onEndReachedThreshold={0.4}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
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
        <Header
          variant="compact"
          title={label}
          subtitle={subtitle}
          onBack={back}
          right={
            canCreate ? (
              <IconButton
                icon="add"
                variant="soft"
                accessibilityLabel={createBlocked ? `Nuevo registro. ${MODULE_WRITE_MSG.needsInternet}` : 'Nuevo registro'}
                disabled={createBlocked}
                onPress={openNew}
              />
            ) : undefined
          }
        />
        {createBlocked ? (
          <Text variant="caption" color="muted" align="center" style={{ paddingTop: 8 }}>
            {MODULE_WRITE_MSG.needsInternet} para crear registros.
          </Text>
        ) : null}
        {searchBox}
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
            {subtitle ? (
              <Text size={13} color="muted">
                {subtitle}
              </Text>
            ) : null}
          </View>
          {newButton}
        </View>
        {searchBox}
        {listView}
      </View>
      <View style={{ flex: 1 }}>
        {selected ? (
          <ModuleRecordDetail
            key={selected.id}
            moduleKey={moduleKey}
            id={selected.id}
            initialTitle={selected.title}
            moduleLabel={label}
            variant="pane"
            onDeleted={() => setSelected(null)}
          />
        ) : (
          <View style={{ flex: 1, paddingTop: insets.top }}>
            <EmptyState
              icon="apps"
              title={loading ? 'Cargando registros…' : 'Selecciona un registro'}
              text={loading ? undefined : 'El detalle aparecerá aquí.'}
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
