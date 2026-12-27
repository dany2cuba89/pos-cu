import type { TicketData } from '../../electron/types';

const PAGE_A4 = { width: 595.28, height: 841.89 };
const PAGE_RECEIPT = { width: 226.77 };

function pdfText(value: unknown): string {
  const source = String(value ?? '');
  const cp1252: Record<string, number> = {
    '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86,
    '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c,
    'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95,
    '–': 0x96, '—': 0x97, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c,
    'ž': 0x9e, 'Ÿ': 0x9f,
  };
  return Array.from(source).map((char) => {
    const code = cp1252[char] ?? char.codePointAt(0)!;
    const byte = code <= 255 ? code : 63;
    if (byte === 40 || byte === 41 || byte === 92) return `\\${String.fromCharCode(byte)}`;
    if (byte < 32 || byte > 126) return `\\${byte.toString(8).padStart(3, '0')}`;
    return String.fromCharCode(byte);
  }).join('');
}

function money(value: number): string {
  return `${Number(value || 0).toLocaleString('es-CU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\\u00a0CUP`;
}

type PdfLogo = { hex: string; width: number; height: number };

async function loadPdfLogo(url?: string): Promise<PdfLogo | null> {
  if (!url) return null;
  try {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 600 / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(image, 0, 0, width, height);
    const base64 = canvas.toDataURL('image/jpeg', 0.86).split(',')[1];
    const binary = atob(base64);
    let hex = '';
    for (let i = 0; i < binary.length; i += 1) hex += binary.charCodeAt(i).toString(16).padStart(2, '0');
    return { hex, width, height };
  } catch {
    // A remote image without CORS permission must not prevent receipt download.
    return null;
  }
}

function wrap(value: string, max: number): string[] {
  const words = value.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > max && line) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

