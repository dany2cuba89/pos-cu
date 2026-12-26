# Auditoría de adaptación móvil

**Proyecto:** Greys / POS-CU  
**Documento vivo:** actualizar las casillas al revisar cada pantalla en móvil real o emulación de 360–430 px.  
**Última actualización:** 2026-12-26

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
| 2026-12-26 | Inventario | Pantalla principal aceptada por el usuario; diálogos revisados en código y adaptados | Transferencia, OCR y EAN ajustados para ancho/alto móvil y controles; falta validación real con teclado y selectores abiertos |\n| 2026-12-26 | Oferta pública | Mejora visual implementada en código | Jerarquía del encabezado refinada, dirección en tipografía secundaria, catálogo y tarjetas más pulidos; falta validación visual en Android |\n| 2026-12-26 | Dashboard | Adaptación inicial de código | KPI y paneles preparados para 360–430 px; falta validación visual real y revisión de desbordamientos en contenido con datos largos |
