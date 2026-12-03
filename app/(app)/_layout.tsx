import { Stack, router, usePathname } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { useAuth } from '../../src/context/AuthContext';
import { useModules } from '../../src/features/modulos/useModules';
import { useOutbox } from '../../src/context/OutboxContext';
import { useOnline } from '../../src/hooks/useOnline';
import { useResponsive } from '../../src/hooks/useResponsive';
import { getServerUrl } from '../../src/lib/config';
import { DEST, destinationFromPath, type DestinationKey } from '../../src/navigation/destinations';
import { useTheme } from '../../src/theme';
import { SideMenu, type SideMenuItem } from '../../src/ui';

/** Grupo autenticado. En tablet (≥ 768) el menú lateral envuelve todas las pantallas. */
export default function AppLayout() {
  const { isTablet } = useResponsive();
  const { colors } = useTheme();
  const stack = (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="reportes/[id]" />
      <Stack.Screen name="modulos/index" />
      <Stack.Screen name="modulos/[key]/index" />
      <Stack.Screen name="modulos/[key]/[id]" />
      <Stack.Screen name="pdf" />
      {/* Perfil y Usuarios: pantallas del Stack (no pestañas ocultas; ver (tabs)/_layout.tsx). */}
      <Stack.Screen name="perfil" />
      <Stack.Screen name="usuarios" />
      <Stack.Screen name="reporte-nuevo" options={{ gestureEnabled: false }} />
      <Stack.Screen name="servicio-nuevo" options={{ presentation: isTablet ? 'transparentModal' : 'card' }} />
    </Stack>
  );
  if (!isTablet) return stack;
  return <TabletShell stack={stack} />;
}

/**
 * Tablet: menú lateral + Stack. El alto del menú se fija al alto medido de la
 * fila para que su lista haga scroll y el estado de conexión y el usuario queden
 * fijos abajo sin encimarse (anotación 11, tablet en horizontal).
 */
function TabletShell({ stack }: { stack: React.ReactNode }) {
  const { colors } = useTheme();
  const [h, setH] = useState(0);
  return (
    <View
      style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}
      onLayout={(e) => setH(Math.round(e.nativeEvent.layout.height))}
    >
      <TabletSideMenu height={h} />
      <View style={{ flex: 1 }}>{stack}</View>
    </View>
  );
}

function TabletSideMenu({ height }: { height: number }) {
  const { user } = useAuth();
  const { pendingCount } = useOutbox();
  const online = useOnline();
  const active = destinationFromPath(usePathname());
  // «Más módulos»: visible mientras carga o si el servidor devuelve algún módulo para el rol.
  const modules = useModules(!!user);
  const keys: DestinationKey[] = ['inicio', 'reportes', 'nuevo', 'agenda', 'bandeja'];
  if (modules.visible || active === 'modulos') keys.push('modulos');
  if (user?.is_admin) keys.push('usuarios');
  const items: SideMenuItem[] = keys.map((k) => ({
    key: k,
    label: DEST[k].label,
    icon: DEST[k].icon,
    badge: k === 'bandeja' ? pendingCount : undefined,
  }));
  const go = (k: string) => {
    const key = k as DestinationKey;
    if (key === active) return;
    if (key === 'nuevo') router.push(DEST.nuevo.href);
    else router.navigate(DEST[key].href);
  };
  return (
    <SideMenu
      items={items}
      activeKey={active}
      onSelect={go}
      user={user ? { name: user.name, role: user.role?.name || (user.is_admin ? 'Administrador' : undefined) } : undefined}
      userActive={active === 'perfil'}
      onUserPress={() => go('perfil')}
      connection={{ online, server: getServerUrl() }}
      style={height ? { height, maxHeight: height, overflow: 'hidden' } : { overflow: 'hidden' }}
    />
  );
}
