/**
 * src/lib/hardware.ts
 * Capa de detección de entorno y acceso al hardware.
 *
 * Exporta:
 * - `isElectron()` → true si corremos dentro de Electron
 * - `hardware` → acceso tipado a window.electron (o null en web)
 *
 * NUNCA uses window.electron directamente en los componentes.
 * Usa siempre el hook `useHardware()` para una experiencia React idiomática.
 */

import type { ElectronBridge } from '@/types/electron.d';
import type { TicketData, AppSettings } from '../../electron/types';

// Re-exportar para conveniencia
export type { TicketData, AppSettings };

// ─── Detección de entorno ─────────────────────────────────────────────────────

/**
 * Retorna true si el código corre dentro de una ventana de Electron.
 * Funciona verificando la existencia de window.electron (expuesto en preload.ts).
 */
export function isElectron(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.electron !== 'undefined' &&
    window.electron !== null
  );
}

/**
 * Acceso directo a la API del bridge. Puede ser null en la versión web.
 * Prefiere usar el hook useHardware() en componentes React.
 */
export const hardware: ElectronBridge | null = isElectron()
  ? (window.electron as ElectronBridge)
  : null;

// ─── Fallbacks para la versión WEB ───────────────────────────────────────────

/**
 * Imprime usando el diálogo de impresión del navegador.
 * Solo se invoca cuando NO estamos en Electron.
 */
