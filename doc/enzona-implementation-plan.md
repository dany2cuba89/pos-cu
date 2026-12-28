# Plan de implementación de EnZona en BARYKA

**Estado:** código integrado en `main`, migraciones aplicadas, Edge Functions activas y frontend desplegado en Render. Pendiente configurar credenciales del comercio y validar extremo a extremo con EnZona.  
**Última actualización:** 2026-12-28  
**Alcance:** cobro EnZona desde el POS sin registrar ventas antes de la confirmación del proveedor.

## Estado de esta entrega

**Desplegado:**
- Método EnZona integrado en el diálogo POS, separado del QR manual de EnZona.
- QR/enlace de confirmación generado a partir de la respuesta de Payment API.
- Consulta periódica del estado remoto, cancelación de intentos pendientes y recuperación local del intento al reabrir el POS.
- Edge Functions `enzona-admin` y `enzona-payment` desplegadas y activas.
- Migraciones de configuración y checkout aplicadas en Supabase.
- Persistencia idempotente y finalización transaccional mediante `checkout_sale`.
- Método de pago `enzona` diferenciado en pagos e informes, incluido en el total QR de caja.
- Validación del importe, moneda, UUID y comercio al consultar la operación; validación del estado final devuelto al completar el pago.
- Prueba de configuración que verifica OAuth2 y acceso al recurso de Payment API antes de permitir activar la integración.
- Desactivación de EnZona impide nuevos cobros, pero permite consultar/cancelar los intentos ya creados.
- El QR manual se identifica como «EnZona QR manual» para evitar presentarlo como una pasarela bancaria diferente.

**Pendiente:**
- Introducir Merchant UUID, Consumer Key, Consumer Secret y scope proporcionados por EnZona.
- Probar con el comercio real/sandbox disponible la creación, confirmación, complete y cancelación.
- No se ha hecho ningún cobro real ni de sandbox; sin credenciales no se puede certificar el contrato de la cuenta.
- No existe aún reserva temporal atómica de inventario durante la espera del cliente; se verifica stock antes de iniciar y se revalida al registrar la venta. Si el stock cambia, la operación pagada puede requerir conciliación.
- No existe webhook/proceso programado independiente; los intentos se recuperan al reabrir el POS.
- No se ha implementado conciliación administrativa completa ni reembolsos desde BARYKA.
- GitHub Actions no reportó ejecuciones para los commits finales consultados; el despliegue de Render sí quedó LIVE.

## 1. Objetivo

Integrar EnZona como proveedor de pagos de BARYKA. La configuración pertenece a la empresa (tenant), no a una sucursal. Todas las sucursales comparten la cuenta comercial, pero cada operación conserva su sucursal, caja, cajero y venta de origen.

## 2. Reglas funcionales no negociables

1. Una solicitud EnZona nunca se registra como venta completada antes de que el backend confirme el pago.
2. El navegador nunca recibe ni almacena Consumer Key, Consumer Secret, access tokens ni credenciales de servicio.
3. Una operación EnZona no puede entrar en la cola offline de ventas.
4. El retorno del navegador no constituye prueba de pago. El backend consulta el estado con EnZona y completa la operación cuando corresponda.
5. Cada solicitud tiene un identificador de operación único e idempotente.
6. Reintentos no pueden crear dos pagos ni dos ventas.
7. Pagos pendientes, expirados, cancelados o fallidos no generan ventas ni movimientos de caja/inventario.
8. Si EnZona confirma un pago pero BARYKA no consigue registrar la venta, la operación queda recuperable y conciliable. Nunca se debe pedir al cliente que pague de nuevo sin consultar primero el estado anterior.
9. La cuenta y las credenciales son únicas por empresa; no se duplican por sucursal.
10. Solo el dueño de la empresa y el superadministrador global pueden configurar, probar, activar o desactivar EnZona. Los cajeros pueden iniciar cobros autorizados para su sucursal, pero no gestionar credenciales.

## 3. Arquitectura

### 3.1 Frontend POS

- Añadir EnZona como método de pago explícito, separado del QR manual de EnZona.
- Mostrar importe exacto y sucursal/caja de origen.
- Solicitar al backend la creación de una intención de pago.
- Abrir el enlace de confirmación devuelto por EnZona.
- Mantener el diálogo en estado «Esperando confirmación» y consultar el estado al backend.
- Persistir localmente solo el ID no sensible de la intención para reanudar la consulta si se recarga o reabre el POS.
- Permitir reintentar la consulta sin crear otra intención.
- Permitir cancelar solo si el estado remoto y la API lo permiten.
- Al confirmar, solicitar el cierre idempotente de la intención y registrar el resultado de venta devuelto.
- No invocar checkout_sale mediante useOfflineMutation para EnZona.

