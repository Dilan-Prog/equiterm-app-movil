# Anotaciones del sistema

Observaciones de Dilan al usar la app en dispositivos reales. Cada anotación lleva
qué pasa, dónde, y una posible solución. Estado: **Pendiente**, **En curso** o
**Resuelta** (con el commit que la resolvió).

---

## 1. El teclado tapa los campos del login

- **Estado:** **Terminado** (3 dic 2026). Componente reutilizable `src/components/KeyboardAvoider.tsx`: escucha `keyboardWillShow/WillHide` (iOS, con la duración del teclado) y `keyboardDidShow/DidHide` (Android, 250 ms) y anima el espacio inferior con `Easing.inOut(Easing.ease)`; después desplaza el formulario para que el botón «Iniciar sesión» (o el campo enfocado) quede sobre el teclado. Aplicado en Login, Configurar servidor, Nuevo reporte y Programar servicio.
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

- **Estado:** **Terminado** (3 dic 2026) — Perfil → Apariencia → «Tamaño de la app» (50–180 %, pasos de 5 %, rápidos 75/100/110/125/150, vista previa y «Restablecer 100 %», guardado en `equiterm.uiScale`). Toda la librería `src/ui` escala con el factor de `useTheme()`: `Text` (variantes, `size` y `lineHeight` sueltos), `Icon`, `Avatar`, `Spinner`, `Skeleton`, botones, campos, chips, filas, encabezados, barra de pestañas, menú lateral, hojas, selectores y diálogos; áreas táctiles con `touch()` (nunca menos de 40 dp). Como `Text`/`Icon` escalan su `size` por dentro, los `size={n}` sueltos de las pantallas ya escalan (Perfil se ajustó para no escalar dos veces). Alturas fijas → `minHeight`, y `flexWrap`/`numberOfLines` (botones y títulos a 2 renglones, `DataGrid` a 1 columna y horas a 4 columnas desde 150 %, mes del calendario en su renglón desde 135 %, diálogos con scroll). Pendiente: estilos propios de algunas pantallas fuera de `src/ui` (medidas en `StyleSheet`) siguen fijos.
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

- **Estado:** **Terminado** (3 dic 2026) — botón sol/luna de un toque en Inicio, en el encabezado de Perfil y en el menú lateral de tablet (junto al estado de conexión), selector Sistema/Claro/Oscuro en Perfil → Apariencia, fundido de 220 ms, barra de estado animada y `muted` del tema claro ajustado a AA. `expo-system-ui` instalado y configurado (plugin, `userInterfaceStyle: "automatic"` en raíz y `android`, `backgroundColor`); en tiempo de ejecución `useSystemUiSync()` (montado en `ToastProvider`) cambia el fondo de la ventana con `SystemUI.setBackgroundColorAsync` y en Android fija el modo noche nativo con `Appearance.setColorScheme` (`'auto'` con «Sistema»). Colores fijos revisados en `src/ui` (avatar, insignia, botón de peligro, interruptor → tokens del tema); el menú lateral oscuro sigue siendo intencional. Requiere APK nuevo (módulo nativo).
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

- **Estado:** **Terminado** (3 dic 2026). Causa real: en las pestañas JS de Expo Router SDK 58, `href: null` marca la pestaña como `hidden` y `useVisibleTabsWithRedirect` redirige al instante a Inicio cualquier pestaña oculta que recibe el foco (por eso «no hacía nada»). `perfil.tsx` y `usuarios.tsx` se movieron de `app/(app)/(tabs)/` a `app/(app)/` como pantallas del Stack (misma URL `/perfil` y `/usuarios`); Perfil en teléfono tiene botón de regresar y al confirmar «Cerrar sesión» se cierra el diálogo antes para que se vea el spinner «Cerrando sesión…».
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

- **Estado:** **Terminado** (3 dic 2026). El API (`GET /reportes`) ahora manda `meta.counts` por estatus (respetando la búsqueda) y acepta `?status=`; los chips usan esos totales y el filtro se aplica en el servidor con paginación (prueba `MobileReportCountsTest`, documentado en `docs/api-movil.md` del backend). Requiere subir el backend; con un servidor viejo se usa el conteo local como antes.
- **Qué pasa:** Inicio dice «131 reportes», pero en Reportes el chip «Todos»
  marca **20** y «Completado 0» aunque la lista muestra reportes «Firmado».
- **Causa probable:** los contadores se calculan solo con la primera página
  cargada (20) en vez del total del servidor.
- **Solución propuesta:** que la API regrese los totales por estado y los chips
  usen esos números.

