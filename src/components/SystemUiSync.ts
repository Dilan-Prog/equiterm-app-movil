import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { Appearance, Platform } from 'react-native';
import { useTheme } from '../theme';

/**
 * Sincroniza la ventana nativa con el tema elegido en la app (anotación 3):
 *
 * - `SystemUI.setBackgroundColorAsync(colors.bg)`: fondo de la vista raíz (lo que
 *   se ve detrás del teclado, al rotar o entre transiciones) acorde a claro/oscuro.
 * - `Appearance.setColorScheme`: en Android fija el modo noche de la actividad
 *   (diálogos nativos, selector de fecha del sistema, menú de compartir) al tema
 *   forzado desde la app; con «Sistema» se quita el ajuste (`'auto'`).
 *   `MainActivity` declara `uiMode` en `configChanges`, así que no se recrea.
 *
 * `userInterfaceStyle: "automatic"` (raíz y `android`) + el plugin `expo-system-ui`
 * en app.json hacen que el arranque respete el tema del sistema.
 * Montado una vez en `ToastProvider` (layout raíz).
 */
export function useSystemUiSync() {
  const { colors, mode, ready } = useTheme();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
  }, [colors.bg]);

  useEffect(() => {
    if (!ready || Platform.OS !== 'android') return;
    try {
      Appearance.setColorScheme(mode === 'system' ? 'auto' : mode);
    } catch {
      // Sin módulo nativo (p. ej. web): no pasa nada.
    }
  }, [mode, ready]);
}
