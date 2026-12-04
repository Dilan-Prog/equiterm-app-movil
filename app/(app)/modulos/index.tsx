import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { RefreshControl, View } from 'react-native';
import type { MobileModule } from '../../../src/api/types';
import { CachedNotice } from '../../../src/features/reportes/components/States';
import { groupModules, moduleIcon, normalize, useModules } from '../../../src/features/modulos/useModules';
import { useOnline } from '../../../src/hooks/useOnline';
import { useResponsive } from '../../../src/hooks/useResponsive';
import { useTheme } from '../../../src/theme';
import { EmptyState, Header, ListRow, Screen, SearchBar, Skeleton, Text } from '../../../src/ui';

/** «Más módulos»: catálogo de módulos que el rol puede consultar (y capturar, según el esquema), agrupados. */
export default function ModulosScreen() {
  const { isTablet } = useResponsive();
  const { colors } = useTheme();
  const online = useOnline();
  const mods = useModules();
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    const q = normalize(query);
    const list = q
      ? mods.modules.filter((m) => normalize(`${m.label} ${m.group ?? ''} ${m.key}`).includes(q))
      : mods.modules;
    return groupModules(list);
  }, [mods.modules, query]);

  const back = () => (router.canGoBack() ? router.back() : router.navigate('/'));
  const open = (m: MobileModule) =>
    router.push({ pathname: '/modulos/[key]', params: { key: m.key, label: m.label ?? '' } });

  let content: React.ReactNode;
  if (mods.loading && !mods.modules.length) {
    content = (
      <View style={{ gap: 12 }} accessibilityLabel="Cargando módulos">
        <Skeleton w={120} h={12} />
        <View style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 12 }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={{ height: 68, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Skeleton w={44} h={44} r={10} />
              <Skeleton w={i % 2 ? '40%' : '55%'} h={14} tone="line" />
            </View>
          ))}
        </View>
      </View>
    );
  } else if (mods.error && !mods.modules.length) {
    const forbidden = mods.error.status === 403;
    const notFound = mods.error.status === 404;
    content = (
      <EmptyState
        icon={forbidden ? 'lock' : notFound ? 'apps' : 'cloud_off'}
        title={forbidden ? 'Sin permiso' : notFound ? 'Módulos no disponibles' : 'No se pudieron cargar los módulos'}
        text={
          forbidden
            ? 'No tienes permiso para consultar otros módulos.'
            : notFound
              ? 'El servidor todavía no ofrece esta sección.'
              : mods.error.message || 'Revisa tu conexión e inténtalo de nuevo.'
        }
        action={forbidden || notFound ? undefined : { label: 'Reintentar', icon: 'refresh', onPress: mods.reload }}
      />
    );
  } else if (!mods.modules.length) {
    content = <EmptyState icon="apps" title="Sin módulos disponibles" text="Tu rol no tiene otros módulos para consultar." />;
  } else if (!groups.length) {
    content = (
      <EmptyState
        icon="search_off"
        title="Sin resultados"
        text="Ningún módulo coincide con la búsqueda."
        action={{ label: 'Limpiar búsqueda', icon: 'filter_alt_off', onPress: () => setQuery('') }}
      />
    );
  } else {
    content = (
      <View style={{ gap: 20 }}>
        {groups.map((g) => (
          <View key={g.group} style={{ gap: 8 }}>
            <Text variant="caption" weight="semibold" color="muted" accessibilityRole="header" style={{ paddingHorizontal: 4 }}>
              {g.group}
            </Text>
            <View style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 12, overflow: 'hidden' }}>
              {g.items.map((m, i) => (
                <ListRow
                  key={m.key}
                  title={m.label || m.key}
                  icon={moduleIcon(m.icon)}
                  chevron
                  divider={i < g.items.length - 1}
                  onPress={() => open(m)}
                />
              ))}
            </View>
          </View>
        ))}
      </View>
    );
  }

  return (
    <Screen
      safeBottom
      header={isTablet ? undefined : <Header variant="compact" title="Más módulos" subtitle="Consulta y captura" onBack={back} />}
      maxWidth={isTablet ? 760 : undefined}
      refreshControl={
        <RefreshControl refreshing={mods.refreshing} onRefresh={mods.refresh} tintColor={colors.brand} colors={[colors.brand]} />
      }
      scrollProps={{ keyboardShouldPersistTaps: 'handled', keyboardDismissMode: 'on-drag' }}
    >
      <View style={{ gap: 16 }}>
        {isTablet ? (
          <View style={{ gap: 2 }}>
            <Text variant="title1" accessibilityRole="header">
              Más módulos
            </Text>
            <Text size={14} color="muted">
              Consulta y captura de los demás módulos del panel, también sin internet.
            </Text>
          </View>
        ) : null}
        {mods.modules.length > 4 ? (
          <SearchBar value={query} onChangeText={setQuery} placeholder="Buscar módulo" returnKeyType="search" />
        ) : null}
        {mods.fromCache && online !== false ? <CachedNotice savedAt={mods.savedAt} message={mods.error?.message} /> : null}
        {content}
      </View>
    </Screen>
  );
}
