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
- [ ] Inventario — **prioridad crítica**. El usuario reporta que la pantalla móvil está muy mal. Revisar KPI, filtros, selector de almacén, pestañas, tabla de existencias, historial, previsión, centros, diálogos de entrada/transferencia y OCR.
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

- [ ] Sustituir el layout de siete columnas de existencias por una presentación móvil orientada a tarjetas, conservando el detalle de SKU, cantidad, almacén, unidad y estado.
- [ ] Reorganizar los cinco KPI para pantallas estrechas.
- [ ] Hacer que pestañas y filtros sean desplazables horizontalmente sin reducir demasiado los controles.
- [ ] Reorganizar el selector de centro y las acciones (aprovisionar, transferir, importar EAN, OCR).
- [ ] Revisar por separado las vistas de previsión, historial y centros; no asumir que adaptar la tabla principal resuelve las otras pestañas.
- [ ] Revisar los diálogos de movimiento, transferencia, OCR e importación EAN.

## Registro de revisiones

| Fecha | Pantalla | Resultado | Evidencia / incidencias |
|---|---|---|---|
| 2026-12-26 | Barra lateral | Aceptada por usuario | No reabrir salvo regresión |
| 2026-12-26 | POS | Aceptado por usuario | No reabrir salvo regresión |
| 2026-12-26 | Inventario | Pendiente | Reporte de mala adaptación móvil; auditoría detallada pendiente |