### 6. La hora se corta en la vista «Semana» de Agenda

- **Estado:** **Terminado** (3 dic 2026). La tarjeta de servicio de la Agenda (`src/features/agenda/AgendaServiceCard.tsx`) muestra la hora en dos renglones fijos («11:00» / «a. m.») en una columna de 64 que no corta números. El mismo arreglo se aplicó a `ServiceCard` de `src/ui` (columna de 64 escalada, hora y «a. m.» en renglones separados, etiqueta accesible con la hora completa).
- **Qué pasa:** en Agenda → Semana, la hora se parte en tres renglones
  («11:0 / 0 a. / m.»). En la vista «Lista» se ve bien.
- **Solución propuesta:** dar más ancho a la columna de la hora o mostrarla en
  dos renglones fijos («11:00» / «a.m.»), sin cortar números.

### 7. «Más módulos»: monto principal sin etiqueta y estados sin color

- **Estado:** **Terminado** (3 dic 2026). El backend manda `amount_label`/`amount_type` en el resumen (tomados del campo declarado: «Saldo», «Existencia» como cantidad); los chips se colorean por palabra clave (pagado/activo/disponible verde, pendiente/parcial/borrador ámbar, cancelado/vencido/agotado rojo, en proceso/enviado azul) y las fechas a medianoche exacta se muestran sin hora.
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

- **Estado:** **Terminado** (3 dic 2026). Inicio tiene fondo fijo bajo la barra de estado; el PDF compartido se llama con el folio (`RPT-2026-0131.pdf`); «Atrás» en Inicio pide un segundo toque para salir, y en Programar servicio y Configurar servidor pide confirmar si hay cambios. Lectores de pantalla: `Icon` sin `accessibilityLabel` ahora es decorativo (`accessible={false}`, `importantForAccessibility="no-hide-descendants"`, `accessibilityElementsHidden`), así que los glifos ya no aparecen como comas en filas y botones de «Más módulos» ni del resto de la app; `ListRow` sin nodo a la derecha se anuncia con «título, subtítulo».
- Al hacer scroll en Inicio, el contenido pasa por debajo de la barra de estado
  (hora, señal, batería) y se encima el texto; poner fondo a la zona de la barra
  de estado.
- El PDF compartido se llama `report-131.pdf`; mejor el folio:
  `RPT-2026-0131.pdf`.
- Tocar el botón «Atrás» de Android en Inicio cierra la app sin aviso.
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

### 9. «Ver PDF» no abre en Android — **grave**

- **Estado:** **Terminado** (3 dic 2026). En Android «Ver PDF» abre el PDF guardado con el visor de PDF del sistema mediante `File.preview()` de expo-file-system (intent `ACTION_VIEW` con URI `content://` de su FileProvider; sin paquetes nuevos). Si no hay app de PDF se muestra `pdf.tsx` con «Intentar abrir de nuevo» y «Compartir o guardar». iOS sigue con el WebView. Sirve para el PDF oficial y el provisional de la bandeja (ambos pasan por `openPdfViewer`).
- **Qué pasa:** al tocar «Ver PDF» en el detalle de un reporte (con o sin
  internet) o «Ver PDF» en un reporte pendiente de la Bandeja, la pantalla se
  queda con el spinner girando para siempre. «Compartir PDF» sí funciona.
- **Causa:** `app/(app)/pdf.tsx` muestra el PDF dentro de un `WebView`; en
  iOS funciona, pero el WebView de Android **no sabe mostrar PDFs**.
- **Solución propuesta:** en Android abrir el PDF con el visor del sistema
  (intent `ACTION_VIEW` con `expo-intent-launcher` y una URI de contenido) o
  dibujarlo con un visor (p. ej. pdf.js dentro del WebView); dejar un botón
  «Abrir con…» y un aviso si no hay app de PDF. Mantener el WebView en iOS.

### 10. Perfil tampoco abre en tablet (menú lateral)

- **Estado:** **Terminado** (3 dic 2026) — misma corrección que la anotación 4: Perfil y Usuarios ya son pantallas del Stack, el menú lateral (`go('perfil')`) las abre sin redirigir a Inicio.
- **Qué pasa:** en horizontal (menú lateral), tocar el usuario «DG» abajo del
  menú no abre Perfil. Ni en teléfono ni en tablet se puede llegar a Perfil, así
  que **no hay forma de cerrar sesión** ni de cambiar el tema.

### 11. Menú lateral cortado en horizontal

