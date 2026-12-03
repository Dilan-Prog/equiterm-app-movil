# Anotaciones del sistema

Observaciones de Dilan al usar la app en dispositivos reales. Cada anotación lleva
qué pasa, dónde, y una posible solución. Estado: **Pendiente**, **En curso** o
**Resuelta** (con el commit que la resolvió).

---

## 1. El teclado tapa los campos del login

- **Estado:** Pendiente
- **Dónde:** Login (`app/login.tsx`), tablet Android (JMS-L03, Android 15, 800×1340).
- **Qué pasa:** al tocar «Contraseña» (o «Correo electrónico»), el teclado de la
  tablet se abre encima y tapa los dos campos y el botón «Iniciar sesión». No se
  ve lo que se escribe. Confirmado con captura: el teclado cubre desde el campo
  de contraseña hacia abajo.
- **Causa probable:** en Android el `KeyboardAvoidingView` del login no hace nada
  (`behavior` es `undefined` fuera de iOS) y, como la app es *edge-to-edge*, la
  ventana ya no se reacomoda sola cuando sale el teclado.
- **Solución propuesta:**
  - Al enfocar un campo, el contenido del formulario **sube** lo justo para que el
    campo activo y el botón queden visibles sobre el teclado.
  - La subida es una **animación fluida con curva _ease-in-out_** (arranca suave,
    acelera y frena suave), sincronizada con la duración del teclado
    (~250 ms), para que no se vea como un salto o parpadeo.
  - Al cerrar el teclado, el contenido **baja** a su lugar con la misma curva
    _ease-in-out_.
  - Implementación: escuchar `keyboardDidShow`/`keyboardDidHide` (Android) y
    `keyboardWillShow`/`keyboardWillHide` (iOS), y mover el formulario con
    `Animated` + `Easing.inOut(Easing.ease)` (`useNativeDriver: true`), o
    `KeyboardAvoidingView` con `behavior="padding"` en ambos sistemas más una
    animación propia. Hacerlo como hook o componente reutilizable para aplicarlo
    también a los demás formularios (Nuevo reporte, Programar servicio,
    Configurar servidor).
  - Probar en tablet y teléfono, en vertical y horizontal.
