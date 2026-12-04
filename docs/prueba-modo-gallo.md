# Prueba manual: Modo gallo y Agenda › Mes

Guion para probar en la tablet la anotación 16 (`docs/anotaciones.md`). Todo lo
que se cree lleva el texto **«PRUEBA APP MOVIL – borrar»** para encontrarlo y
borrarlo al final.

## 0. Antes de empezar

- APK con Modo gallo instalado en la tablet (incluye `expo-location` y WebView:
  requiere compilación nueva, no Expo Go).
- Un usuario de prueba con permiso **Recolecciones (ver y editar)** y **Entrega
  de material (ver)**. Ese usuario será el **Chofer**.
- Un **pedido** de un cliente de prueba (por ejemplo, Empresa 1) con al menos una
  partida con cantidad pendiente de entregar.
- Anotar aquí el folio del pedido usado: `__________`.

## 1. Crear la recolección de prueba en el panel

1. Panel → **Recolecciones** (`/admin/recolecciones`) → **Nueva**.
2. Llenar:
   - **Tipo:** Pedidos.
   - **Fecha:** hoy. **Horario:** por ejemplo «9:00–11:00».
   - **Cliente:** el cliente de prueba.
   - **Contacto / Teléfono:** un número propio (para probar «Llamar»).
   - **Dirección:** una dirección real y completa (calle, número, colonia,
     ciudad, estado) para que el mapa la encuentre.
   - **Chofer:** el usuario de prueba.
   - **Notas:** `PRUEBA APP MOVIL – borrar`.
3. **Partidas:** tocar **«Cargar partidas del pedido»**, elegir el pedido y
   revisar que se llenen con las **cantidades pendientes**. Agregar en la
   descripción de una partida `PRUEBA APP MOVIL – borrar` si se quiere marcar.
4. Guardar. Anotar el folio de la recolección: `__________`.
5. En la lista de Recolecciones, usar el **filtro por chofer** y verificar que
   aparece solo lo del chofer de prueba.

## 2. Agenda › Mes (en la tablet)

1. Entrar con el usuario de prueba → **Agenda** → selector **Mes**.
2. Verificar:
   - [ ] Cuadrícula del mes actual, lunes a domingo, con el día de hoy marcado.
   - [ ] Puntos de color en los días con servicios.
   - [ ] Resumen «N servicios en los próximos 30 días · M pendientes».
   - [ ] **‹ ›** cambian de mes; **Hoy** regresa al mes actual.
   - [ ] Al tocar un día aparece abajo la lista de ese día; «Crear reporte»
     abre el asistente con el cliente.
   - [ ] Al salir y volver a Agenda sigue en **Mes** (se recuerda la vista).
3. **Sin internet:** activar modo avión, volver a Agenda › Mes.
   - [ ] El mes ya visto se muestra desde la caché, con aviso de sin conexión.
   - [ ] Un mes nunca visto muestra un aviso claro (no se cae la app).
   - Quitar el modo avión.

## 3. Modo gallo con internet

1. **Más módulos → Recolecciones** → botón **«Modo gallo»**. (Repetir la entrada
   desde **Entrega de material** para comprobar que también está ahí.)
2. Verificar la pantalla:
   - [ ] Pantalla completa, **sin menú lateral**, con botón **Salir**.
   - [ ] Panel izquierdo (~25 %) con la recolección de prueba: folio, cliente,
     dirección, estatus «Programada» y partidas.
   - [ ] Solo aparecen recolecciones de este chofer en programada / en ruta /
     recolectada.
   - [ ] El mapa muestra la ubicación de la tablet (pide permiso de ubicación la
     primera vez) y el marcador del destino.
3. **Navegar:** abre Google Maps o Waze con el destino. Regresar a la app.
4. **Llamar:** abre el marcador con el teléfono del contacto (no hace falta
   llamar).
5. **Iniciar ruta:** el estatus cambia a **«En ruta»** en la app y en el panel.
6. **Ya llegué:** aparece **«¡Llegaste a tu destino!»** con las partidas y
   cantidades que se dejan ahí.
7. **Hacer reporte** → tomar **2 fotos**.
8. Aparece **«Pásale el dispositivo a quien recibe»** → escribir el nombre
   `PRUEBA APP MOVIL – borrar` y firmar.
9. Enviar. Verificar:
   - [ ] La app regresa a Modo gallo y la recolección ya no está en la lista.
   - [ ] En el panel la recolección está **«Entregada»**, con las 2 fotos, la
     firma y el nombre de quien recibe, y la bitácora de estatus.
   - [ ] En **Entrega de material** (`/admin/entrega-material`) se creó un
     reporte **por cada pedido ligado**, con las cantidades pendientes, fotos y
     firma. Anotar folio(s) `REM-`: `__________`.
10. **Salir** regresa a la pantalla normal con menú lateral.

## 4. Modo gallo sin internet (Bandeja)

1. En el panel, crear una **segunda** recolección igual a la del paso 1
   (notas `PRUEBA APP MOVIL – borrar`). Anotar folio: `__________`.
2. En la tablet abrir Modo gallo **con internet** para que la lista se guarde;
   luego activar **modo avión**.
3. Verificar:
   - [ ] La lista sigue visible (última copia guardada).
   - [ ] El mapa sin conexión no deja la pantalla en blanco ni cierra la app
     (puede no cargar el fondo del mapa; los botones siguen funcionando).
4. **Iniciar ruta** → **Ya llegué** → **Hacer reporte** → fotos → nombre y
   firma → enviar.
   - [ ] La app avisa que se guardó en la **Bandeja** y regresa a Modo gallo.
   - [ ] En **Bandeja** aparecen pendientes `start_route` y `deliver`, en ese
     orden.
5. Quitar el modo avión.
   - [ ] La Bandeja envía sola ambas acciones y quedan como enviadas (sin
     duplicados).
   - [ ] En el panel: recolección **«Entregada»** con fotos y firma, y su
     Entrega de material generada **una sola vez**.
6. **Error controlado (opcional):** con otra recolección de prueba, mandar
   `deliver` sin internet, cancelarla en el panel y reconectar.
   - [ ] La Bandeja la marca con error/conflicto y explica el motivo; no se
     reintenta sin fin.

## 5. Borrar los registros de prueba

Hacerlo desde el panel, en este orden (primero lo que depende de la recolección):

1. **Entrega de material** (`/admin/entrega-material`): buscar los `REM-`
   anotados → abrir cada uno → **Eliminar**. Si el reporte ya está firmado y no
   deja borrar, avisar a Dilan para borrarlo por DevOps.
2. **Recolecciones** (`/admin/recolecciones`): filtrar por el chofer de prueba
   o buscar «PRUEBA APP MOVIL – borrar» → eliminar cada recolección anotada
   (se borran también sus partidas, evidencias, firma y bitácora). Si una
   «Entregada» no deja borrarse, avisar a Dilan.
3. Revisar el **pedido** usado: las cantidades entregadas no deben haber cambiado
   (la Entrega de material no toca `quantity_delivered`); si cambiaron,
   anotarlo como hallazgo.
4. En la tablet: **Bandeja** vacía (descartar lo que quede con error) y
   **Salir** de Modo gallo.
5. Anotar el resultado en `docs/anotaciones.md` (anotación 16) y lo que falló
   como hallazgo.
