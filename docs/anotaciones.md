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

---

## 2. Tamaño de la app (zoom) ajustable por el usuario

- **Estado:** Pendiente
- **Dónde:** toda la app; el ajuste iría en **Perfil → Apariencia**, junto al tema
  (`app/(app)/(tabs)/perfil.tsx`, fila «Apariencia»).
- **Qué se necesita:** que cada persona elija qué tan grande ve la app en su
  dispositivo, como un porcentaje de zoom:
  - **100 %** = tamaño actual (valor por defecto).
  - **Más grande** para quien ve poco: 110 %, 115 %, 125 %… hasta **180 %**.
  - **Más chico** para ver más información en pantalla: 90 %, 75 %… hasta **50 %**.
- **Solución propuesta:**
  - Nueva opción «Tamaño de la app» en Perfil → Apariencia con un control de
    porcentaje (botones − / + en pasos de 5 % o 10 %, y/o selector con valores
    rápidos: 50, 75, 90, 100, 110, 125, 150, 180 %), una vista previa en vivo y
    un botón «Restablecer (100 %)».
  - Guardar el valor en el dispositivo (AsyncStorage, como el tema:
    `equiterm.uiScale`), para que cada tablet/teléfono tenga su propio tamaño.
  - Aplicarlo desde el `ThemeProvider` como un factor de escala (`scale`) que
    multiplica los tokens de diseño: tamaños de letra, espaciados, íconos, alto
    de botones y campos, radios. Así todo crece o se encoge proporcionalmente,
    sin deformar imágenes.
  - Rango limitado a **50 %–180 %**; respetar también el tamaño de letra del
    sistema y revisar que en 180 % los textos largos hagan salto de línea en vez
    de cortarse, y que en 50 % los toques sigan teniendo un área mínima usable.
  - Probar en tablet y teléfono, en vertical y horizontal, en los extremos
    (50 % y 180 %).