- **Estado:** **Terminado** (3 dic 2026). El layout de tablet fija el alto del menú lateral al alto medido de la pantalla; dentro de `SideMenu` el logotipo y la lista hacen scroll (`flex: 1`, `minHeight: 0`) y el pie (conexión + sol/luna + usuario) queda fijo abajo sin encimarse; si la pantalla es tan baja que el pie no deja sitio para la lista (horizontal con tamaño grande) todo el menú hace scroll. El ancho escala con el tamaño de la app sin pasar del 36 % de la ventana y las etiquetas usan hasta 2 renglones.
- **Qué pasa:** con la tablet en horizontal, «Más módulos» y «Usuarios y roles»
  quedan tapados por la fila «Conectado · equitermindustries.com.mx» y el
  usuario; el menú no hace scroll.
- **Solución propuesta:** que la lista del menú haga scroll y que el estado de
  conexión y el usuario queden fijos abajo sin encimarse.

### 12. El selector de cliente se esconde detrás del teclado

- **Estado:** **Terminado** (3 dic 2026). Las hojas inferiores (`src/features/agenda/form/Sheet.tsx`) ya no usan `Modal` (en Android edge-to-edge el `Modal` es otra ventana: el teclado no la reacomoda y no recibe sus eventos): son una capa sobre la pantalla con `KeyboardAvoider`, suben con ease-in-out y se encogen al espacio libre; «Atrás» las cierra. Lo mismo para la `Sheet` de `src/ui` (selectores de fecha/hora/opciones con buscador de los formularios, acciones de registros): en Android se dibuja en una capa raíz (`Portal`, montado en `ToastProvider`) para cubrir la pantalla aunque se declare dentro de un `ScrollView`; en iOS sigue en `Modal` + `KeyboardAvoidingView`. `Screen` también evita el teclado con `KeyboardAvoider` (cuerpo y pie suben, el campo enfocado se desplaza a la vista); Configurar servidor ya no necesita su envoltorio propio.
- **Qué pasa:** en «Programar servicio» → Cliente, al escribir en «Buscar
  cliente» la hoja con los resultados baja y queda **detrás del teclado**; hay
  que cerrar el teclado para ver y elegir el cliente.
- **Solución propuesta:** la misma de la anotación 1 (subir con animación
  ease-in-out) aplicada también a las hojas inferiores (bottom sheets).

### 13. «Crear reporte» desde la Agenda no trae el cliente

- **Estado:** **Terminado** (3 dic 2026). La Agenda manda cliente (nombre del catálogo + id), dirección, tipo de servicio e id del servicio; el asistente los precarga (también si ya estaba abierto), muestra «Reporte del servicio programado · …» y liga el reporte con `servicio_id`.
- **Qué pasa:** en un servicio programado (Empresa 1), «Crear reporte» abre el
  asistente en el paso Cliente vacío; hay que buscar el cliente otra vez.
- **Solución propuesta:** pasar el servicio al asistente y llenar cliente,
  dirección, tipo de servicio y técnico; ligar el reporte al servicio.

### 14. Textos a corregir

- **Estado:** **Terminado** (3 dic 2026). «Created by» → «Creado por» (y otras etiquetas del detalle en español); Programar servicio dice «Se enviará al servidor; si no hay internet, se guarda en el teléfono…»; Nuevo reporte se cierra directo si no se capturó nada (o si no cambió lo precargado de la Agenda).
- En el detalle del reporte hay una sección **«Created by»** en inglés →
  «Creado por».
- En «Programar servicio» dice «Se guardará en el teléfono y se enviará cuando
  el servidor permita programar servicios desde la app», pero el servidor **ya**
  lo permite (el servicio se envió al momento) → «Se enviará al servidor; si no
  hay internet, se guarda en el teléfono».
- Al cerrar «Nuevo reporte» sin haber capturado nada pregunta «¿Descartar este
  reporte?»; si está vacío debería cerrarse directo.

### Probado y funcionando (segunda vuelta)

- **Programar servicio** (cliente del catálogo, tipo, fecha, hora, técnico,
  dirección automática, notas): se envió al instante y aparece en Agenda →
  Semana el viernes 4 a las 9:00 a.m.
- **Reporte sin internet** (modo avión): banner «Sin conexión», asistente de 5
  pasos completo, foto con la cámara (pide permiso), firma con el dedo,
  «Guardar reporte» → queda **Pendiente** en la Bandeja.
- **Envío automático al reconectar:** al quitar el modo avión se envió solo
  (283 KB con 1 foto) y apareció como **RPT-2026-0132** con foto y firma.
- Tablet en horizontal: cambia al diseño con menú lateral.

### Registros de prueba creados en producción (borrar desde el panel)

