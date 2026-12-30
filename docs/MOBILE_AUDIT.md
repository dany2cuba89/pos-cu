# Auditoría de adaptación móvil

**Proyecto:** Greys / POS-CU  
**Documento vivo:** actualizar las casillas al revisar cada pantalla en móvil real o emulación de 360–430 px.  
**Última actualización:** 2026-12-30

## Criterios de aceptación

- [ ] Sin desbordamiento horizontal de la página.
- [ ] Contenido principal legible sin zoom; tipografía y controles táctiles adecuados.
- [ ] Formularios y diálogos utilizables con teclado móvil abierto.
- [ ] Tablas convertidas en tarjetas/listas o con desplazamiento horizontal intencional y usable.
- [ ] Filtros, pestañas y acciones principales accesibles sin apilar controles de forma caótica.
- [ ] Estados de carga, vacío, error y confirmación revisados.
- [ ] Navegación atrás/adelante y scroll restaurado correctamente.
- [ ] Verificada en Android de 360–430 px; comprobar también tablet y escritorio para evitar regresiones.

## Estado general

- [x] Barra lateral — revisada y aceptada por el usuario.
- [x] Punto de venta (POS) — revisado y aceptado por el usuario.
- [ ] Inventario — **en curso**. La pantalla principal quedó adaptada y el usuario la considera bastante bien. Revisión adicional de diálogos: transferencia entre almacenes con ancho adaptable, altura limitada al viewport dinámico y controles a ancho completo; OCR con contenedor móvil y tabla desplazable; importación EAN reorganizada en tarjetas, controles apilables y pie de acciones vertical. Falta validar visualmente en Android 360–430 px, especialmente con teclado abierto y selectores desplegados.
- [ ] Dashboard — **en curso**. Primera adaptación de código: tarjetas KPI con valores flexibles, contenedores con `min-width: 0`, paneles sin desbordamiento y espaciado/tipografía compactos en 360–430 px. Falta inspección visual en Android y revisión de estados reales.
- [ ] Mesas y detalle de mesa.
- [ ] Panel de camarero.
- [ ] Panel de mensajero.
- [ ] Productos.
- [ ] Categorías.
- [ ] Recetas.
- [ ] Catálogo.
- [ ] Precios por canal.
- [ ] Caja.
- [ ] Ventas.
- [ ] Producción.
- [ ] KDS / cocina.
- [ ] Pedidos digitales.
- [ ] WhatsApp.
- [ ] Delivery.
- [ ] Sucursales.
- [ ] Empleados.
- [ ] Turnos.
- [ ] Informes.
- [ ] Clientes.
- [ ] Proveedores.
- [ ] Gastos.
- [ ] Configuración (incluidas todas sus pestañas).
- [ ] Agente IA.
- [ ] Onboarding y autenticación.
- [ ] Oferta pública del punto de venta.
- [ ] Menú QR de mesas.

## Inventario — primera inspección de código

- [x] Implementar tarjetas de stock en móvil conservando producto, cantidad, ubicación, unidad y estado; SKU secundario y sparkline quedan fuera de la vista compacta.
- [x] Reorganizar los KPI en dos columnas y dar ancho completo a transferencia rápida.
- [x] Hacer que pestañas y filtros se desplacen horizontalmente.
- [x] Reorganizar selector de centro y acciones de inventario para pantallas estrechas.
- [x] Adaptar las vistas de proyecciones, Kardex y centros a tarjetas/filas compactas.
- [ ] Validar visualmente todas las vistas anteriores en Android 360–430 px y tablet.
- [x] Revisar el código de los diálogos de transferencia, OCR e importación EAN; aplicar correcciones responsive iniciales.\n- [ ] Validar transferencia, OCR e importación EAN en Android 360–430 px con teclado abierto, selector desplegado y contenido largo.\n- [ ] Revisar los diálogos de movimientos de entrada/salida/ajuste desde la pantalla principal.

## Registro de revisiones

| Fecha | Pantalla | Resultado | Evidencia / incidencias |
|---|---|---|---|
| 2026-12-26 | Barra lateral | Aceptada por usuario | No reabrir salvo regresión |
| 2026-12-26 | POS | Aceptado por usuario | No reabrir salvo regresión |
| 2026-12-26 | Inventario | Pantalla principal aceptada por el usuario; diálogos revisados en código y adaptados | Transferencia, OCR y EAN ajustados para ancho/alto móvil y controles; falta validación real con teclado y selectores abiertos |
| 2026-12-26 | Oferta pública | Mejora visual implementada en código | Jerarquía del encabezado refinada, dirección en tipografía secundaria, catálogo y tarjetas más pulidos; falta validación visual en Android |
| 2026-12-26 | Dashboard | Adaptación inicial de código | KPI y paneles preparados para 360–430 px; falta validación visual real y revisión de desbordamientos en contenido con datos largos |


## Segunda ronda — incidencias reportadas por el usuario (2026-12-30)

### Cambios aplicados en código; pendientes de validación visual en Android

