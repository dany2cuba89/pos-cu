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
  const receiptFontSize = ({ small: '10px', medium: '11px', large: '12px' } as Record<string, string>)[config.font_size ?? 'small'] ?? '10px';
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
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
      .paper{--receipt-font-size:${receiptFontSize}}
      .receipt{width:72mm;padding:0 2mm;font-size:var(--receipt-font-size);color:#171717}
      .receipt header{padding:0 0 8px;margin:0 0 8px;border-bottom:1px dashed #777}
      .receipt header h1{font-size:1.4em;letter-spacing:.3px}
      .receipt .doc-title{font-size:1.1em;letter-spacing:.8px;margin:8px 0}
      .receipt .meta{font-size:.9em;padding:5px 0}
      .receipt table{font-size:1em;margin:8px 0}
      .receipt th,.receipt td{padding:4px 2px;border-bottom:1px dashed #ccc}
      .receipt .customer{border:0;border-top:1px dashed #aaa;border-bottom:1px dashed #aaa;padding:6px 0;margin:8px 0;font-size:.9em}
      .receipt .totals{max-width:none;margin:8px 0}
      .receipt .grand{font-size:1.4em;border-top:1px solid #111}
      .receipt .payments{font-size:.9em}
      .receipt .footer{font-size:.9em;border-top:1px dashed #777;margin-top:10px;padding-top:8px}
      .invoice{max-width:180mm;color:#17212b;font-size:11px}
      .invoice header{text-align:left;border:0;border-top:6px solid #183b4e;padding:20px 0 18px;margin-bottom:22px;border-bottom:1px solid #d8e0e5;min-height:104px}
      .invoice header img{float:left!important;margin:0 22px 12px 0!important;max-width:112px!important;max-height:82px!important}
      .invoice header h1{font-size:25px;letter-spacing:-.5px;color:#183b4e;text-transform:none;margin:0 0 7px}
      .invoice header>div{font-size:11px;color:#536572;line-height:1.55}
      .invoice .doc-title{text-align:left;font-size:22px;letter-spacing:1.2px;color:#183b4e;margin:22px 0 12px}
      .invoice .meta{border:0;background:#f1f5f7;padding:12px 14px;border-radius:6px;font-size:11px;color:#435563}
      .invoice .meta strong{color:#183b4e;font-size:13px}
      .invoice .customer{background:#f7f9fa;border:1px solid #dce4e8;border-left:4px solid #2d7880;border-radius:5px;padding:14px 16px;margin:18px 0;line-height:1.7;font-size:11px}
      .invoice .customer strong{display:block;color:#183b4e;font-size:14px;margin-bottom:3px}
      .invoice table{margin:20px 0 18px;font-size:11px}
      .invoice th{background:#183b4e;color:#fff;padding:11px 9px;font-size:9px;letter-spacing:.8px;border:0}
      .invoice td{padding:11px 9px;border-bottom:1px solid #e2e8eb}
      .invoice tbody tr:nth-child(even){background:#f7f9fa}
      .invoice small{font-size:10px;color:#667782}
      .invoice .totals{max-width:310px;margin:20px 0 20px auto}
      .invoice .pair{padding:7px 2px;color:#52616b}
      .invoice .grand{font-size:18px;color:#183b4e;border-top:2px solid #183b4e;margin-top:8px;padding-top:12px}
      .invoice .payments{border:1px solid #dce4e8;border-radius:5px;padding:12px 14px;margin-top:20px}
      .invoice .payments>strong{display:block;color:#183b4e;margin-bottom:7px}
      .invoice .footer{text-align:left;border-top:1px solid #dce4e8;color:#52616b;font-size:10px;margin-top:28px;padding-top:12px}
      .invoice .legal{font-size:9px;text-align:left;color:#7a8790;margin-top:12px}
      .print-actions{position:sticky;top:0;z-index:10;display:flex;justify-content:flex-end;gap:10px;padding:12px 16px;background:#183b4e;color:#fff;font:600 14px Arial,sans-serif;box-shadow:0 2px 8px #0002}
      .print-actions button{border:0;border-radius:7px;padding:10px 16px;font:inherit;cursor:pointer}
      .print-actions .save{background:#fff;color:#183b4e}
      .print-actions .close{background:#315466;color:#fff}
      @media print{
        .print-actions{display:none!important}
        html,body{margin:0!important;padding:0!important}
        .paper{margin:0 auto!important}
        .receipt{width:72mm!important;max-width:72mm!important;padding:0 2mm!important}
        .invoice{width:100%!important;max-width:none!important}
        .invoice table,.invoice .customer,.invoice .payments,.invoice .totals{break-inside:avoid}
        img{-webkit-print-color-adjust:exact;print-color-adjust:exact}
      }
      @media print{body{padding:0}.paper{max-width:none}.no-print{display:none}}
      ${invoice ? '@page{size:A4;margin:14mm 15mm}' : '@page{size:80mm auto;margin:0}'}
    </style></head><body><nav class="print-actions no-print" aria-label="Acciones del documento"><button class="save" id="save-pdf" type="button">Guardar como PDF</button><button class="close" id="close-document" type="button">Cerrar</button></nav><main class="paper ${invoice ? 'invoice' : 'receipt'}">
      <header>${config.show_logo !== false && config.logo_url ? `<img src="${escapePrintHtml(config.logo_url)}" alt="" style="max-width:90px;max-height:70px;object-fit:contain;margin:0 auto 8px;display:block">` : ''}<h1>${escapePrintHtml(data.businessName)}</h1>
        <div>${escapePrintHtml(data.branchName ?? '')}</div>
        ${data.address ? `<div>${escapePrintHtml(data.address)}</div>` : ''}
        ${data.phone ? `<div>Tel. ${escapePrintHtml(data.phone)}</div>` : ''}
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
  const isMobileInvoice = invoice && window.matchMedia('(max-width: 767px)').matches;
  const frame = document.createElement('iframe');
  frame.setAttribute('title', invoice ? 'Vista previa de factura comercial' : 'Comprobante de pago');
  frame.style.cssText = 'position:fixed;inset:0;width:100vw;height:100dvh;min-height:100vh;border:0;background:#fff;z-index:2147483647;';
  frame.onload = async () => {
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win) return;
    const images = Array.from(doc.images);
    await Promise.all([
      doc.fonts?.ready ?? Promise.resolve(),
      ...images.map((image) => image.decode?.().catch(() => undefined) ?? Promise.resolve()),
    ]);
    doc.getElementById('save-pdf')?.addEventListener('click', () => {
      // Android Chrome/PWA may ignore print() when it is called on an iframe.
      // Open a real top-level document directly from the tap, then invoke the
      // native print UI there so the user can choose "Save as PDF".
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        // Popup blockers: keep a usable fallback in the visible document.
        win.focus();
        win.print();
        return;
      }

      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();

      let printStarted = false;
      const startNativePrint = async () => {
        if (printStarted || printWindow.closed) return;
        printStarted = true;
        try {
          await printWindow.document.fonts?.ready;
          await Promise.all(Array.from(printWindow.document.images).map((image) =>
            image.decode?.().catch(() => undefined) ?? Promise.resolve()
          ));
        } catch {
          // A failed external logo must not prevent saving the document.
        }
        printWindow.focus();
        printWindow.print();
      };

      // The popup is created synchronously during the tap (so Android does
      // not block it); wait for the standalone page to finish rendering.
      printWindow.addEventListener('load', () => {
        window.setTimeout(() => { void startNativePrint(); }, 150);
      }, { once: true });
      // about:blank + document.write can complete before load listeners fire.
      window.setTimeout(() => {
        if (!printWindow.closed) {
          void startNativePrint();
        }
      }, 900);
    });
    doc.getElementById('close-document')?.addEventListener('click', () => frame.remove());
    win.addEventListener('afterprint', () => {
      if (!isMobileInvoice) frame.remove();
    }, { once: true });
    if (!isMobileInvoice) {
      win.requestAnimationFrame(() => win.requestAnimationFrame(() => {
        win.focus();
        win.print();
      }));
      // Fallback por si el navegador no emite afterprint.
      window.setTimeout(() => frame.remove(), 60000);
    }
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