- Servicio técnico: **Empresa 1**, viernes 4 dic 2026, 9:00 a.m., Revisión
  general, técnico Arturo Perez Velasco, notas «PRUEBA APP MOVIL - borrar».
- Reporte **RPT-2026-0132**: cliente «Empresa 1hTlaquiltenango, Morelos»,
  equipo Caldera «PRUEBAyAPP-MOVIL», hallazgos «PRUEBA APP MOVIL sin internet -
  borrar». (Las letras «h» y «y» de más se colaron porque el teclado tapaba los
  campos al capturar por comando; ver anotación 1.)

### No se pudo probar

- Cerrar sesión, tema claro y Usuarios y roles (bloqueados por las anotaciones
  4 y 10).
- «Cómo llegar» (abre la app de mapas) y «Elegir de la galería».


---

## 15. Plan: todos los módulos completos en la app y funcionando sin internet

- **Estado:** **Terminado** (3 dic 2026). Los 55 módulos se pueden consultar, crear, editar y ejecutar sus acciones desde la app (backend `58d60c43`, app `a25acbe`). Probado en tablet contra producción: alta, edición en línea y sin internet (Bandeja con reenvío automático al reconectar), eliminación y recorrido de lista + detalle de los 55 módulos sin errores. Backend: 247 pruebas móviles y prueba de humo de los 55 módulos en verde. Corregido en la prueba: cierre inesperado al abrir Categorías/Marcas (estatus booleano) y regreso falso al login tras un 401 sin token. Plan ajustado con las reglas de la bóveda; diferencias confirmadas con Dilan.
- **Qué se necesita:** que los ~60 módulos del panel web se puedan **usar** desde
  la app (consultar, dar de alta, editar y, donde aplique, eliminar o cambiar de
  estado), no solo consultar, y que la mayoría funcionen **sin internet**.

### Decisiones de Dilan (3 dic 2026)

| Grupo | Módulos | Sin internet |
|---|---|---|
| **Servicio** | Servicios Técnicos, Reportes de Servicio, Calendario de Servicios, Monitoreo de Clientes | ✅ Completo (consulta + altas/cambios en cola) |
| **Ventas y CRM** | Clientes, Cotizaciones, Negocios, Pipelines, Pedidos, Listado de Productos, Bandeja de Leads, Carritos Abandonados, Calculadora de Alberca | ✅ Completo |
| **Operación** | Proveedores, Órdenes de Compra, Entrega de Material, Planeación de Químicos, Inventario, Proyectos, Listas de Materiales, Órdenes de Producción, Recolecciones, Traspasos de Almacén, Conteos Físicos, Órdenes (tienda), Envíos, Paqueterías | ✅ Completo |
| **Finanzas** | Cuentas por Cobrar, Cuentas por Pagar, Pagos | ✅ Completo |
| **Administración** | Automatizaciones, Auditoría Sistema (solo lectura siempre) | ✅ Completo |
| **Solo con internet** (sin internet: ver lo último guardado, sin crear ni editar) | WhatsApp; **Marketing externo**: Email Marketing, Google Ads, Conversiones a Google, Rastreo de Anuncios; **Cálculos del servidor**: Dashboard, Estadísticas, Analíticas, MRP, Embudo de Venta; **Usuarios y Roles**; **Tienda y sitio web**: Productos, Categorías, Marcas, Colecciones, Galería, Menú, Inicio-Secciones, Páginas de Servicio, Blog, Métodos de Pago, Reglas de Envío | 🌐 Solo con internet |
| **Configuración sensible** | Credenciales, Configuración, Configuración ERP, SEO Global, DevOps | 🌐 Completos con internet, **solo administradores**, valores secretos ocultos hasta pedirlos |

### Cómo se construye (arquitectura)

1. **Motor genérico de formularios (backend).** Cada módulo declara en
   `config/mobile_modules/` además de `list`/`detail` un bloque `form`
   (campos, tipos, catálogos, validación) y `actions` (crear, editar, eliminar,
   cambiar estado). Endpoints nuevos en `routes/api/mobile.php`:
   - `GET /modulos/{m}/esquema` (formulario y catálogos para la app),
   - `POST /modulos/{m}`, `PUT /modulos/{m}/{id}`, `DELETE /modulos/{m}/{id}`,
     `POST /modulos/{m}/{id}/acciones/{accion}`,
   - `GET /modulos/{m}/sync?desde=` (cambios desde la última sincronización,
     para tener los datos sin internet).
   Permisos `create`/`edit`/`delete` del panel, `Idempotency-Key` en toda
   escritura y `updated_at` para detectar conflictos.
