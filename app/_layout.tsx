import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { View } from 'react-native';
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { OutboxProvider, useOutbox } from '../src/context/OutboxContext';
import { useFrozenWhile, useKeyboardVisible } from '../src/hooks/useKeyboardVisible';
import { useOnline } from '../src/hooks/useOnline';
import { ThemeProvider, ThemeTransition, useTheme } from '../src/theme';
import { ConnectionBanner, SessionLoader, ToastProvider, useConnectionBanner } from '../src/ui';

function RootNavigator() {
  const { status, transition } = useAuth();
  const { colors } = useTheme();

  if (status === 'loading') return <SessionLoader text="Iniciando…" />;

  const signedIn = status === 'signedIn';
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" />
        </Stack.Protected>
        <Stack.Screen name="servidor" options={{ presentation: 'modal' }} />
      </Stack>
      {transition ? <SessionLoader overlay text={transition === 'login' ? 'Entrando…' : 'Cerrando sesión…'} /> : null}
    </View>
  );
}

/**
 * Banner de conexión global bajo la barra de estado. Cuando está visible
 * "consume" el inset superior: las pantallas (Header/Screen usan
 * `useSafeAreaInsets`) reciben top = 0.
 *
 * Con el teclado abierto (alguien escribe en un formulario) el banner no
 * mueve el layout: si aparece, se superpone arriba; si desaparece, su espacio
 * se conserva. Al cerrar el teclado se acomoda en su lugar.
 */
function AppShell() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const { pendingCount, flush } = useOutbox();
  const banner = useConnectionBanner(online, { onReconnect: flush });
  // Sin teclado el espacio del banner sigue al banner; con teclado queda congelado.
  const inline = useFrozenWhile(useKeyboardVisible(), !!banner);
  const overlay = !!banner && !inline;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style={isDark ? 'light' : 'dark'} animated />
      {inline ? (
        <View style={{ paddingTop: insets.top, backgroundColor: colors.card }}>
          <ConnectionBanner state={banner ?? 'reconnected'} pendingCount={pendingCount} />
        </View>
      ) : null}
      <SafeAreaInsetsContext.Provider value={inline ? { ...insets, top: 0 } : insets}>
        <ToastProvider>
          <RootNavigator />
        </ToastProvider>
      </SafeAreaInsetsContext.Provider>
      {overlay && banner ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20, elevation: 20, paddingTop: insets.top, backgroundColor: colors.card }}
        >
          <ConnectionBanner state={banner} pendingCount={pendingCount} />
        </View>
      ) : null}
      <ThemeTransition />
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: '#141516' }} />;

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <OutboxProvider>
            <AppShell />
          </OutboxProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
