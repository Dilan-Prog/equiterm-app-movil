import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Keyboard,
  Platform,
  TextInput,
  type KeyboardEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Evitar el teclado con animación propia (anotaciones 1 y 12).
 *
 * - iOS: `keyboardWillShow/WillHide` traen la duración del teclado → la animación
 *   corre a la par del teclado.
 * - Android: sólo existen `keyboardDidShow/DidHide` (duración 0) y, como la app es
 *   edge-to-edge, la ventana ya no se reacomoda sola. Se anima en 250 ms.
 *
 * En ambos casos se usa la curva ease-in-out (`Easing.inOut(Easing.ease)`). El
 * contenedor gana un `paddingBottom` igual a lo que el teclado le tapa, así que
 * su contenido (ScrollView, hoja inferior, pie fijo) se encoge y sube; al cerrar
 * el teclado baja con la misma curva.
 */

export const KEYBOARD_EASING = Easing.inOut(Easing.ease);
const ANDROID_DURATION = 250;

type Rect = { x: number; y: number; w: number; h: number };
type Measurable = {
  measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
  measureLayout?: (rel: never, ok: (x: number, y: number, w: number, h: number) => void, fail?: () => void) => void;
};
type ScrollLike = { scrollTo: (o: { y: number; animated?: boolean }) => void; getInnerViewRef?: () => unknown } & Measurable;

function measure(node: unknown): Promise<Rect | null> {
  const n = node as Measurable | null | undefined;
  return new Promise((resolve) => {
    if (!n?.measureInWindow) return resolve(null);
    try {
      n.measureInWindow((x, y, w, h) => resolve(w || h ? { x, y, w, h } : null));
    } catch {
      resolve(null);
    }
  });
}

function measureIn(node: unknown, relativeTo: unknown): Promise<Rect | null> {
  const n = node as Measurable | null | undefined;
  return new Promise((resolve) => {
    if (!n?.measureLayout || !relativeTo) return resolve(null);
    try {
      n.measureLayout(relativeTo as never, (x, y, w, h) => resolve({ x, y, w, h }), () => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

/** Borde superior del teclado en coordenadas de ventana. */
function keyboardTop(e: KeyboardEvent, bottomInset: number): number {
  if (Platform.OS === 'ios') return e.endCoordinates.screenY;
  // Android: `height` no incluye la barra de navegación (edge-to-edge).
  return Dimensions.get('screen').height - e.endCoordinates.height - bottomInset;
}

function keyboardDuration(e?: KeyboardEvent | null): number {
  return e && e.duration > 0 ? e.duration : ANDROID_DURATION;
}

export interface KeyboardAvoiderProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** ScrollView a desplazar para que el campo enfocado (o `anchorRef`) quede visible. */
  scrollRef?: React.RefObject<unknown>;
  /** Elemento que debe quedar visible sobre el teclado (p. ej. el botón «Iniciar sesión»). */
  anchorRef?: React.RefObject<unknown>;
  /** Espacio entre el elemento visible y el teclado. */
  margin?: number;
  enabled?: boolean;
  pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto';
}

export function KeyboardAvoider({ children, style, scrollRef, anchorRef, margin = 16, enabled = true, pointerEvents }: KeyboardAvoiderProps) {
  const insets = useSafeAreaInsets();
  const containerRef = useRef<unknown>(null);
  const pad = useRef(new Animated.Value(0)).current;
  const bottomInset = useRef(insets.bottom);
  bottomInset.current = insets.bottom;

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let kbTop = 0;

    const ensureVisible = async () => {
      const sv = scrollRef?.current as ScrollLike | null | undefined;
      if (!alive || !sv || !kbTop) return;
      const focused = TextInput.State.currentlyFocusedInput();
      const [svRect, fRect, aRect] = await Promise.all([measure(sv), measure(focused), measure(anchorRef?.current)]);
      if (!svRect || (!fRect && !aRect)) return;
      const viewportBottom = Math.min(svRect.y + svRect.h, kbTop);
      const target = aRect ?? fRect!;
      let delta = target.y + target.h + margin - viewportBottom;
      // Nunca empujar el campo enfocado por arriba del área visible.
      if (fRect) delta = Math.min(delta, fRect.y - svRect.y - margin);
      if (delta <= 1) return;
      // Desplazamiento actual = posición en el contenido − posición en pantalla.
      const ref = focused ?? anchorRef?.current;
      const inner = sv.getInnerViewRef?.();
      const inContent = await measureIn(ref, inner);
      const onScreen = ref === focused ? fRect : aRect;
      if (!inContent || !onScreen) return;
      const offset = inContent.y - (onScreen.y - svRect.y);
      sv.scrollTo({ y: Math.max(0, offset + delta), animated: true });
    };

    const animate = (to: number, duration: number, after?: () => void) =>
      Animated.timing(pad, { toValue: to, duration, easing: KEYBOARD_EASING, useNativeDriver: false }).start(({ finished }) => {
        if (finished) after?.();
      });

    const onShow = async (e: KeyboardEvent) => {
      kbTop = keyboardTop(e, bottomInset.current);
      const rect = await measure(containerRef.current);
      if (!alive || !rect) return;
      const overlap = Math.max(0, rect.y + rect.h - kbTop);
      animate(overlap, keyboardDuration(e), () => void ensureVisible());
    };
    const onHide = (e: KeyboardEvent) => {
      kbTop = 0;
      animate(0, keyboardDuration(e));
    };

    const ios = Platform.OS === 'ios';
    const subs = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', onShow),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', onHide),
    ];
    // Si el teclado ya estaba abierto al montar (p. ej. `autoFocus`).
    if (Keyboard.isVisible()) {
      const m = Keyboard.metrics();
      if (m) void onShow({ endCoordinates: m, duration: 0, easing: 'keyboard' } as unknown as KeyboardEvent);
    }
    return () => {
      alive = false;
      subs.forEach((s) => s.remove());
    };
  }, [enabled, margin, pad, scrollRef, anchorRef]);

  return (
    <Animated.View ref={containerRef as never} pointerEvents={pointerEvents} style={[{ flex: 1 }, style, { paddingBottom: pad }]}>
      {children}
    </Animated.View>
  );
}
