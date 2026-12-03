import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';

/** `true` mientras el teclado está abierto (alguien escribe). */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}

/**
 * Devuelve `value`, pero congelado mientras `frozen` sea true (p. ej. teclado
 * abierto): sirve para que avisos que cambian el layout no empujen el campo
 * en el que se escribe; se actualizan al cerrar el teclado.
 */
export function useFrozenWhile<T>(frozen: boolean, value: T): T {
  const [held, setHeld] = useState(value);
  // Ajuste de estado durante el render (patrón recomendado por React, sin efecto).
  if (!frozen && !Object.is(held, value)) setHeld(value);
  return frozen ? held : value;
}