2. **Reglas de negocio = las del panel.** Las altas y cambios no guardan el
   modelo "a mano": llaman a los mismos servicios/validaciones del panel
   (folios, movimientos de inventario, aplicación de pagos, totales de
   cotización, etc.) mediante un **adaptador por módulo** cuando el módulo tiene
   lógica propia.
3. **Formularios genéricos (app).** Un renderizador arma la pantalla de alta y
   edición a partir del esquema (texto, número, dinero, fecha, selector de
   catálogo, sí/no, partidas/renglones, fotos, firma).
4. **Datos sin internet (app).** Base local (SQLite, `expo-sqlite`) con los
   registros y catálogos de cada módulo, sincronizada en segundo plano.
   - Altas y cambios sin internet van a la **Bandeja de salida** (la que ya
     existe), con ID temporal y folio provisional; al reconectar se envían en
     orden y se cambia al folio oficial.
   - **Conflictos:** si el registro cambió en el servidor mientras tanto, la app
     avisa y deja elegir (mantener lo mío / lo del servidor).
   - Módulos 🌐: sin internet se ven los datos guardados y los botones de crear
     o editar muestran «Necesitas internet para esto».
5. **Pruebas:** pruebas de Laravel por módulo (alta, edición, permisos,
   idempotencia, conflicto), `tsc` en la app, y recorrido en la tablet con y sin
   internet.

### Reglas reales por módulo (leídas de la bóveda de Obsidian, 3 dic 2026)

Fuente: `Boveda mapeo/Equiterm-industries/07-Modulos-Negocio` y `04-Modelos-Base-Datos`.
Resumen en la bóveda: `13-App-Movil/03-Plan-Offline-por-Modulo.md`.

Leyenda:
- **✅ offline:** se guarda en la Bandeja y se envía tal cual.
- **🔄 offline + validación:** se guarda en la Bandeja; el servidor revalida al sincronizar (estado, saldo, versión) y, si ya no aplica, la app muestra el conflicto.
- **🌐 solo con internet.**

