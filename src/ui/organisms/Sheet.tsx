import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KEYBOARD_EASING, KeyboardAvoider } from '../../components/KeyboardAvoider';
import { useResponsive } from '../../hooks/useResponsive';
import { boxShadow, useTheme } from '../../theme';
import { IconButton } from '../atoms/IconButton';
import { Text } from '../atoms/Text';
import { Portal, usePortalAvailable } from './Portal';

export interface SheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Pie fijo (fila de botones). */
  footer?: React.ReactNode;
  /** Alto máximo como fracción de la pantalla (default 0.85). */
  maxHeight?: number;
  /**
   * Alto fijo (fracción) en teléfono. Útil con buscador: la hoja ocupa casi
   * toda la pantalla y el buscador queda arriba, visible sobre el teclado.
   */
  fixedHeight?: number;
  /** Ancho máximo en tablet (default 480). */
  tabletMaxWidth?: number;
}

/**
 * Hoja inferior en teléfono / diálogo centrado en tablet. Asa superior, título
 * 19/700 y botón cerrar. Sirve dentro de formularios con scroll.
 *
 * Teclado (anotación 12):
 * - Android: se dibuja en la capa raíz (`Portal`), no en un `Modal`: en Android
 *   edge-to-edge el `Modal` es otra ventana que el teclado no reacomoda y que no
 *   recibe sus eventos, y la hoja quedaba detrás. Con `KeyboardAvoider` la hoja
 *   sube con animación ease-in-out y se encoge al espacio libre; «Atrás» la cierra.
 * - iOS: `Modal` + `KeyboardAvoidingView` (`padding`), que ahí sí funciona y
 *   queda encima de pantallas presentadas como modal.
 */
export function Sheet(props: SheetProps) {
  const portal = usePortalAvailable();
  if (Platform.OS === 'android' && portal) return <OverlaySheet {...props} />;
  return <ModalSheet {...props} />;
}

/** Marco de la hoja (asa, título, contenido y pie). */
function SheetBody({
  title,
  subtitle,
  onClose,
  children,
  footer,
  fixed,
  isTablet,
}: Pick<SheetProps, 'title' | 'subtitle' | 'onClose' | 'children' | 'footer'> & { fixed: boolean; isTablet: boolean }) {
  const { colors, s } = useTheme();
  return (
    <>
      {!isTablet ? (
        <View style={{ alignSelf: 'center', width: s(40), height: s(4), borderRadius: s(2), backgroundColor: colors.line, marginTop: s(8) }} />
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: s(20), paddingRight: s(8), paddingTop: s(isTablet ? 12 : 6), gap: s(8) }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="title2" accessibilityRole="header" numberOfLines={2}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="caption" color="muted" numberOfLines={3}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <IconButton icon="close" accessibilityLabel="Cerrar" onPress={onClose} />
      </View>
      <View style={{ flexShrink: 1, flexGrow: fixed ? 1 : 0, minHeight: 0 }}>{children}</View>
      {footer ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: s(10), paddingHorizontal: s(20), paddingTop: s(12) }}>{footer}</View>
      ) : null}
    </>
  );
}

function useCardStyle(maxHeight: number, fixedHeight: number | undefined, tabletMaxWidth: number): { card: ViewStyle; isTablet: boolean; fixed: boolean } {
  const { colors, s } = useTheme();
  const { isTablet, height } = useResponsive();
  const insets = useSafeAreaInsets();
  const fixed = fixedHeight && !isTablet ? height * fixedHeight : undefined;
  return {
    isTablet,
    fixed: !!fixed,
    card: {
      width: '100%',
      maxWidth: isTablet ? Math.max(tabletMaxWidth, s(tabletMaxWidth)) : undefined,
      maxHeight: height * maxHeight,
      height: fixed,
      flexShrink: 1,
      backgroundColor: colors.card,
      borderRadius: isTablet ? s(16) : 0,
      borderTopLeftRadius: isTablet ? s(16) : s(22),
      borderTopRightRadius: isTablet ? s(16) : s(22),
      paddingBottom: isTablet ? s(16) : Math.max(insets.bottom, s(12)),
      boxShadow: boxShadow.dialog,
    },
  };
}

/** Android: capa sobre la ventana principal (ver `Portal`). */
function OverlaySheet({ visible, title, subtitle, onClose, children, footer, maxHeight = 0.85, fixedHeight, tabletMaxWidth = 480 }: SheetProps) {
  const { colors, s } = useTheme();
  const { height } = useResponsive();
  const insets = useSafeAreaInsets();
  const { card, isTablet, fixed } = useCardStyle(maxHeight, fixedHeight, tabletMaxWidth);
  const [mounted, setMounted] = useState(visible);
  const anim = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.timing(anim, { toValue: 1, duration: 260, easing: KEYBOARD_EASING, useNativeDriver: true }).start();
    } else {
      Keyboard.dismiss();
      Animated.timing(anim, { toValue: 0, duration: 200, easing: KEYBOARD_EASING, useNativeDriver: true }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible, anim]);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeRef.current();
      return true;
    });
    return () => sub.remove();
  }, [visible]);

  if (!mounted) return null;

  const enter = isTablet
    ? { opacity: anim, transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }
    : { transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }] };

  return (
    <Portal>
      <View style={StyleSheet.absoluteFill} pointerEvents={visible ? 'auto' : 'none'}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay, opacity: anim }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Cerrar" />
        </Animated.View>
        <KeyboardAvoider
          pointerEvents="box-none"
          style={{
            justifyContent: isTablet ? 'center' : 'flex-end',
            alignItems: 'center',
            paddingHorizontal: isTablet ? s(24) : 0,
            paddingTop: insets.top + (isTablet ? s(24) : s(8)),
          }}
        >
          <Animated.View accessibilityViewIsModal style={[card, isTablet ? { marginBottom: s(24) } : null, enter]}>
            <SheetBody title={title} subtitle={subtitle} onClose={onClose} footer={footer} fixed={fixed} isTablet={isTablet}>
              {children}
            </SheetBody>
          </Animated.View>
        </KeyboardAvoider>
      </View>
    </Portal>
  );
}

/** iOS (o sin capa raíz): `Modal`. */
function ModalSheet({ visible, title, subtitle, onClose, children, footer, maxHeight = 0.85, fixedHeight, tabletMaxWidth = 480 }: SheetProps) {
  const { colors, s } = useTheme();
  const { card, isTablet, fixed } = useCardStyle(maxHeight, fixedHeight, tabletMaxWidth);
  return (
    <Modal
      visible={visible}
      transparent
      animationType={isTablet ? 'fade' : 'slide'}
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{
          flex: 1,
          backgroundColor: colors.overlay,
          justifyContent: isTablet ? 'center' : 'flex-end',
          alignItems: 'center',
          padding: isTablet ? s(24) : 0,
        }}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Cerrar" />
        <View accessibilityViewIsModal style={card}>
          <SheetBody title={title} subtitle={subtitle} onClose={onClose} footer={footer} fixed={fixed} isTablet={isTablet}>
            {children}
          </SheetBody>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
