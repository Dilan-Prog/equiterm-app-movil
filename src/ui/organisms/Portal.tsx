import React, { createContext, useContext, useEffect, useId, useMemo, useRef, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * Capa raíz para hojas y diálogos que deben cubrir toda la ventana aunque se
 * declaren dentro de un `ScrollView` (formularios).
 *
 * Por qué existe (anotación 12): en Android edge-to-edge un `Modal` es otra
 * ventana; el teclado no le cambia el tamaño y los eventos `keyboardDidShow`
 * sólo llegan a la ventana principal. Dibujando la hoja como capa de la ventana
 * principal, `KeyboardAvoider` sí sabe cuánto tapa el teclado.
 *
 * `PortalProvider` va montado en `ToastProvider` (layout raíz): el contenido
 * del portal conserva los proveedores de arriba (tema, área segura, sesión,
 * bandeja, avisos) pero no los que estén dentro de la pantalla.
 */

type Entry = { key: string; node: React.ReactNode };

class PortalStore {
  private entries: Entry[] = [];
  private listeners = new Set<() => void>();
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  get = () => this.entries;
  set(key: string, node: React.ReactNode) {
    const i = this.entries.findIndex((e) => e.key === key);
    this.entries = i >= 0 ? this.entries.map((e, j) => (j === i ? { key, node } : e)) : [...this.entries, { key, node }];
    this.listeners.forEach((l) => l());
  }
  remove(key: string) {
    if (!this.entries.some((e) => e.key === key)) return;
    this.entries = this.entries.filter((e) => e.key !== key);
    this.listeners.forEach((l) => l());
  }
}

const PortalContext = createContext<PortalStore | null>(null);

/** `true` si hay una capa raíz disponible (si no, las hojas usan `Modal`). */
export function usePortalAvailable(): boolean {
  return useContext(PortalContext) !== null;
}

function PortalOutlet({ store }: { store: PortalStore }) {
  const entries = useSyncExternalStore(store.subscribe, store.get, store.get);
  if (!entries.length) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }]} pointerEvents="box-none">
      {entries.map((e) => (
        <React.Fragment key={e.key}>{e.node}</React.Fragment>
      ))}
    </View>
  );
}

/** Proveedor + capa (encima de `children`). */
export function PortalProvider({ children }: { children: React.ReactNode }) {
  const store = useMemo(() => new PortalStore(), []);
  return (
    <PortalContext.Provider value={store}>
      {children}
      <PortalOutlet store={store} />
    </PortalContext.Provider>
  );
}

/** Dibuja `children` en la capa raíz. Sin `PortalProvider` los dibuja en su lugar. */
export function Portal({ children }: { children: React.ReactNode }) {
  const store = useContext(PortalContext);
  const key = useId();
  const storeRef = useRef(store);
  storeRef.current = store;
  useEffect(() => {
    store?.set(key, children);
  });
  useEffect(() => () => storeRef.current?.remove(key), [key]);
  if (!store) return <>{children}</>;
  return null;
}
