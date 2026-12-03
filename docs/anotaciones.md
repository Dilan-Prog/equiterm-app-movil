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

---

## 3. Tema claro con un solo botón

- **Estado:** Pendiente
- **Dónde:** toda la app. Hoy se ve en tema oscuro.
- **Qué se necesita:** poder pasar toda la app a un tema **claro** (por ejemplo, con
  mucha luz o en exteriores) y regresar al oscuro con **un solo toque**, sin
  entrar a varios menús.
- **Lo que ya existe:** la app ya tiene tema claro y oscuro en **Perfil →
  Apariencia** (Sistema / Claro / Oscuro), pero en teléfono **no se puede llegar a
  Perfil** (ver anotación 4), así que en la práctica no se puede cambiar.
- **Solución propuesta:**
  - Botón de sol/luna en el encabezado de Inicio (teléfono) y en el menú lateral
    (tablet) que cambie entre claro y oscuro al instante; se guarda en el
    dispositivo (ya existe `equiterm.themeMode`).
  - Transición suave entre temas (fundido corto) para que no parpadee.
  - Mantener en Perfil → Apariencia la opción «Sistema» (seguir al teléfono).
  - Revisar todas las pantallas en tema claro (contraste de textos, chips de
    estado, logotipo en versión negra, barra de estado) e instalar
    `expo-system-ui` para que el fondo de Android también cambie (el `prebuild`
    avisa que falta).

---

## Hallazgos de la prueba en tablet (3 dic 2026)

Recorrido con la app instalada (APK local) en la tablet JMS-L03, Android 15,
usuario administrador, servidor de producción. Sin crear ni modificar datos.

### 4. No se puede abrir Perfil ni Usuarios en teléfono — **grave**

- **Estado:** Pendiente
- **Qué pasa:** en Inicio, tocar el avatar «DG» no hace nada; la tarjeta
  «Usuarios y roles» tampoco abre. Probado varias veces y con enlace directo
  (`equiterm://perfil`). Las pestañas normales (Reportes, Agenda) sí funcionan.
- **Impacto:** en teléfono no se puede **cerrar sesión**, cambiar el tema ni ver
  Usuarios y roles.
- **Causa probable:** `perfil` y `usuarios` son pestañas ocultas
  (`href: null` en `app/(app)/(tabs)/_layout.tsx`) y `router.navigate('/perfil')`
  no las abre con las pestañas JS de Expo Router de este SDK.
- **Solución propuesta:** sacarlas de las pestañas y declararlas como pantallas
  del Stack de `app/(app)/` (como «Más módulos»), o navegar con
  `navigateToTab` del layout de pestañas; probar en teléfono y tablet.

### 5. Contadores de los filtros de Reportes no cuadran

- **Estado:** Pendiente
- **Qué pasa:** Inicio dice «131 reportes», pero en Reportes el chip «Todos»
  marca **20** y «Completado 0» aunque la lista muestra reportes «Firmado».
- **Causa probable:** los contadores se calculan solo con la primera página
  cargada (20) en vez del total del servidor.
- **Solución propuesta:** que la API regrese los totales por estado y los chips
  usen esos números.

### 6. La hora se corta en la vista «Semana» de Agenda

- **Estado:** Pendiente
- **Qué pasa:** en Agenda → Semana, la hora se parte en tres renglones
  («11:0 / 0 a. / m.»). En la vista «Lista» se ve bien.
- **Solución propuesta:** dar más ancho a la columna de la hora o mostrarla en
  dos renglones fijos («11:00» / «a.m.»), sin cortar números.

### 7. «Más módulos»: monto principal sin etiqueta y estados sin color

- **Estado:** Pendiente
- **Qué pasa:**
  - En Cuentas por Cobrar el monto grande de la tarjeta y del detalle es el
    **saldo** (sale $0.00 en las pagadas), pero no dice «Saldo»; se confunde con
    el total ($5,508.00).
  - Todos los chips de estado son grises (Pagada, Pendiente, Parcial, Disponible,
    Sobre pedido…), no se distinguen por color.
  - El vencimiento se muestra con hora («31 dic 2026, 12:00 a.m.») aunque es solo
    fecha.
- **Solución propuesta:** etiqueta opcional del monto en la configuración del
  módulo (`amount_label`, p. ej. «Saldo»), tono por estado
  (`status_tones`: verde, ámbar, rojo, gris) y tipo `date` para las fechas sin
  hora. Revisar los 47 módulos con esos tres puntos.

### 8. Detalles menores

- **Estado:** Pendiente
- Al hacer scroll en Inicio, el contenido pasa por debajo de la barra de estado
  (hora, señal, batería) y se encima el texto; poner fondo a la zona de la barra
  de estado.
- El PDF compartido se llama `report-131.pdf`; mejor el folio:
  `RPT-2026-0131.pdf`.
- En el teclado de la tablet, tocar «Atrás» en Inicio cierra la app sin aviso.
- Lectores de pantalla: las filas de «Más módulos» se anuncian con comas de más
  («, Analíticas, ») porque los íconos no tienen etiqueta.

### Probado y funcionando

- Logotipo nuevo en login, ícono de la app y spinner de entrar/salir.
- Inicio: saludo, tarjetas y resumen del día; jalar para actualizar.
- Reportes: lista, filtros, detalle y **Compartir PDF** (genera el PDF y abre el
  menú de compartir).
- Agenda: vistas Lista y Semana, «Cómo llegar» y «Crear reporte» visibles.
- Más módulos: índice por grupos, buscador de módulos, lista con total de
  registros, búsqueda dentro del módulo (incluye cliente relacionado), detalle
  con campos, montos, fechas, sí/no, textos largos y registros relacionados.
- Sin errores de la app en el log de Android.

### Falta probar (necesita tu visto bueno o datos de prueba)

- Crear reporte y programar servicio (escriben en **producción**).
- Modo sin internet y Bandeja de salida.
- Cerrar sesión desde Perfil (bloqueado por la anotación 4).
- Tema claro (bloqueado por la anotación 4).
