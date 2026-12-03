import React from 'react';
import { Pressable, ScrollView, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SIDE_NAV_WIDTH, fontFamily, sideNav, useTheme } from '../../theme';
import { Avatar } from '../atoms/Avatar';
import { Badge } from '../atoms/Badge';
import { Icon, type IconName } from '../atoms/Icon';
import { Logo } from '../atoms/Logo';
import { Text } from '../atoms/Text';

export interface SideMenuItem {
  key: string;
  label: string;
  icon: IconName;
  badge?: number;
  /** Muestra candado y lo atenúa. */
  locked?: boolean;
}

export interface SideMenuProps {
  items: SideMenuItem[];
  activeKey?: string;
  onSelect: (key: string) => void;
  /** Tarjeta de usuario al pie (→ Perfil). */
  user?: { name: string; role?: string };
  onUserPress?: () => void;
  /** Usuario activo resaltado (cuando la pantalla actual es Perfil). */
  userActive?: boolean;
  /** Estado de conexión al pie: "Conectado · 192.168.1.50". */
  connection?: { online: boolean | null; server?: string };
  /** Botón sol/luna para cambiar claro ↔ oscuro de un toque (default true). */
  themeToggle?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Menú lateral (O·03, sólo tablet): reemplaza la barra de pestañas. Siempre
 * oscuro (`sideNav`, intencional en ambos temas), 248 de ancho al 100 %, ítem 48 radio 10.
 *
 * Alto (anotación 11): ocupa el alto del contenedor; el logotipo y la lista
 * hacen scroll y el pie (conexión + sol/luna + usuario) queda fijo abajo sin
 * encimarse. Si la pantalla es tan baja que el pie no cabe junto con un par de
 * ítems (horizontal al 150 %+), todo el menú hace scroll.
 */
export function SideMenu({ items, activeKey, onSelect, user, onUserPress, userActive, connection, themeToggle = true, style }: SideMenuProps) {
  const { colors, s, touch, isDark, toggleScheme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const online = connection?.online !== false;
  // Ancho: escala con «Tamaño de la app» sin pasar del 36 % de la ventana.
  const width = Math.round(Math.min(s(SIDE_NAV_WIDTH), Math.max(SIDE_NAV_WIDTH, winW * 0.36)));
  const itemH = touch(48);
  // Alto aproximado del pie fijo; si deja menos de 2 ítems para la lista, se desplaza todo junto.
  const footerH = (connection || themeToggle ? touch(44) : 0) + (user ? Math.max(s(56), touch()) + s(8) : 0);
  const scrollAll = winH - insets.top - insets.bottom - s(36) - footerH < itemH * 2.5;

  const logo = <Logo size="sm" onDark style={{ paddingHorizontal: s(10), paddingTop: s(4), paddingBottom: s(22) }} />;

  const list = items.map((it) => {
    const active = it.key === activeKey;
    return (
      <Pressable
        key={it.key}
        accessibilityRole="menuitem"
        accessibilityState={{ selected: active }}
        accessibilityLabel={[it.label, it.badge ? `${it.badge} pendientes` : null, it.locked ? 'bloqueado' : null].filter(Boolean).join(', ')}
        onPress={() => onSelect(it.key)}
        style={({ pressed }) => ({
          minHeight: itemH,
          paddingVertical: s(4),
          flexDirection: 'row',
          alignItems: 'center',
          gap: s(12),
          paddingHorizontal: s(12),
          borderRadius: s(10),
          backgroundColor: active || pressed ? sideNav.itemActiveBg : 'transparent',
          opacity: it.locked ? 0.6 : 1,
        })}
      >
        <Icon name={it.icon} size={22} color={active ? colors.brand : sideNav.icon} filled={active} />
        <Text
          size={15}
          style={{ flex: 1, fontFamily: active ? fontFamily.semibold : fontFamily.medium, color: active ? sideNav.textActive : sideNav.text }}
          numberOfLines={2}
        >
          {it.label}
        </Text>
        {it.badge ? <Badge count={it.badge} size="md" /> : null}
        {it.locked ? <Icon name="lock" size={18} color={sideNav.icon} /> : null}
      </Pressable>
    );
  });

  const footer = (
    <View style={{ flexShrink: 0, gap: s(4), paddingTop: s(6) }}>
      {connection || themeToggle ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: s(8), paddingLeft: s(12), minHeight: touch(44) }}>
          {connection ? (
            <>
              <View style={{ width: s(8), height: s(8), borderRadius: s(4), backgroundColor: online ? colors.okSolid : colors.warnSolid }} />
              <Text size={12} style={{ color: sideNav.muted, flex: 1 }} numberOfLines={2}>
                {online ? 'Conectado' : 'Sin conexión'}
                {connection.server ? ` · ${connection.server.replace(/^https?:\/\//, '')}` : ''}
              </Text>
            </>
          ) : (
            <View style={{ flex: 1 }} />
          )}
          {themeToggle ? (
            <Pressable
              onPress={toggleScheme}
              accessibilityRole="button"
              accessibilityLabel={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              hitSlop={4}
              style={({ pressed }) => ({
                width: touch(44),
                height: touch(44),
                borderRadius: 999,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? sideNav.itemActiveBg : 'transparent',
              })}
            >
              <Icon name={isDark ? 'light_mode' : 'dark_mode'} size={22} color={sideNav.textActive} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {user ? (
        <Pressable
          onPress={onUserPress}
          accessibilityRole="button"
          accessibilityLabel={`Perfil de ${user.name}`}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: s(10),
            padding: s(10),
            minHeight: Math.max(s(56), touch()),
            borderRadius: s(12),
            backgroundColor: userActive || pressed ? sideNav.itemActiveBg : sideNav.userCardBg,
          })}
        >
          <Avatar name={user.name} size={38} color={colors.brand} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text size={14} style={{ fontFamily: fontFamily.semibold, color: sideNav.textActive }} numberOfLines={1}>
              {user.name}
            </Text>
            {user.role ? (
              <Text size={12} style={{ color: sideNav.muted }} numberOfLines={1}>
                {user.role}
              </Text>
            ) : null}
          </View>
          <Icon name="chevron_right" size={20} color={sideNav.icon} />
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View
      accessibilityRole="menu"
      style={[
        {
          width: width + insets.left,
          alignSelf: 'stretch',
          flexShrink: 0,
          backgroundColor: sideNav.bg,
          paddingTop: insets.top + s(18),
          paddingBottom: Math.max(insets.bottom, s(16)),
          paddingLeft: s(12) + insets.left,
          paddingRight: s(12),
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {scrollAll ? (
        <ScrollView style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ gap: s(4) }} showsVerticalScrollIndicator>
          {logo}
          {list}
          {footer}
        </ScrollView>
      ) : (
        <>
          <ScrollView style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ gap: s(4), paddingBottom: s(4) }} showsVerticalScrollIndicator>
            {logo}
            {list}
          </ScrollView>
          {footer}
        </>
      )}
    </View>
  );
}