- [x] Título de pestaña del navegador: ahora se actualiza según la ruta activa y conserva la marca BARYKA.
- [x] Navegación móvil de la barra lateral: al pulsar un elemento se navega explícitamente a su ruta y después se cierra el panel. Validar especialmente Domicilios (`/delivery`) y Mensajeros (`/courier`), que antes abrían POS incorrectamente.
- [x] Configuración: retirada la sección Apariencia, que no se utiliza.
- [x] Recibo: sustituido el campo URL del logo por carga de imagen JPG/PNG/WebP (máximo 5 MB) al bucket Supabase `product-images`, bajo carpeta del tenant. El enlace público se conserva en `receipt_config.logo_url`.
- [x] Inventario: retirado el acceso heredado «Cargar Factura (AI)» y eliminado su componente y el código fuente de la Edge Function `process-invoice` (no figuraba desplegada en el proyecto).
- [x] Inventario: eliminado el botón redundante de transferencia del encabezado; se conserva la acción principal «Transferir ahora» en la tarjeta de transferencia rápida.
- [x] Kardex: traducidos tipos de movimiento y referencias frecuentes (`sale` → «Venta», `sale_return` → «Devolución», `stock_count` → «Conteo físico»).
- [x] Reportes: retirado el texto explicativo de margen solicitado y la nota redundante debajo de la tabla de auditoría.
- [x] Reportes: tarjetas/tablas con contención de ancho y selector de período con salto de línea para pantallas estrechas.
- [x] Turnos: calendario semanal adaptable de 2/3/4/7 columnas según ancho, controles y navegación de semana con ajuste de línea.
- [x] Diálogos: añadido un ajuste común de ancho, altura dinámica y desplazamiento vertical en móvil.

### Pendiente de revisión y corrección específica

- [ ] Confirmar en móvil que Domicilios y Mensajeros abren sus páginas y no POS; probar todos los elementos del menú, no sólo esos dos.
- [ ] Caja: pulir los diálogos de ingreso, egreso y cierre; comprobar teclado, botones y scroll.
- [ ] Clientes: pulir modal de alta/edición.
- [ ] Productos: revisar y pulir todos los modales.
- [ ] Inventario: revisar modales de entrada, salida, ajuste, conteo y transferencia; comprobar que no queda ningún acceso duplicado.
- [x] Proveedores: acciones principales apiladas en móvil y pestañas con ajuste de línea; modal con ajuste global responsive. Pendiente validación visual.
- [x] Empleados: tabla contenida en desplazamiento horizontal intencional y cabecera adaptable; modal con ajuste global responsive. Pendiente validación visual.
- [ ] Turnos: revisar estados de tarjetas, botones y modal en 360–430 px; la adaptación de código no equivale a validación visual.
- [ ] Reportes: probar con datos reales el scroll horizontal de rendimiento por sucursal, canales, medios de pago, ventas por empleado, gastos por categoría y ventas anuladas; corregir cualquier contenedor que siga bloqueando el desplazamiento.
- [ ] Reportes: contener el bloque de descuentos/devoluciones y traducir todos los valores/eventos operativos que aún aparezcan en inglés.
- [ ] Reportes: revisar en móvil la tabla de auditoría y confirmar que sólo queda el registro de eventos, sin texto accesorio.
- [ ] Configuración: probar la carga y persistencia real del logo, incluida su visualización en recibos/PDF y permisos por tenant.
- [ ] Probar los modales con teclado móvil abierto, selectores desplegados y contenido largo.
- [ ] Ejecutar build, lint y pruebas; revisar regresiones en escritorio/tablet.

### Registro de esta ronda

| Fecha | Área | Resultado | Validación |
|---|---|---|---|
| 2026-12-30 | Navegación móvil | Navegación explícita por ruta implementada | Pendiente de prueba en dispositivo |
| 2026-12-30 | Título de pestaña | Título dinámico por página implementado | Pendiente de prueba |
| 2026-12-30 | Inventario | Acceso OCR heredado retirado; transferencia redundante retirada; Kardex localizado | Pendiente de prueba |
| 2026-12-30 | Configuración / recibo | Apariencia retirada; logo por carga a Supabase implementado | Pendiente de prueba end-to-end |
| 2026-12-30 | Reportes | Textos redundantes retirados; contención responsive inicial | Pendiente de prueba con tablas largas |
| 2026-12-30 | Turnos / diálogos | Ajustes responsive iniciales | Pendiente de prueba en Android |


## Ronda 3 — consistencia UX móvil

- [x] Centralizar primitivas responsive compartidas para acciones de página, diálogos, rangos de fecha y tablas desplazables en `src/index.css`.
- [x] Proveedores: acciones compactas en dos columnas en móvil; conservar el formulario de proveedor existente.
- [x] Orden de compra: diálogo limitado al viewport, con scroll interno y campos reorganizados para pantallas estrechas.
- [x] Reportes: selector de fechas contenido en el ancho disponible.
- [x] Reportes: tablas con ancho mínimo y contenedor de scroll horizontal; tarjetas de medios de pago y ventas por empleado con `min-w-0`.
- [ ] Validación visual manual en Android/iOS (360–430 px), incluidos selector de fecha nativo, scroll táctil de tablas y teclado virtual dentro del modal.
- [ ] Revisar los demás módulos para migrar gradualmente sus controles a estas primitivas compartidas; esta ronda establece la base, no certifica que todas las páginas ya estén migradas.