function escapePrintHtml(value: unknown): string {
  const entities: Record<string, string> = {
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  };
  return String(value ?? '').replace(/[&<>"']/g, (char) => entities[char] ?? char);
}

function printMoney(value: number): string {
  return `${Number(value || 0).toLocaleString('es-CU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} CUP`;
}

/**
 * Imprime un documento independiente del POS. Nunca captura la pantalla actual:
 * genera un comprobante HTML aislado y aplica formato térmico o A4 según cliente.
 */
export function webPrintFallback(data: TicketData): void {
  const config = data.receiptConfig ?? {};
  const invoice = data.documentType === 'invoice';
  const showCustomer = config.show_customer_info !== false && !!data.customerName;
  const showTaxes = config.show_tax_details !== false;
  const items = data.items.map((item) => `
    <tr>
      <td><strong>${escapePrintHtml(item.name)}</strong><small>${item.quantity} × ${printMoney(item.unitPrice)}</small></td>
      <td class="num">${printMoney(item.total)}</td>
    </tr>`).join('');
  const payments = data.payments.map((payment) => `
    <div class="pair"><span>${escapePrintHtml(payment.method)}</span><strong>${printMoney(payment.amount)}</strong></div>`).join('');
  const customer = showCustomer ? `
    <section class="customer">
      <strong>${escapePrintHtml(data.customerName)}</strong>
      ${data.customerDocument ? `<div>Documento / NIT: ${escapePrintHtml(data.customerDocument)}</div>` : ''}
      ${data.customerAddress ? `<div>Dirección: ${escapePrintHtml(data.customerAddress)}</div>` : ''}
      ${data.customerEmail ? `<div>Correo: ${escapePrintHtml(data.customerEmail)}</div>` : ''}
    </section>` : '';
  const header = escapePrintHtml(config.header_text ?? '').replace(/\r?\n/g, '<br>');
  const footer = escapePrintHtml(config.footer_text?.trim() || '¡Gracias por su compra!');
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8">
    <title>${invoice ? 'Factura comercial' : 'Comprobante de pago'} #${escapePrintHtml(data.ticketNumber)}</title>
    <style>
      *{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#111;margin:0;padding:24px}
      .paper{margin:0 auto;max-width:${invoice ? '190mm' : '72mm'}}
      header{text-align:center;border-bottom:1px solid #222;padding-bottom:12px;margin-bottom:12px}
      h1{font-size:${invoice ? '22px' : '16px'};margin:0 0 6px;text-transform:uppercase}
      .muted{color:#555;line-height:1.5}.doc-title{text-align:center;font-size:${invoice ? '18px' : '13px'};font-weight:700;margin:12px 0}
      .meta{display:flex;justify-content:space-between;gap:10px;border-bottom:1px dashed #999;padding:8px 0}
      .customer{border:1px solid #bbb;padding:10px;margin:12px 0;line-height:1.6}
      table{width:100%;border-collapse:collapse;margin:12px 0}th,td{padding:7px 4px;border-bottom:1px solid #ddd;text-align:left}
      th{font-size:10px;text-transform:uppercase}.num{text-align:right;white-space:nowrap}small{display:block;color:#555;margin-top:3px}
      .totals{margin:12px 0 12px auto;max-width:290px}.pair{display:flex;justify-content:space-between;gap:12px;padding:4px 0}
      .grand{font-size:16px;font-weight:700;border-top:2px solid #111;margin-top:6px;padding-top:8px}
      .payments{border-top:1px dashed #888;padding-top:8px}.footer{text-align:center;white-space:pre-line;border-top:1px dashed #999;margin-top:18px;padding-top:12px;color:#444}
      .legal{font-size:9px;color:#666;text-align:center;margin-top:10px}
      @media print{body{padding:0}.paper{max-width:none}.no-print{display:none}}
      ${invoice ? '@page{size:A4;margin:15mm}' : '@page{size:80mm auto;margin:4mm}'}
    </style></head><body><main class="paper">
      <header>${config.show_logo !== false && config.logo_url ? `<img src="${escapePrintHtml(config.logo_url)}" alt="" style="max-width:90px;max-height:70px;object-fit:contain;margin:0 auto 8px;display:block">` : ''}<h1>${escapePrintHtml(data.businessName)}</h1>
        <div>${escapePrintHtml(data.branchName ?? '')}</div>
        <div class="muted">${header}</div>
      </header>
      <div class="doc-title">${invoice ? 'FACTURA COMERCIAL' : 'COMPROBANTE DE PAGO'}</div>
      <div class="meta"><strong>No. ${escapePrintHtml(data.ticketNumber)}</strong><span>${escapePrintHtml(new Date(data.date ?? Date.now()).toLocaleString('es-CU'))}</span></div>
      ${customer}
      <table><thead><tr><th>Descripción</th><th class="num">Importe</th></tr></thead><tbody>${items}</tbody></table>
      <section class="totals">
        <div class="pair"><span>Subtotal</span><span>${printMoney(data.subtotal)}</span></div>
        ${data.discountTotal > 0 ? `<div class="pair"><span>Descuento</span><span>-${printMoney(data.discountTotal)}</span></div>` : ''}
        ${showTaxes && data.taxTotal > 0 ? `<div class="pair"><span>Impuestos</span><span>${printMoney(data.taxTotal)}</span></div>` : ''}
        ${data.tipAmount > 0 ? `<div class="pair"><span>Propina</span><span>${printMoney(data.tipAmount)}</span></div>` : ''}
        <div class="pair grand"><span>TOTAL</span><span>${printMoney(data.total)}</span></div>
      </section>
      <section class="payments"><strong>Forma de pago</strong>${payments}</section>
      <footer class="footer">${footer}</footer>
      ${invoice ? '<div class="legal">Documento comercial generado por BARYKA. No constituye comprobante fiscal electrónico ni acredita validación tributaria.</div>' : ''}
    </main></body></html>`;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;border:0;background:#fff;z-index:2147483647;';
  frame.onload = () => {
    frame.contentWindow?.addEventListener('afterprint', () => frame.remove(), { once: true });
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    // Fallback por si el navegador no emite afterprint.
    window.setTimeout(() => frame.remove(), 60000);
  };
  document.body.appendChild(frame);
  frame.srcdoc = html;
}

/**
 * No-op para la gaveta en versión web.
 */
export function webDrawerFallback(): void {
  console.info('[Hardware] Gaveta de dinero no disponible en versión web (terminal física requerida).');
}

/**
 * No-op para el escáner en versión web.
 * Retorna una función de cleanup vacía para compatibilidad.
 */
export function webBarcodeListenerFallback(
  _callback: (code: string) => void
): () => void {
  console.info('[Hardware] Escáner de barras via IPC no disponible en versión web. El escáner HID puede funcionar a través de eventos de teclado nativos.');
  return () => {}; // cleanup vacío
}