export async function createTicketPdf(data: TicketData): Promise<Blob> {
  const logo = data.receiptConfig?.show_logo !== false
    ? await loadPdfLogo(data.receiptConfig?.logo_url)
    : null;
  const invoice = data.documentType === 'invoice';
  const receiptBodyHeight = data.items.reduce((total, item) => total + wrap(item.name, 30).length * 10 + 28, 0);
  const page = invoice
    ? PAGE_A4
    : { width: PAGE_RECEIPT.width, height: Math.max(420, 300 + receiptBodyHeight + (logo ? 70 : 0)) };
  const margin = invoice ? 44 : 13;
  const usable = page.width - margin * 2;
  const pages: string[][] = [[]];
  let commands = pages[0];
  let y = page.height - (invoice ? 54 : 24);
  const receiptScale = ({ small: 1, medium: 1.1, large: 1.2 } as Record<string, number>)[data.receiptConfig?.font_size ?? 'small'] ?? 1;
  const text = (value: unknown, x: number, top: number, size = 9, bold = false) => {
    const renderedSize = invoice ? size : size * receiptScale;
    commands.push(`BT /${bold ? 'F2' : 'F1'} ${renderedSize.toFixed(2)} Tf 1 0 0 1 ${x.toFixed(2)} ${(page.height - top).toFixed(2)} Tm (${pdfText(value)}) Tj ET`);
  };
  const line = (x1: number, top1: number, x2: number, top2: number, width = 0.6) => {
    commands.push(`${width} w ${x1.toFixed(2)} ${(page.height-top1).toFixed(2)} m ${x2.toFixed(2)} ${(page.height-top2).toFixed(2)} l S`);
  };
  const paragraph = (value: string, x: number, size: number, maxChars: number, leading = size + 4) => {
    for (const row of wrap(value, maxChars)) { text(row, x, y, size); y -= invoice ? leading : leading * receiptScale; }
  };

  const drawLogo = () => {
    if (!logo) return;
    const maxWidth = invoice ? 92 : 76;
    const maxHeight = invoice ? 58 : 52;
    const scale = Math.min(maxWidth / logo.width, maxHeight / logo.height);
    const width = logo.width * scale;
    const height = logo.height * scale;
    const x = (page.width - width) / 2;
    commands.push(`q ${width.toFixed(2)} 0 0 ${height.toFixed(2)} ${x.toFixed(2)} ${(page.height - y - height).toFixed(2)} cm /Im1 Do Q`);
    y -= height + 8;
  };
  const startInvoiceContinuation = () => {
    pages.push([]);
    commands = pages[pages.length - 1];
    y = page.height - 48;
    text(data.businessName, margin, y, 15, true); y -= 20;
    text('FACTURA COMERCIAL · CONTINUACIÓN', margin, y, 10, true); y -= 22;
    commands.push('0.09 0.23 0.31 rg');
    commands.push(`${margin} ${(page.height-y-18).toFixed(2)} ${usable} 18 re f`);
    commands.push('1 1 1 rg');
    text('DESCRIPCIÓN', margin + 8, y - 12, 8, true);
    text('IMPORTE', page.width - margin - 78, y - 12, 8, true);
    commands.push('0 0 0 rg');
    y -= 29;
  };

  if (invoice) {
    drawLogo();
    commands.push('0.09 0.23 0.31 rg');
    commands.push(`0 ${(page.height - 13).toFixed(2)} ${page.width} 13 re f`);
    commands.push('0 0 0 rg');
    text(data.businessName, margin, y, 22, true); y -= 20;
    text(data.branchName ?? '', margin, y, 10); y -= 14;
    if (data.address) { text(data.address, margin, y, 9); y -= 12; }
    if (data.phone) { text(`Tel. ${data.phone}`, margin, y, 9); y -= 12; }
    if (data.receiptConfig?.header_text) { paragraph(data.receiptConfig.header_text, margin, 8, 90, 11); }
    y -= 12;
    commands.push('0.09 0.23 0.31 rg');
    text('FACTURA COMERCIAL', margin, y, 19, true); y -= 22;
    commands.push('0 0 0 rg');
    text(`No. ${data.ticketNumber}`, margin, y, 10, true);
    text(new Date(data.date ?? Date.now()).toLocaleString('es-CU'), page.width - margin - 145, y, 9);
    y -= 20;
    if (data.receiptConfig?.show_customer_info !== false && data.customerName) {
      commands.push('0.95 0.97 0.98 rg');
      commands.push(`${margin} ${(page.height-y-54).toFixed(2)} ${usable} 54 re f`);
      commands.push('0 0 0 rg');
      text(data.customerName, margin + 10, y - 15, 11, true);
      if (data.customerDocument) text(`Documento / NIT: ${data.customerDocument}`, margin + 10, y - 29, 8);
      if (data.customerAddress) text(`Dirección: ${data.customerAddress}`, margin + 10, y - 41, 8);
      if (data.customerEmail) text(`Correo: ${data.customerEmail}`, margin + 10, y - 51, 8);
      y -= 66;
    }
    commands.push('0.09 0.23 0.31 rg');
    commands.push(`${margin} ${(page.height-y-18).toFixed(2)} ${usable} 18 re f`);
    commands.push('1 1 1 rg');
    text('DESCRIPCIÓN', margin + 8, y - 12, 8, true);
    text('IMPORTE', page.width - margin - 78, y - 12, 8, true);
    commands.push('0 0 0 rg'); y -= 29;
    for (const item of data.items) {
      if (y < 105) startInvoiceContinuation();
      const nameLines = wrap(item.name, 55);
      nameLines.forEach((part, index) => { text(part, margin + 7, y - index * 11, 9, index === 0); });
      text(`${item.quantity} x ${money(item.unitPrice)}`, margin + 7, y - nameLines.length * 11, 7);
      text(money(item.total), page.width - margin - 78, y, 8);
      y -= Math.max(29, nameLines.length * 11 + 17);
      line(margin, y + 5, page.width - margin, y + 5, 0.35);
    }
  } else {
    drawLogo();
    text(data.businessName, margin, y, 14, true); y -= 16;
    if (data.branchName) { text(data.branchName, margin, y, 8); y -= 11; }
    if (data.address) { paragraph(data.address, margin, 7, 32, 9); }
    if (data.phone) { text(`Tel. ${data.phone}`, margin, y, 7); y -= 10; }
    if (data.receiptConfig?.header_text) paragraph(data.receiptConfig.header_text, margin, 7, 32, 9);
    y -= 6;
    text('COMPROBANTE DE PAGO', margin, y, 9, true); y -= 13;
    text(`No. ${data.ticketNumber}`, margin, y, 7, true); y -= 10;
    text(new Date(data.date ?? Date.now()).toLocaleString('es-CU'), margin, y, 7); y -= 13;
    if (data.receiptConfig?.show_customer_info !== false && data.customerName) {
      paragraph(data.customerName, margin, 7, 32, 9);
      if (data.customerDocument) paragraph(`Documento: ${data.customerDocument}`, margin, 6, 34, 8);
      if (data.customerAddress) paragraph(`Dirección: ${data.customerAddress}`, margin, 6, 34, 8);
      if (data.customerEmail) paragraph(data.customerEmail, margin, 6, 34, 8);
      y -= 3;
    }
    line(margin, y, page.width - margin, y); y -= 12;
    for (const item of data.items) {
      for (const part of wrap(item.name, 31)) { text(part, margin, y, 7, true); y -= 9; }
      text(`${item.quantity} x ${money(item.unitPrice)}`, margin, y, 6);
      text(money(item.total), page.width - margin - 76, y, 6); y -= 13;
    }
  }

  if (invoice && y < 190) startInvoiceContinuation();
  y -= 8;
  line(margin, y, page.width - margin, y, 0.8); y -= 14;
  const totals = [
    ['Subtotal', money(data.subtotal)],
    ...(data.discountTotal > 0 ? [['Descuento', `-${money(data.discountTotal)}`]] : []),
    ...(data.receiptConfig?.show_tax_details !== false && data.taxTotal > 0 ? [['Impuestos', money(data.taxTotal)]] : []),
    ...(data.tipAmount > 0 ? [['Propina', money(data.tipAmount)]] : []),
  ];
  for (const [label, value] of totals) {
    text(label, margin, y, invoice ? 9 : 7);
    text(value, page.width - margin - (invoice ? 125 : 91), y, invoice ? 9 : 7);
    y -= invoice ? 14 : 11;
  }
  text('TOTAL', margin, y, invoice ? 14 : 10, true);
  text(money(data.total), page.width - margin - (invoice ? 125 : 91), y, invoice ? 14 : 10, true);
  y -= invoice ? 25 : 19;
  if (data.payments.length) {
    text('Forma de pago', margin, y, invoice ? 9 : 7, true); y -= 12;
    for (const payment of data.payments) {
      text(payment.method, margin, y, invoice ? 8 : 7);
      text(money(payment.amount), page.width - margin - (invoice ? 125 : 91), y, invoice ? 8 : 7);
      y -= invoice ? 12 : 10;
    }
  }
  if (data.receiptConfig?.footer_text || !invoice) {
    y -= 8;
    paragraph(data.receiptConfig?.footer_text?.trim() || 'Gracias por su compra', margin, invoice ? 8 : 7, invoice ? 90 : 32, 10);
  }
  if (invoice) {
    y -= 8;
    text('Documento comercial BARYKA. No constituye comprobante fiscal electrónico.', margin, y, 7);
  }

  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  const logoObjectId = logo ? objects.length + 1 : null;
  if (logo) {
    const imageStream = logo.hex + '>';
    objects.push(`<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${imageStream.length} >>\\nstream\\n${imageStream}\\nendstream`);
  }
  const firstPageId = objects.length + 1;
  const firstContentId = firstPageId + pages.length;
  const pageIds = pages.map((_, index) => firstPageId + index);
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  pages.forEach((pageCommands, index) => {
    const xObjectResource = logoObjectId ? ` /XObject << /Im1 ${logoObjectId} 0 R >>` : '';
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width.toFixed(2)} ${page.height.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xObjectResource} >> /Contents ${firstContentId + index} 0 R >>`);
  });
  pages.forEach((pageCommands) => {
    const stream = pageCommands.join('\\n');
    objects.push(`<< /Length ${new TextEncoder().encode(stream).length} >>\\nstream\\n${stream}\\nendstream`);
  });
  let pdf = '%PDF-1.4\\n%âãÏÓ\\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(new TextEncoder().encode(pdf).length);
    pdf += `${i + 1} 0 obj\\n${objects[i]}\\nendobj\\n`;
  }
  const xref = new TextEncoder().encode(pdf).length;
  pdf += `xref\\n0 ${objects.length + 1}\\n0000000000 65535 f \\n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, '0')} 00000 n \\n`;
  pdf += `trailer\\n<< /Size ${objects.length + 1} /Root 1 0 R >>\\nstartxref\\n${xref}\\n%%EOF`;
  return new Blob([new TextEncoder().encode(pdf)], { type: 'application/pdf' });
}
