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
- [ ] Inventario — **en curso**. Adaptación inicial implementada en código: KPI en dos columnas, acciones reorganizadas, filtros y pestañas desplazables, existencias/Kardex/proyecciones en tarjetas y centros en filas compactas. Falta validar visualmente en Android 360–430 px y revisar diálogos, teclado, OCR y posibles desbordamientos.
- [ ] Dashboard.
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
- [ ] Revisar los diálogos de movimiento, transferencia, OCR e importación EAN.

## Registro de revisiones

| Fecha | Pantalla | Resultado | Evidencia / incidencias |
|---|---|---|---|
| 2026-12-26 | Barra lateral | Aceptada por usuario | No reabrir salvo regresión |
| 2026-12-26 | POS | Aceptado por usuario | No reabrir salvo regresión |
| 2026-12-26 | Inventario | Implementación inicial en código; validación pendiente | Tarjetas responsive en stock, Kardex, proyecciones y centros; controles y KPI reorganizados. Falta revisión real en móvil y diálogos |
