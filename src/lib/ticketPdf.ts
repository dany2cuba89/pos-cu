import type { TicketData } from "../../electron/types";

const A4 = { width: 595.28, height: 841.89 };
const RECEIPT_WIDTH = 226.77;
const CUBA_TIME_ZONE = "America/Havana";

function pdfText(value: unknown): string {
  const cp1252: Record<string, number> = {
    "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86,
    "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c,
    "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95,
    "–": 0x96, "—": 0x97, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c,
    "ž": 0x9e, "Ÿ": 0x9f,
  };
  return Array.from(String(value ?? "")).map((char) => {
    const code = cp1252[char] ?? char.codePointAt(0)!;
    const byte = code <= 255 ? code : 63;
    if (byte === 40 || byte === 41 || byte === 92) return `\\${String.fromCharCode(byte)}`;
    if (byte < 32 || byte > 126) return `\\${byte.toString(8).padStart(3, "0")}`;
    return String.fromCharCode(byte);
  }).join("");
}

function money(value: number): string {
  const amount = new Intl.NumberFormat("es-CU", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(value) || 0);
  return `${amount}\\u00a0CUP`;
}

function formatCubaDate(value: string | Date): string {
  return new Intl.DateTimeFormat("es-CU", {
    dateStyle: "short", timeStyle: "short", timeZone: CUBA_TIME_ZONE,
  }).format(new Date(value));
}