| Módulo | ✅ / 🔄 sin internet | 🌐 solo con internet | Ojo |
|---|---|---|---|
| Servicios Técnicos | 🔄 programar, editar, cambiar estado (manda el estado esperado) | — | Solo se edita en `draft`/`scheduled`; folio `SVC-` del servidor |
| Reportes de Servicio | ✅ alta completa (ya funciona) | — | Si luego se agrega editar o firmar: 🔄 y rechazar si ya está `signed` |
| Calendario | 🔄 reprogramar (manda fecha y hora originales) | — | 422 si está `completed`/`cancelled` |
| Monitoreo | 🔄 registros de lectura o dosis | Programas, partidas y equipos | Falta columna de idempotencia en registros |
| Clientes | 🔄 alta y edición de datos básicos (id local) | Acceso al portal, contraseñas, CFDI, borrar | `/clientes` trae RFC: cifrar la base local |
| Planeación de Químicos | ✅ proyección (gana el último valor) | — | — |
| Entrega de Material | 🔄 alta completa con firma | — | Falta idempotencia; folio `REM-` no atómico |
| Cotizaciones | 🔄 alta y edición de borrador; marcar enviada o rechazada | Enviar por correo, aceptar (crea el pedido), PDF | Precios y tipo de cambio se recalculan en el servidor |
| Pedidos | 🔄 registrar entrega (descuenta stock); cambiar estado | Generar CxC | **No se crean a mano**: nacen al aceptar la cotización |
| Negocios | 🔄 alta, edición, mover de etapa (con `occurred_at`) | Acciones masivas, borrar | `register_customer` puede duplicar clientes |
| Pipelines | — | Todo (es configuración) | En el teléfono solo lectura en caché |
| Embudo de Venta | 🔄 mover etapa, reasignar | Mensajes, chat nuevo, configuración | — |
| Bandeja de Leads | 🔄 alta, nota, tarea, editar contacto, asignar, etapa | WhatsApp, correo, agregar como cliente, convertir | — |
| Listado de Productos | ✅ lectura en caché; vistas personales | — | **No mostrar `cost`** |
| Carritos Abandonados | ✅ descartar | — | — |
| Calculadora de Alberca | 🔄 vincular a cotización | — | — |
| Proveedores | ✅ alta y edición; 🔄 borrar y proveedor principal | — | — |
| Órdenes de Compra | 🔄 borrador en `pending` | Aceptar (mete inventario), generar CxP | Folio `PO-` sin bloqueo |
| Inventario | 🔄 movimiento manual (manda el delta y no deja saldo negativo); ✅ ubicaciones | Edición masiva de stock | Solo cantidades enteras |
| Traspasos | ✅ borrador; 🔄 recibir, cancelar | Enviar (`ship`, valida saldo) | — |
| Conteos Físicos | 🔄 capturar líneas (ideal en almacén sin señal) | Crear (toma la foto del stock), cerrar, ajustar | — |
| Proyectos | ✅ alta, edición, estado; 🔄 fases (formulario completo) | — | `syncPhases` recrea las fases |
| Listas de Materiales | 🔄 alta y edición | Activar, borrar | Los ciclos solo se validan en el servidor |
| MRP | — | Todo | Ya estaba en «Cálculos del servidor» |
| Órdenes de Producción | 🔄 borrador | Liberar, consumir, terminar, cancelar | Mueven inventario y reservas |
| Recolecciones | ✅ alta y edición; 🔄 fotos → firma → estatus, en ese orden | — | Módulo de campo por excelencia |
| Envíos | 🔄 alta y cambio de estatus (solo hacia adelante) | Borrar | Al marcar `entregado`, la tienda manda correo al cliente |
| Paqueterías | ✅ alta y edición | Borrar | — |
| Órdenes (tienda) | 🔄 cambio de estatus (rechaza si cambió) | — | Dispara correos al cliente |
| Cuentas por Cobrar y por Pagar | 🔄 alta manual, edición, generar desde pedido u OC, cancelar, borrar | — | Decisión de Dilan: todo sin internet |
| Pagos | 🔄 registrar con comprobante, aplicar a documentos, conciliar, cancelar, borrar | — | Conflicto visible si el saldo cambió. Un pago no se edita: se cancela y se registra otro |
| Automatizaciones | — | Encender o apagar, ver ejecuciones | Activar manda correos y WhatsApp reales |
| Auditoría | — | Lectura | **No guardarla en el teléfono** (datos personales) |
| Tienda y sitio web | — | Productos, marcas, reglas de envío y menús completos; categorías y colecciones sin editor de bloques; páginas de servicio (información, galería, reseñas) | Editores en vivo y de bloques solo en el panel web |
| Métodos de pago | — | Solo lectura, o edición con confirmación | Datos bancarios y Mercado Pago en vivo |
| Marketing externo | — | Consulta; reintentar una conversión con confirmación | Enviar campañas solo en el panel web |
| Configuración sensible | — | Las cinco completas, solo administradores | Secretos ocultos; DevOps con confirmación y respaldo |
| WhatsApp | — | Estado de la sesión, reconectar, probar conexión | El QR no se puede escanear con el mismo teléfono |

**No existen en el panel:** Blog y SEO global (solo tablas sin pantalla). No se
construyen.

### Decisiones finales de Dilan sobre las diferencias (3 dic 2026)

1. **Finanzas: todo sin internet.**
   - También aplicar pagos a facturas, conciliar, cancelar y generar CxC/CxP desde pedido u OC se guardan en la Bandeja.
   - Al sincronizar, el servidor revalida saldo, estado y moneda con `FinanceService`.
   - Si algo ya no cuadra (por ejemplo, la factura ya se pagó desde el panel), la operación no se aplica y la app muestra el conflicto con los saldos actuales para decidir.
2. **Automatizaciones: consultar y encender.** Se ven los flujos, las ejecuciones y la bitácora, y se encienden o apagan con internet. El editor se queda en el panel web.
3. **Configuración sensible: las cinco completas, con internet y solo para administradores** (Credenciales, Configuración e Integraciones, Configuración ERP, SEO y DevOps). Candados que se mantienen:
   - Se quitan de la lista prohibida de la API móvil solo para el rol administrador.
   - Los secretos nunca se devuelven: solo se ve si hay valor y se pueden reemplazar.
   - **DevOps** conserva las protecciones del panel:
     - una sola sentencia;
     - confirmación explícita y respaldo automático antes de cualquier escritura;
     - tope de 500 filas;
     - todo queda en bitácora.
   - La app además pide confirmar la sentencia con un diálogo que la muestra completa.
   - SEO global no tiene pantalla en el panel: se construye solo si existe algo que editar.
4. **Usuarios y Roles:** en la fase 3 se corrigen R-01, R-08 y W-01 en el backend y después se abre la edición en la app.

### Lo que el backend necesita antes de abrir escrituras (va en la fase 0)

- **Llave de idempotencia para cualquier escritura de la app.**
  - Hoy solo existe en reportes y servicios.
  - Se hace con un middleware y una tabla de respuestas guardadas: un reintento devuelve lo mismo y no duplica.