### 3.2 Backend Supabase Edge Function

Crear una función específica para cobros EnZona que:

- Valide la sesión operativa BARYKA (app_sessions) o JWT de Supabase Auth.
- Valide usuario activo, tenant, sucursal y roles/membresías.
- Obtenga credenciales desde Vault solo en servidor.
- Obtenga token OAuth2 y llame a Payment API desde servidor.
- Construya el payload con importe, CUP, conceptos, identificador idempotente, URLs de retorno/cancelación y merchant UUID.
- Cree, consulte, complete y cancele pagos.
- No confíe en importes, estados ni IDs de venta enviados por el navegador sin validación.
- No devuelva credenciales, tokens ni cabeceras de autorización.
- Registre respuestas mínimas y sanitizadas para auditoría.

### 3.3 Persistencia

Usar enzona_configurations (una fila por tenant) y enzona_payment_intents (una fila por intento), con tenant, branch, caja de origen, usuario iniciador, merchant operation ID único, clave idempotente, transaction UUID único de EnZona, importe CUP, estado local, confirmation URL, expiración, referencia a la venta final, timestamps y datos de auditoría sanitizados.

La migración debe aplicar RLS y grants restrictivos. El cliente autenticado solo podrá leer intenciones de su ámbito autorizado. Las escrituras y transiciones de estado se harán desde backend privilegiado con validación explícita de sesión y roles.

### 3.4 Registro de venta y caja

- Reutilizar la lógica transaccional existente de checkout_sale para conservar reglas de inventario, descuentos, cupones, propinas, caja y ticket.
- No crear una segunda implementación paralela de venta.
- La finalización debe ser idempotente y vincular la venta al intento EnZona.
- La intención conserva la caja abierta donde se inició el cobro; si esa caja se cierra o cambia antes de finalizar, BARYKA no asigna la venta a otra caja.
- Registrar EnZona con método distinguible. Si el esquema contable/cierre actual no admite un método específico, adaptar los agregados de caja e informes antes de activar la opción.
- Evitar ventas duplicadas ante doble clic, recarga, retorno repetido o reintento de red.

## 4. Estados de la intención

Estados locales propuestos:

- creating: registro local creado y solicitud al proveedor en curso.
- pending: EnZona devolvió identificador y enlace de confirmación.
- confirmed: el proveedor confirma que el cliente autorizó el pago.
- completing: BARYKA solicita completar el pago al proveedor.
- completed: proveedor completó el pago y BARYKA registró exactamente una venta.
- cancelled: cancelación confirmada.
- failed: error terminal confirmado.
- expired: expiración local/remota verificada.
- reconciliation_required: el proveedor cobró/completó, pero BARYKA no pudo cerrar la venta; requiere recuperación sin nuevo cobro.

Las transiciones se validan en servidor y no se permiten retrocesos de estado.

## 5. Flujo de cobro

1. El cajero elige EnZona y confirma el total.
2. El frontend envía al backend los datos mínimos de la venta y una clave idempotente.
3. El backend valida sucursal/caja, precios, importes y configuración activa. No confía ciegamente en el total del navegador.
4. Se crea una intención local antes de llamar al proveedor.
5. El backend solicita el pago a EnZona con CUP y el merchant UUID empresarial.
6. El backend guarda transaction UUID y enlace de confirmación.
7. El cliente completa la autorización en EnZona.
8. El retorno del navegador solo inicia la consulta; no confirma el pago.
9. El backend consulta el estado remoto y, si procede, ejecuta complete en EnZona.
10. Solo tras respuesta válida de pago completado se ejecuta el cierre transaccional de BARYKA.
11. Se registra una única venta, pagos, caja e inventario; se devuelve el sale ID al POS.
12. El POS imprime el ticket y limpia el carrito.

## 6. Reservas, stock y concurrencia

- Una intención pendiente no produce venta ni consume inventario.
- El primer checkout realiza una comprobación previa de existencias y descuenta las reservas QR activas. Esta comprobación no bloquea stock durante los minutos que el cliente permanece en EnZona.
- La salida definitiva vuelve a validar existencias mediante checkout_sale. Si el stock cambia mientras el pago está pendiente y la venta no puede registrarse, la intención pasa a reconciliation_required; no se debe volver a cobrar al cliente.
- Una fase posterior puede incorporar reservas temporales atómicas para reducir esta ventana de concurrencia.
- En esta primera entrega no existe reserva temporal de stock para las intenciones EnZona; se evita consumir inventario antes del pago y se revalida al registrar la venta.
- No duplicar ni interferir con reservas existentes de pedidos QR/mesas.

