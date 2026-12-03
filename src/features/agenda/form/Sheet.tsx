import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KEYBOARD_EASING, KeyboardAvoider } from '../../../components/KeyboardAvoider';
import { useResponsive } from '../../../hooks/useResponsive';
import { boxShadow, useTheme } from '../../../theme';
import { IconButton, Text } from '../../../ui';

export interface SheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Pie fijo (botones). */
  footer?: React.ReactNode;
  /** Alto máximo como fracción de la pantalla (default 0.85). */
  maxHeight?: number;
}

/**
 * Hoja inferior en teléfono / diálogo centrado (máx. 480) en tablet.
 * Asa superior, título 19/700 y botón cerrar.
 *
 * Se dibuja como capa sobre la pantalla (no `Modal`): dentro de un `Modal` de
 * Android edge-to-edge no llegan los eventos del teclado, y la hoja quedaba
 * detrás de él (anotación 12). Debe renderizarse al nivel raíz de la pantalla.
 * Con el teclado abierto la hoja sube con animación ease-in-out y se encoge al
 * espacio libre; el botón «Atrás» de Android la cierra.
 */
export function Sheet({ visible, title, subtitle, onClose, children, footer, maxHeight = 0.85 }: SheetProps) {
  const { colors } = useTheme();
  const { isTablet, height } = useResponsive();
  const insets = useSafeAreaInsets();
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
    <View style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }]} pointerEvents={visible ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay, opacity: anim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Cerrar" />
      </Animated.View>
      <KeyboardAvoider
        pointerEvents="box-none"
        style={{
          justifyContent: isTablet ? 'center' : 'flex-end',
          alignItems: 'center',
          paddingHorizontal: isTablet ? 24 : 0,
          paddingTop: insets.top + (isTablet ? 24 : 8),
        }}
      >
        <Animated.View
          accessibilityViewIsModal
          style={[
            {
              width: '100%',
              maxWidth: isTablet ? 480 : undefined,
              maxHeight: height * maxHeight,
              flexShrink: 1,
              backgroundColor: colors.card,
              borderRadius: isTablet ? 16 : 0,
              borderTopLeftRadius: isTablet ? 16 : 22,
              borderTopRightRadius: isTablet ? 16 : 22,
              paddingBottom: isTablet ? 16 : Math.max(insets.bottom, 12),
              marginBottom: isTablet ? 24 : 0,
              boxShadow: boxShadow.dialog,
            },
            enter,
          ]}
        >
          {!isTablet ? <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginTop: 8 }} /> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8, paddingTop: isTablet ? 12 : 6, gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text variant="title2" accessibilityRole="header">
                {title}
              </Text>
              {subtitle ? (
                <Text variant="caption" color="muted">
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <IconButton icon="close" accessibilityLabel="Cerrar" onPress={onClose} />
          </View>
          <View style={{ flexShrink: 1 }}>{children}</View>
          {footer ? <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 12 }}>{footer}</View> : null}
        </Animated.View>
      </KeyboardAvoider>
    </View>
  );
}