function wrap(value: string, max: number): string[] {
  const words = String(value ?? "").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > max && line) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function logoImageObject(image?: HTMLImageElement | null) {
  if (!image || !image.complete || !image.naturalWidth || !image.naturalHeight) return null;
  try {
    const maxWidth = 480;
    const maxHeight = 300;
    const scale = Math.min(1, maxWidth / image.naturalWidth, maxHeight / image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    const binary = atob(base64);
    let hex = "";
    for (let i = 0; i < binary.length; i += 1) hex += binary.charCodeAt(i).toString(16).padStart(2, "0");
    return { width: canvas.width, height: canvas.height, hex };
  } catch (error) {
    // A remote logo without CORS permission must not block the PDF download.
    console.warn("[BARYKA] No se pudo incrustar el logo en el PDF:", error);
    return null;
  }
}

export function createTicketPdf(data: TicketData, logoElement?: HTMLImageElement | null): Blob {
  const invoice = data.documentType === "invoice";
  const config = data.receiptConfig ?? {};
  const showCustomer = config.show_customer_info !== false && !!data.customerName;
  const showTaxes = config.show_tax_details !== false;
  const showLogo = config.show_logo !== false && !!config.logo_url;
  const logo = showLogo ? logoImageObject(logoElement) : null;
  const page = invoice
    ? { width: A4.width, height: A4.height }
    : { width: RECEIPT_WIDTH, height: Math.max(390, 300 + data.items.reduce((total, item) => total + wrap(item.name, 31).length * 9 + 22, 0) * ({ small: 1, medium: 1.1, large: 1.2 } as Record<string, number>)[config.font_size ?? "small"] + wrap(config.header_text ?? "", 32).length * 12 + wrap(config.footer_text ?? "", 32).length * 12) };
  const margin = invoice ? 44 : 13;
  const pages: string[][] = [[]];
  let commands = pages[0];
  let y = page.height - (invoice ? 48 : 22);
  const fontScale = invoice ? 1 : ({ small: 1, medium: 1.1, large: 1.2 } as Record<string, number>)[config.font_size ?? "small"] ?? 1;
  const text = (value: unknown, x: number, top: number, size = 9, bold = false) => {
    const actualSize = size * fontScale;
    commands.push(`BT /${bold ? "F2" : "F1"} ${actualSize.toFixed(2)} Tf 1 0 0 1 ${x.toFixed(2)} ${(page.height - top).toFixed(2)} Tm (${pdfText(value)}) Tj ET`);
  };
  const line = (x1: number, top1: number, x2: number, top2: number, width = 0.6) => {
    commands.push(`${width} w ${x1.toFixed(2)} ${(page.height - top1).toFixed(2)} m ${x2.toFixed(2)} ${(page.height - top2).toFixed(2)} l S`);
  };
  const paragraph = (value: string, x: number, size: number, maxChars: number, leading = size + 4) => {
    for (const row of wrap(value, maxChars)) {
      ensureSpace(leading + 4);
      text(row, x, y, size);
      y -= leading * fontScale;
    }
  };
  const drawLogo = (x: number, top: number, maxWidth: number, maxHeight: number) => {
    if (!logo) return 0;
    const scale = Math.min(maxWidth / logo.width, maxHeight / logo.height);
    const width = logo.width * scale;
    const height = logo.height * scale;
    const bottom = page.height - top - height;
    commands.push(`q ${width.toFixed(2)} 0 0 ${height.toFixed(2)} ${x.toFixed(2)} ${bottom.toFixed(2)} cm /Im1 Do Q`);
    return width;
  };
  const newPage = () => {
    commands = [];
    pages.push(commands);
    y = page.height - 48;
    commands.push("0.09 0.23 0.31 rg");
    text(data.businessName, margin, y, 12, true);
    y -= 17;
    text("FACTURA COMERCIAL · CONTINUACIÓN", margin, y, 8, true);
    y -= 12;
    commands.push("0 0 0 rg");
    line(margin, y, page.width - margin, y, 0.8);
    y -= 18;
    commands.push("0.09 0.23 0.31 rg");
    commands.push(`${margin} ${(page.height - y - 18).toFixed(2)} ${page.width - margin * 2} 18 re f`);
    commands.push("1 1 1 rg");
    text("DESCRIPCIÓN", margin + 8, y - 12, 8, true);
    text("IMPORTE", page.width - margin - 78, y - 12, 8, true);
    commands.push("0 0 0 rg");
    y -= 25;
  };
  function ensureSpace(required: number) {
    if (invoice && y - required < 42) newPage();
  }

  if (invoice) {
    commands.push("0.09 0.23 0.31 rg");
    commands.push(`0 ${(page.height - 13).toFixed(2)} ${page.width} 13 re f`);
    commands.push("0 0 0 rg");
    const logoWidth = drawLogo(margin, y - 4, 88, 58);
    const titleX = margin + (logoWidth ? 102 : 0);
    text(data.businessName, titleX, y, 21, true); y -= 20;
    text(data.branchName ?? "", titleX, y, 9); y -= 13 * fontScale;
    if (data.address) { text(data.address, titleX, y, 8); y -= 11; }
    if (data.phone) { text(`Tel. ${data.phone}`, titleX, y, 8); y -= 11; }
    if (config.header_text) paragraph(config.header_text, margin, 8, 90, 11);
    y -= 9;
    commands.push("0.09 0.23 0.31 rg");
    text("FACTURA COMERCIAL", margin, y, 18, true); y -= 22;
    commands.push("0 0 0 rg");
    text(`No. ${data.ticketNumber}`, margin, y, 10, true);
    text(formatCubaDate(data.date ?? Date.now()), page.width - margin - 145, y, 8);
    y -= 20;
    if (showCustomer) {
      const customerLines = [
        data.customerName,
        ...(data.customerDocument ? [`Documento / NIT: ${data.customerDocument}`] : []),
        ...(data.customerAddress ? [`Dirección: ${data.customerAddress}`] : []),
        ...(data.customerEmail ? [`Correo: ${data.customerEmail}`] : []),
      ];
      const boxHeight = 14 + customerLines.length * 12;
      ensureSpace(boxHeight + 8);
      commands.push("0.95 0.97 0.98 rg");
      commands.push(`${margin} ${(page.height - y - boxHeight).toFixed(2)} ${page.width - margin * 2} ${boxHeight} re f`);
      commands.push("0 0 0 rg");
      customerLines.forEach((value, index) => text(value, margin + 10, y - 14 - index * 12, index === 0 ? 10 : 8, index === 0));
      y -= boxHeight + 10;
    }
    ensureSpace(34);
    commands.push("0.09 0.23 0.31 rg");
    commands.push(`${margin} ${(page.height - y - 18).toFixed(2)} ${page.width - margin * 2} 18 re f`);
    commands.push("1 1 1 rg");
    text("DESCRIPCIÓN", margin + 8, y - 12, 8, true);
    text("IMPORTE", page.width - margin - 78, y - 12, 8, true);
    commands.push("0 0 0 rg"); y -= 29;
    for (const item of data.items) {
      const nameLines = wrap(item.name, 55);
      const itemHeight = Math.max(29, nameLines.length * 11 + 17);
      ensureSpace(itemHeight + 8);
      nameLines.forEach((part, index) => text(part, margin + 7, y - index * 11, 9, index === 0));
      text(`${item.quantity} x ${money(item.unitPrice)}`, margin + 7, y - nameLines.length * 11, 7);
      text(money(item.total), page.width - margin - 78, y, 8);
      y -= itemHeight;
      line(margin, y + 5, page.width - margin, y + 5, 0.35);
    }
  } else {
    const logoWidth = drawLogo(margin + 55, y - 2, 90, 52);
    if (logoWidth) y -= 58;
    text(data.businessName, margin, y, 14, true); y -= 16;
    if (data.branchName) { text(data.branchName, margin, y, 8); y -= 11; }
    if (data.address) paragraph(data.address, margin, 7, 32, 9);
    if (data.phone) { text(`Tel. ${data.phone}`, margin, y, 7); y -= 10; }
    if (config.header_text) paragraph(config.header_text, margin, 7, 32, 9);
    y -= 6;
    text("COMPROBANTE DE PAGO", margin, y, 9, true); y -= 13;
    text(`No. ${data.ticketNumber}`, margin, y, 7, true); y -= 10;
    text(formatCubaDate(data.date ?? Date.now()), margin, y, 7); y -= 13;
    if (showCustomer) {
      paragraph(data.customerName ?? "", margin, 7, 32, 9);
      if (data.customerDocument) paragraph(`Documento: ${data.customerDocument}`, margin, 6, 32, 8);
      if (data.customerAddress) paragraph(`Dirección: ${data.customerAddress}`, margin, 6, 32, 8);
      if (data.customerEmail) paragraph(data.customerEmail, margin, 6, 32, 8);
      y -= 3;
    }
    line(margin, y, page.width - margin, y); y -= 12;
    for (const item of data.items) {
      for (const part of wrap(item.name, 31)) { text(part, margin, y, 7, true); y -= 9 * fontScale; }
      text(`${item.quantity} x ${money(item.unitPrice)}`, margin, y, 6);
      text(money(item.total), page.width - margin - 76, y, 6); y -= 13;
    }
  }

  y -= 8;
  if (invoice) ensureSpace(115 + data.payments.length * 12);
  line(margin, y, page.width - margin, y, 0.8); y -= 14;
  const totals: [string, string][] = [
    ["Subtotal", money(data.subtotal)],
    ...(data.discountTotal > 0 ? [["Descuento", `-${money(data.discountTotal)}`] as [string, string]] : []),
    ...(showTaxes && data.taxTotal > 0 ? [["Impuestos", money(data.taxTotal)] as [string, string]] : []),
    ...(data.tipAmount > 0 ? [["Propina", money(data.tipAmount)] as [string, string]] : []),
  ];
  for (const [label, value] of totals) {
    text(label, margin, y, invoice ? 9 : 7);
    text(value, page.width - margin - (invoice ? 125 : 91), y, invoice ? 9 : 7);
    y -= invoice ? 14 : 11;
  }
  text("TOTAL", margin, y, invoice ? 14 : 10, true);
  text(money(data.total), page.width - margin - (invoice ? 125 : 91), y, invoice ? 14 : 10, true);
  y -= invoice ? 25 : 19;
  if (data.payments.length) {
    text("Forma de pago", margin, y, invoice ? 9 : 7, true); y -= 12;
    for (const payment of data.payments) {
      text(payment.method, margin, y, invoice ? 8 : 7);
      text(money(payment.amount), page.width - margin - (invoice ? 125 : 91), y, invoice ? 8 : 7);
      y -= invoice ? 12 : 10;
    }
  }
  if (config.footer_text?.trim() || !invoice) {
    y -= 8;
    paragraph(config.footer_text?.trim() || "¡Gracias por su compra!", margin, invoice ? 8 : 7, invoice ? 90 : 32, 10);
  }
  if (invoice) {
    y -= 8;
    ensureSpace(18);
    text("Documento comercial generado por BARYKA. No constituye comprobante fiscal electrónico.", margin, y, 7);
  }

  const objects: string[] = [];
  const addObject = (value: string) => { objects.push(value); return objects.length; };
  const catalogId = addObject("");
  const pagesId = addObject("");
  const regularFontId = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const boldFontId = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const logoId = logo ? addObject(`<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${logo.hex.length + 1} >>\nstream\n${logo.hex}>\nendstream`) : null;
  const pageIds: number[] = [];

  for (const pageCommands of pages) {
    const stream = pageCommands.join("\n");
    const contentId = addObject(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const resources = `/Font << /F1 ${regularFontId} 0 R /F2 ${boldFontId} 0 R >>${logoId ? ` /XObject << /Im1 ${logoId} 0 R >>` : ""}`;
    const pageId = addObject(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${page.width.toFixed(2)} ${page.height.toFixed(2)}] /Resources << ${resources} >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let pdf = "%PDF-1.4\n% BARYKA PDF\n";
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([new TextEncoder().encode(pdf)], { type: "application/pdf" });
}