## 7. Seguridad y credenciales

- Consumer Key y Consumer Secret permanecen en Supabase Vault.
- El token OAuth2 se mantiene exclusivamente en memoria del backend.
- Validar owner/super_admin para administración y acceso operativo para cobros.
- Verificar la transmisión de sesión BARYKA en x-client-info/cabecera de sesión; no asumir autenticación por la sola presencia del header.
- Aplicar CORS limitado a orígenes reales cuando sea compatible con los dominios configurados.
- Redactar secretos, tokens, enlaces privados y datos personales de logs.
- Limitar importe, frecuencia, expiración y número de intentos.
- No habilitar producción hasta completar pruebas con credenciales autorizadas y validación de EnZona.

## 8. Recuperación y conciliación

- Consultar una intención pendiente por ID local.
- Reanudar la consulta desde el POS tras recarga usando el ID local guardado; no se almacena token ni credencial en el navegador.
- Reconsultar EnZona antes de permitir otro cobro para el mismo ticket.
- Recuperar el caso en que EnZona completó el cobro y falló el registro local.
- Listar operaciones pendientes o reconciliation_required para revisión del dueño/superadmin.
- Consultar historial remoto y cruzarlo con operaciones BARYKA cuando los scopes lo permitan.
- No hacer reembolsos automáticos. Las devoluciones se implementarán en fase posterior con permisos y reglas contables explícitas.

## 9. Pruebas y criterios de aceptación

La ejecución de CI y las pruebas de integración con EnZona quedan pendientes de verificar en el PR. No se ha hecho una llamada de cobro real ni sandbox porque todavía no hay credenciales autorizadas.

### Pruebas técnicas

- Token OAuth2 válido e inválido.
- Creación de pago, respuesta incompleta y timeout.
- Confirmación pendiente, confirmada, rechazada, cancelada y expirada.
- Error al completar el pago.
- Error de base de datos después del cobro remoto.
- Doble clic, reintentos, retorno repetido y dos cajeros concurrentes.
- Intento de operar con tenant/sucursal ajenos.
- Usuario admin/cajero intentando configurar credenciales.
- Superadmin global y owner gestionando cuenta empresarial.
- Intento de usar cola offline.
- Compatibilidad con pago mixto: inicialmente EnZona debe ser pago único por el total, salvo que la API y el modelo permitan y se pruebe explícitamente el split.

### Criterios de aceptación funcional

- No existe venta ni salida de inventario antes del pago completado.
- Una operación EnZona completada produce una sola venta y un solo conjunto de movimientos.
- Una operación cancelada/fallida/expirada no produce venta.
- Los reintentos no crean cobros o ventas duplicadas.
- Los importes del POS, proveedor, venta y pago coinciden.
- El pago queda atribuido a sucursal y caja correctas.
- El historial muestra estado y referencia EnZona.
- Los secretos nunca aparecen en frontend, respuestas o logs.
- Se conserva el flujo actual de efectivo, tarjeta, transferencia y EnZona QR manual.

## 10. Fases posteriores

1. Conciliación e historial de pagos EnZona.
2. Reembolsos totales/parciales, sujetos a permisos de la cuenta.
3. Pago de cuentas de mesas desde QR.
4. Cobro de pedidos de la oferta pública.
5. Informes por sucursal, caja, cajero y período.

## 11. Dependencias externas y límites

La documentación pública de SDKs comunitarios describe OAuth2, creación de pagos, enlace confirm, consulta de detalles, completar/cancelar y devoluciones. No sustituye el contrato oficial vigente de EnZona. Antes de producción deben confirmarse con EnZona:

- URL y versión exacta de Payment API para sandbox y producción.
- Scope OAuth2 exacto y permisos habilitados.
- Esquema y campos requeridos de creación de pago.
- Semántica de estados y momento correcto para complete.
- Requisitos de return/cancel URL y posibles callbacks/webhooks.
- Disponibilidad real del sandbox y credenciales de prueba.
- Condiciones y permisos para cancelación y refunds.

Fuentes técnicas de referencia:
- https://api.enzona.net/store/
- https://apisandbox.enzona.net/
- https://pub.dev/documentation/enzona/latest/
- https://github.com/daxslab/enzona-payment-python

**No declarar la integración lista para producción hasta validar el flujo extremo a extremo con EnZona y verificar el despliegue de migración y Edge Function.**