- **Folios con reintento.** Casi todos se calculan con `max()+1` sin bloqueo (PO, PRY, REQ, PRD, TRA, CNT, REC, COT, NEG, REM). Hay que reintentar cuando chocan.
- **`occurred_at`:** la hora real en que se hizo la acción en el teléfono. Hoy el servidor usa la hora en que llega (etapas de negocio, primer contacto de un lead, etc.).
- **Control de versión con `updated_at`** en formularios que reemplazan todo:
  - fases de proyecto;
  - partidas de recolección, BOM, cotización y traspaso.
- **Inventario sin saldos negativos** en las escrituras de la app: hoy solo `ship` de traspasos y el consumo de producción lo validan.
- **Permisos:**
  - escrituras con `módulo,acción` + `view`;
  - correr `permissions:sync` para los 13 módulos del ERP, que hoy no aparecen en Roles;
  - un 403 en la Bandeja es error definitivo, no se reintenta.
- **Respuestas sin datos sensibles:**
  - sin `cost` de productos;
  - sin RFC/CURP/NSS de usuarios;
  - auditoría solo en línea.
- **Caducidad y revocación de tokens** (W-01): lo dejamos anotado para la fase 3.

### Fases (para trabajar con varios agentes en paralelo)

| Fase | Qué | Agentes | Archivos (sin choques) |
|---|---|---|---|
| **0. Base** | Motor de formularios + endpoints + sync + idempotencia genérica, `occurred_at`, versión `updated_at` y reintento de folios (backend) · Renderizador de formularios + base SQLite + extensión de la Bandeja (app) | 2 en paralelo | backend: `app/Services/Mobile/*`, `routes/api/mobile.php` · app: `src/features/modulos/*`, `src/lib/*` |
| **1. Correcciones graves** | Anotaciones 4/10 (Perfil y cerrar sesión), 9 (Ver PDF en Android) | 1, en paralelo con la fase 0 | `app/(app)/(tabs)/*`, `app/(app)/_layout.tsx`, `app/(app)/pdf.tsx` |
| **2. Módulos por grupo** | Configuración `form`/`actions` + adaptadores + pruebas de cada grupo | 5 en paralelo: Servicio, Ventas/CRM, Operación, Finanzas+Administración, Tienda+Marketing | un archivo `config/mobile_modules/<grupo>.php`, `app/Services/Mobile/Adapters/<Grupo>/` y `tests/Feature/Mobile/Modules/<Grupo>Test.php` por agente |
| **3. Solo con internet y configuración** | Usuarios/Roles, WhatsApp, cálculos del servidor, configuración sensible (solo admin, secretos ocultos) | 2 en paralelo | archivos propios por grupo |
| **4. Resto de anotaciones** | 1, 2, 3, 5–8, 11–14 (teclado animado, zoom, tema claro, contadores, textos…) | 2–3 en paralelo | por pantalla |
| **5. Verificación** | Pruebas completas, APK nuevo, recorrido en tablet con y sin internet, actualizar este documento | 1 | — |

- Cada fase termina con pruebas en verde, commit en español y push
  (`main-equiterm` + `main-dev` en backend, `main` en la app).
- Riesgo principal: módulos con lógica compleja (inventario, pagos, producción,
  cotizaciones con partidas) requieren adaptador propio; se revisan con Dilan
  antes de habilitar la escritura sin internet si hay dudas de reglas de negocio.

---

## 16. Vista de 30 días en Agenda y Modo gallo para repartidores

- **Estado:** **Terminado** (4 dic 2026). Backend: `GET /api/mobile/v1/modo-gallo/entregas` y acciones `pickups.start_route` / `pickups.deliver` en el motor de formularios (desplegado). App: vista «Mes» en Agenda (cuadrícula de 30 días, se recuerda la vista elegida) y Modo gallo (lista al 25 % + mapa OpenStreetMap, Navegar/Waze, «Ya llegué», reporte con foto + firma en dos columnas en horizontal). Probado en la tablet contra producción con REC-2026-0001: quedó Entregada y regresó a Modo gallo. Corregido además: al girar la tablet a vertical (cámara) ya no se reinicia la navegación ni se pierde el reporte. Guion de prueba manual: `docs/prueba-modo-gallo.md`.
- **Dónde:**
  - **A) Agenda** (pestaña Agenda), junto a la vista «Semana».
  - **B) Modo gallo:** botón en los módulos **Entrega de material** y
    **Recolecciones** de «Más módulos». Backend: `ModoGalloController`,
    `config/mobile_forms/operacion.php` (`pickups`), `PickupStatus`.
- **Qué pasa:**
  - En Agenda solo se ven los próximos días (lista o semana); no hay forma de
    ver el mes completo ni cuántos servicios vienen.
  - Los repartidores no tienen una pantalla pensada para la calle: tienen que
    abrir la recolección en «Más módulos», buscar la dirección aparte, tomar
    fotos, pedir firma y después capturar la Entrega de material a mano en el
    panel.
- **Solución:**

### A) Agenda: vista «Mes» (30 días)

- Selector **Semana | Mes** en Agenda; la vista elegida se recuerda en el
  dispositivo (`useAgendaViewPref`).
- Cuadrícula mensual (lunes a domingo) con **puntos de color por servicio**
  (color según estado), el día de hoy marcado y los días de otro mes atenuados.
- Flechas **‹ ›** para cambiar de mes y botón **«Hoy»** para regresar.
- Al tocar un día, abajo aparece la **lista de servicios de ese día** (con
  «Crear reporte» como en la vista Semana).
- Resumen arriba: **«N servicios en los próximos 30 días · M pendientes»**.
- **Sin internet:** cada mes consultado se guarda en caché (por mes); sin señal
  se muestra lo último guardado con el aviso de «sin conexión».

### B) Modo gallo (repartidores)

#### Decisiones de Dilan (4 dic 2026)

| Tema | Decisión |
|---|---|
| ¿Qué es una «ruta»? | Las **Recolecciones** ya existentes. Se asignan en el panel con el campo **Chofer** |
| ¿Qué ve el repartidor? | Sus recolecciones como Chofer en estatus **programada**, **en_ruta** o **recolectada** |
| Mapa y navegación | Mapa propio (WebView + Leaflet + OpenStreetMap, **sin costo**) y botón **Navegar** que abre Google Maps o Waze |
| ¿Cómo se marca la llegada? | Botón **«Ya llegué»** (sin geocerca) |
| ¿Qué se entrega? | Las **partidas definidas desde el inicio de la ruta** (las de la recolección) |
| Calendario | Agenda en **cuadrícula de mes** (parte A) |
| Panel web | Filtro por **chofer** en Recolecciones y botón **«Cargar partidas del pedido»** con las cantidades pendientes |

#### Flujo paso a paso

1. En el panel, oficina crea la recolección, elige el **Chofer** y carga las
   partidas (con «Cargar partidas del pedido» se traen las cantidades
   pendientes de cada pedido).
2. En la app, el repartidor entra a **Entrega de material** o **Recolecciones**
   y toca **«Modo gallo»**.
3. Se abre en **pantalla completa, sin menú lateral**, con botón **Salir**.
4. **Panel izquierdo (~25 %):** sus entregas
   (`GET /api/mobile/v1/modo-gallo/entregas`), ordenadas por fecha y horario;
   cada una con folio, cliente o proveedor, dirección, estatus y partidas.
5. **Mapa (resto de la pantalla):** su ubicación (`expo-location`) y el destino
   (la dirección se geocodifica con el sistema del dispositivo).
6. Botones: **Navegar** (Google Maps / Waze), **Llamar** (teléfono del
   contacto), **Iniciar ruta** (acción `start_route`: pasa a «En ruta»).
7. Al llegar, toca **«Ya llegué»** → modal **«¡Llegaste a tu destino!»** con lo
   que se deja ahí (partidas y cantidades) y botón **«Hacer reporte»**.
8. Toma **una o más fotos** de lo entregado.
9. Pantalla **«Pásale el dispositivo a quien recibe»**.
10. Quien recibe escribe su **nombre** y **firma**.
11. Se manda la acción **`deliver`** (fotos, firma y nombre) **por la Bandeja**:
    funciona sin internet y se envía sola al reconectar.
12. En el servidor: la recolección pasa a **«Entregada»**, se guardan las
    evidencias y la firma, y **por cada pedido ligado** se genera
    automáticamente el **reporte de Entrega de material** con las cantidades
    pendientes.
13. La app regresa a **Modo gallo** y la entrega sale de la lista.

- **Reglas:** `start_route` y `deliver` solo para el chofer asignado o un
  administrador; permiso `pickups,edit`; `start_route` visible en
  programada/recolectada y `deliver` en programada/en_ruta/recolectada.
  Transición nueva `recolectada → en_ruta` (sale a entregar lo recolectado).
- **Pendiente de verificar:** filtro por chofer y «Cargar partidas del pedido»
  en el panel; recorrido completo en tablet con y sin internet
  (`docs/prueba-modo-gallo.md`).
