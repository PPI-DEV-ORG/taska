import ExcelJS from "exceljs";
import { itemLineDiscount } from "./item-discount.js";
import {
  applyExcelLetterhead,
  buildPdfLetterhead,
  type ResolvedLetterhead,
} from "../common/letterhead/letterhead.service.js";

export type DocumentExportType = "QUOTATION" | "INVOICE" | "PO" | "SO";

function getDocTypeConfig(docType: DocumentExportType = "QUOTATION", leadTitle?: string) {
  const titleSuffix = leadTitle?.trim() || "Pekerjaan";
  switch (docType) {
    case "INVOICE":
      return {
        sheetName: "Invoice",
        numberLabel: "Invoice No.",
        recipientFallback: "Nama Customer",
        defaultSubject: `Invoice Penagihan ${titleSuffix}`,
        defaultIntro: "Bersama surat ini kami sampaikan invoice penagihan untuk pekerjaan berikut :",
        defaultClosing:
          "Demikian invoice penagihan ini kami sampaikan. Atas perhatian dan kerjasamanya kami ucapkan terima kasih.",
      };
    case "PO":
      return {
        sheetName: "Purchase Order",
        numberLabel: "PO No.",
        recipientFallback: "Nama Supplier",
        defaultSubject: "Purchase Order Pengadaan Barang / Jasa",
        defaultIntro: "Bersama surat ini kami sampaikan pemesanan barang / jasa dengan rincian sebagai berikut :",
        defaultClosing:
          "Demikian Purchase Order ini kami sampaikan. Mohon konfirmasi ketersediaan dan jadwal pengiriman.",
      };
    case "SO":
      return {
        sheetName: "Sales Order",
        numberLabel: "SO No.",
        recipientFallback: "Nama Customer",
        defaultSubject: "Sales Order Konfirmasi Pesanan",
        defaultIntro:
          "Bersama surat ini kami sampaikan konfirmasi pesanan (Sales Order) dengan rincian sebagai berikut :",
        defaultClosing:
          "Demikian Sales Order ini kami sampaikan sebagai acuan pemrosesan dan pengiriman pesanan.",
      };
    default:
      return {
        sheetName: "Penawaran",
        numberLabel: "Quote No.",
        recipientFallback: "Nama Customer",
        defaultSubject: `Penawaran Pengadaan Barang & Jasa Instalasi ${titleSuffix}`,
        defaultIntro: `Sesuai permintaan Bapak / Ibu sebelumnya, berikut penawaran dari kami terkait pengadaan Barang & Jasa Instalasi ${titleSuffix}`,
        defaultClosing:
          "Sekian surat penawaran ini kami buat dengan harapan agar Bapak/Ibu bisa bekerjasama dengan perusahaan kami. Kami tunggu tanggapan dan kabar baik.",
      };
  }
}

export type QuotationItemData = {
  id: string;
  item: string;
  qty: number;
  satuan: string;
  harga: number;
  kind?: "GOODS" | "SERVICE";
  productId?: number;
  sku?: string;
  hasSerial?: boolean;
  serialUnitIds?: number[];
  serialNumbers?: string[];
  outOfStockAutoSwap?: boolean;
  pphMode?: string;
  tipePph?: string;
  /** Diskon baris (Rp, seluruh qty). */
  diskon?: number;
  /** Diskon baris (%); bila ada, nominal dihitung ulang dari qty × harga. */
  diskonPct?: number;
};

function itemDiscountLabel(it: QuotationItemData, lineDisc: number): string {
  if (!(lineDisc > 0)) return "";
  const pct = Number(it.diskonPct) || 0;
  return pct > 0 ? `Diskon ${pct}% (-Rp ${lineDisc.toLocaleString("id-ID")})` : `Diskon -Rp ${lineDisc.toLocaleString("id-ID")}`;
}

export type QuotationMeta = {
  items: QuotationItemData[];
  subject?: string;
  intro?: string;
  notes?: string[];
  city?: string;
  kopText?: string;
  customerAddress?: string;
  signerName?: string;
  signerTitle?: string;
  pph?: number;
  pphMode?: string;
  tipePph?: string;
  latestFileId?: number | null;
  latestFileName?: string | null;
  stockConflictFlag?: boolean;
  stockConflictMessage?: string | null;
  autoSwapLogs?: Array<{
    date: string;
    productId: number;
    productName: string;
    oldSn: string;
    newSn: string | null;
    triggeredByInvoice: string;
  }>;
  emergencyPrId?: number | null;
  emergencyPrNumber?: string | null;
};

export const DEFAULT_QUOTATION_NOTES = [
  "Penawaran ini berlaku 1 bulan",
  "Penambahan material/jasa dikenakan harga sesuai nilai jual material/jasa tersebut",
  "Garansi DVR dan Kamera 1 Tahun, Harddisk dan PSU 6 Bulan dan Instalasi 3 Bulan",
];

const MONTHS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export function formatTanggalIndo(dateInput?: Date | string | null): string {
  const raw = dateInput ? new Date(dateInput) : new Date();
  const base = Number.isNaN(raw.getTime()) ? new Date() : raw;
  const wib = new Date(base.getTime() + WIB_OFFSET_MS);
  return `${wib.getUTCDate()} ${MONTHS_ID[wib.getUTCMonth()]} ${wib.getUTCFullYear()}`;
}

export type DocumentContactInfo = {
  phone?: string;
  whatsapp?: string;
  email?: string;
  website?: string;
};

export async function buildQuotationXlsx(params: {
  docType?: DocumentExportType;
  quoteNo: string;
  date?: Date | string | null;
  city?: string;
  customerName?: string;
  customerAddress?: string;
  leadName?: string;
  letterhead?: ResolvedLetterhead;
  contact?: DocumentContactInfo;
  kopText?: string;
  kopLogoUrl?: string;
  kopLogoDataUrl?: string;
  subject?: string;
  intro?: string;
  closingText?: string;
  items?: QuotationItemData[];
  /** Jika true, baris item dibiarkan kosong ber-rumus agar user mengisi manual di Excel. */
  blankItems?: boolean;
  blankRowCount?: number;
  total?: number;
  ppn?: number;
  pph?: number;
  pphMode?: string;
  tipePph?: string;
  discount?: number;
  grandTotal?: number;
  /** Harga item sudah termasuk PPN: baris PPN hanya informasi, tidak ditambahkan lagi ke grand total. */
  ppnIncluded?: boolean;
  dpLabel?: string;
  dpAmount?: number;
  notes?: string[];
  signerName?: string;
  signerTitle?: string;
}): Promise<Buffer> {
  const docType = params.docType ?? "QUOTATION";
  const cfg = getDocTypeConfig(docType, params.leadName);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(cfg.sheetName, {
    views: [{ showGridLines: true }],
    pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  ws.columns = [
    { key: "no", width: 6 },
    { key: "item", width: 48 },
    { key: "qty", width: 10 },
    { key: "satuan", width: 12 },
    { key: "harga", width: 18 },
    { key: "total", width: 18 },
  ];

  const serifFont: Partial<ExcelJS.Font> = { name: "Times New Roman", size: 11 };
  const serifBold: Partial<ExcelJS.Font> = { name: "Times New Roman", size: 11, bold: true };
  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: "thin", color: { argb: "FF000000" } },
    bottom: { style: "thin", color: { argb: "FF000000" } },
    left: { style: "thin", color: { argb: "FF000000" } },
    right: { style: "thin", color: { argb: "FF000000" } },
  };

  // 1. KOP SURAT (Rows 1-4, A1:F4)
  if (params.letterhead) {
    applyExcelLetterhead(wb, ws, params.letterhead, 6);
  } else {
    ws.mergeCells("A1:F4");
    const kopCell = ws.getCell("A1");
    kopCell.value = params.kopText?.trim() || "PT GHINA MULTI PRIMA";
    kopCell.font = { name: "Calibri", size: 11, bold: true };
    kopCell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    for (let r = 1; r <= 4; r++) {
      for (let c = 1; c <= 6; c++) {
        ws.getCell(r, c).border = {
          top: r === 1 ? { style: "thin", color: { argb: "FFBFBFBF" } } : undefined,
          bottom: r === 4 ? { style: "medium", color: { argb: "FF111827" } } : undefined,
          left: c === 1 ? { style: "thin", color: { argb: "FFBFBFBF" } } : undefined,
          right: c === 6 ? { style: "thin", color: { argb: "FFBFBFBF" } } : undefined,
        };
      }
    }
  }

  // 2. Lokasi & Tanggal (Row 6, Right-aligned D6:F6)
  const city = params.city?.trim() || params.letterhead?.city || "Bekasi";
  ws.mergeCells("D6:F6");
  const dateCell = ws.getCell("D6");
  dateCell.value = `${city}, ${formatTanggalIndo(params.date)}`;
  dateCell.font = serifBold;
  dateCell.alignment = { horizontal: "right", vertical: "middle" };

  // 3. Kepada Yth (Rows 7-9)
  const c7 = ws.getCell("A7");
  c7.value = "Kepada Yth.";
  c7.font = serifFont;

  const c8 = ws.getCell("B8");
  c8.value = params.customerName?.trim() || (params.blankItems ? "" : "-");
  c8.font = serifFont;

  const c9 = ws.getCell("B9");
  c9.value = params.customerAddress?.trim() || "Di Tempat";
  c9.font = serifBold;

  // 4. Subject & Document No (Rows 11-12)
  const subjectText = params.subject?.trim() || cfg.defaultSubject;
  const c11 = ws.getCell("A11");
  c11.value = `Subject : ${subjectText}`;
  c11.font = serifFont;

  const c12 = ws.getCell("A12");
  c12.value = `${cfg.numberLabel} : ${params.quoteNo}`;
  c12.font = serifFont;

  // 5. Pembuka (Rows 14-15)
  const c14 = ws.getCell("A14");
  c14.value = "Dengan hormat,";
  c14.font = serifFont;

  const introText = params.intro?.trim() || cfg.defaultIntro;
  const c15 = ws.getCell("A15");
  c15.value = introText;
  c15.font = serifFont;

  // 6. Table Header (Row 17)
  const headerRowIdx = 17;
  const headerRow = ws.getRow(headerRowIdx);
  headerRow.height = 24;
  const headers = ["No.", "Item / Jasa", "QTY", "Satuan", "Harga", "Total"];
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF00FFFF" },
    };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = {
      top: { style: "medium", color: { argb: "FF000000" } },
      bottom: { style: "thin", color: { argb: "FF000000" } },
      left: { style: "thin", color: { argb: "FF000000" } },
      right: { style: "thin", color: { argb: "FF000000" } },
    };
  });

  // 7. Item Rows (Starting at Row 18)
  const rawItems = Array.isArray(params.items) ? params.items : [];
  const isBlankMode = Boolean(params.blankItems);
  const blankCount = Math.max(1, params.blankRowCount ?? 8);
  const firstItemRow = 18;
  let calcSum = 0;
  let lineDiscSum = 0;
  let lastItemRow = firstItemRow;

  if (isBlankMode) {
    for (let idx = 0; idx < blankCount; idx++) {
      const rIdx = firstItemRow + idx;
      const row = ws.getRow(rIdx);
      row.height = 20;

      const cNo = row.getCell(1);
      cNo.value = idx + 1;
      cNo.alignment = { horizontal: "center", vertical: "middle" };

      const cItem = row.getCell(2);
      cItem.value = null;
      cItem.alignment = { horizontal: "left", vertical: "middle", wrapText: true };

      const cQty = row.getCell(3);
      cQty.value = null;
      cQty.alignment = { horizontal: "center", vertical: "middle" };

      const cSatuan = row.getCell(4);
      cSatuan.value = null;
      cSatuan.alignment = { horizontal: "center", vertical: "middle" };

      const cHarga = row.getCell(5);
      cHarga.value = null;
      cHarga.numFmt = '"Rp"* #,##0';
      cHarga.alignment = { horizontal: "right", vertical: "middle" };

      const cTotal = row.getCell(6);
      cTotal.value = { formula: `IF(AND(C${rIdx}="",E${rIdx}=""),"",C${rIdx}*E${rIdx})`, result: 0 };
      cTotal.numFmt = '"Rp"* #,##0';
      cTotal.alignment = { horizontal: "right", vertical: "middle" };

      for (let c = 1; c <= 6; c++) {
        const cell = row.getCell(c);
        cell.font = { name: "Calibri", size: 10 };
        cell.border = thinBorder;
      }
    }
    lastItemRow = firstItemRow + blankCount - 1;
  } else {
    const effectiveItems: QuotationItemData[] =
      rawItems.length > 0
        ? rawItems
        : [
            {
              id: "1",
              item: params.leadName ? `Pengadaan & Instalasi ${params.leadName}` : "",
              qty: 1,
              satuan: "Lot",
              harga: Number(params.total) || 0,
            },
          ];

    effectiveItems.forEach((it, idx) => {
      const rIdx = firstItemRow + idx;
      const row = ws.getRow(rIdx);
      const qty = Number(it.qty) || 1;
      const harga = Number(it.harga) || 0;
      const lineDisc = itemLineDiscount({ ...it, qty });
      const lineTotal = qty * harga - lineDisc;
      calcSum += lineTotal;
      lineDiscSum += lineDisc;
      const discText = itemDiscountLabel(it, lineDisc);

      const cNo = row.getCell(1);
      cNo.value = idx + 1;
      cNo.alignment = { horizontal: "center", vertical: "middle" };

      const cItem = row.getCell(2);
      const snSuffix =
        Array.isArray(it.serialNumbers) &&
        it.serialNumbers.length > 0 &&
        !it.serialNumbers.every((sn) => (it.item || "").includes(sn))
          ? ` (SN: ${it.serialNumbers.join(", ")})`
          : "";
      cItem.value = `${it.item || ""}${snSuffix}${discText ? `\n${discText}` : ""}`;
      cItem.alignment = { horizontal: "left", vertical: "middle", wrapText: true };

      const cQty = row.getCell(3);
      cQty.value = qty;
      cQty.alignment = { horizontal: "center", vertical: "middle" };

      const cSatuan = row.getCell(4);
      cSatuan.value = it.satuan || "Unit";
      cSatuan.alignment = { horizontal: "center", vertical: "middle" };

      const cHarga = row.getCell(5);
      cHarga.value = harga;
      cHarga.numFmt = '"Rp"* #,##0';
      cHarga.alignment = { horizontal: "right", vertical: "middle" };

      const cTotal = row.getCell(6);
      cTotal.value = { formula: lineDisc > 0 ? `C${rIdx}*E${rIdx}-${lineDisc}` : `C${rIdx}*E${rIdx}`, result: lineTotal };
      cTotal.numFmt = '"Rp"* #,##0';
      cTotal.alignment = { horizontal: "right", vertical: "middle" };

      for (let c = 1; c <= 6; c++) {
        const cell = row.getCell(c);
        cell.font = { name: "Calibri", size: 10 };
        cell.border = thinBorder;
      }
    });
    lastItemRow = firstItemRow + effectiveItems.length - 1;
  }

  const finalTotal = isBlankMode ? 0 : rawItems.length > 0 ? calcSum : Number(params.total ?? calcSum) || 0;
  const finalDisc = isBlankMode
    ? 0
    : Math.max(0, (Number(params.discount ?? 0) || 0) - (rawItems.length > 0 ? lineDiscSum : 0));
  const netBeforeTax = Math.max(0, finalTotal - finalDisc);
  const finalPpn = isBlankMode
    ? 0
    : params.ppn !== undefined
      ? Number(params.ppn)
      : Math.round(netBeforeTax * 0.11);
  const finalPph = isBlankMode ? 0 : params.pph !== undefined ? Number(params.pph) : 0;
  const finalGrandTotal = isBlankMode
    ? 0
    : params.grandTotal !== undefined && Number(params.grandTotal) > 0
      ? Number(params.grandTotal)
      : Math.max(0, netBeforeTax + (params.ppnIncluded ? 0 : finalPpn) - finalPph);

  // 8. Summary Rows (TOTAL, PPN (11%), optional DISC, optional PPH, GRAND TOTAL)
  let currRow = lastItemRow + 1;

  // TOTAL
  const totalRowIdx = currRow++;
  const lblTotal = ws.getCell(totalRowIdx, 5);
  lblTotal.value = "TOTAL";
  lblTotal.font = { name: "Calibri", size: 10, bold: true };
  lblTotal.alignment = { horizontal: "right", vertical: "middle" };
  lblTotal.border = thinBorder;

  const valTotal = ws.getCell(totalRowIdx, 6);
  valTotal.value = { formula: `SUM(F${firstItemRow}:F${lastItemRow})`, result: finalTotal };
  valTotal.font = { name: "Calibri", size: 10, bold: true };
  valTotal.numFmt = '"Rp"* #,##0';
  valTotal.alignment = { horizontal: "right", vertical: "middle" };
  valTotal.border = thinBorder;

  // DISC (jika ada diskon > 0)
  let discRowIdx: number | null = null;
  if (finalDisc > 0) {
    discRowIdx = currRow++;
    const lblDisc = ws.getCell(discRowIdx, 5);
    lblDisc.value = lineDiscSum > 0 ? "DISC TAMBAHAN" : "DISC";
    lblDisc.font = { name: "Calibri", size: 10, bold: true };
    lblDisc.alignment = { horizontal: "right", vertical: "middle" };
    lblDisc.border = thinBorder;

    const valDisc = ws.getCell(discRowIdx, 6);
    valDisc.value = finalDisc;
    valDisc.font = { name: "Calibri", size: 10, bold: true };
    valDisc.numFmt = '"Rp"* #,##0';
    valDisc.alignment = { horizontal: "right", vertical: "middle" };
    valDisc.border = thinBorder;
  }

  // PPN (11%)
  const ppnRowIdx = currRow++;
  const lblPpn = ws.getCell(ppnRowIdx, 5);
  lblPpn.value = isBlankMode
    ? "PPN (11%)"
    : finalPpn > 0
      ? params.ppnIncluded
        ? "PPN 11% (SUDAH TERMASUK)"
        : "PPN (11%)"
      : "PPN";
  lblPpn.font = { name: "Calibri", size: 10, bold: true };
  lblPpn.alignment = { horizontal: "right", vertical: "middle" };
  lblPpn.border = thinBorder;

  const valPpn = ws.getCell(ppnRowIdx, 6);
  if (isBlankMode) {
    valPpn.value = { formula: `F${totalRowIdx}*0.11`, result: 0 };
  } else if (finalPpn > 0 && params.ppnIncluded) {
    valPpn.value = finalPpn;
  } else if (finalPpn > 0) {
    const formulaStr = discRowIdx ? `(F${totalRowIdx}-F${discRowIdx})*0.11` : `F${totalRowIdx}*0.11`;
    valPpn.value = { formula: formulaStr, result: finalPpn };
  } else {
    valPpn.value = 0;
  }
  valPpn.font = { name: "Calibri", size: 10, bold: true };
  valPpn.numFmt = "#,##0.00";
  valPpn.alignment = { horizontal: "right", vertical: "middle" };
  valPpn.border = thinBorder;

  // PPH (jika ada potongan PPh > 0)
  let pphRowIdx: number | null = null;
  if (finalPph > 0) {
    pphRowIdx = currRow++;
    const lblPph = ws.getCell(pphRowIdx, 5);
    lblPph.value = params.tipePph ? `POTONGAN ${params.tipePph.toUpperCase()}` : "POTONGAN PPH";
    lblPph.font = { name: "Calibri", size: 10, bold: true };
    lblPph.alignment = { horizontal: "right", vertical: "middle" };
    lblPph.border = thinBorder;

    const valPph = ws.getCell(pphRowIdx, 6);
    valPph.value = -finalPph;
    valPph.font = { name: "Calibri", size: 10, bold: true };
    valPph.numFmt = '"Rp"* #,##0';
    valPph.alignment = { horizontal: "right", vertical: "middle" };
    valPph.border = thinBorder;
  }

  // GRAND TOTAL
  const grandRowIdx = currRow++;
  const lblGrand = ws.getCell(grandRowIdx, 5);
  lblGrand.value = "GRAND TOTAL";
  lblGrand.font = { name: "Calibri", size: 10, bold: true };
  lblGrand.alignment = { horizontal: "right", vertical: "middle" };
  lblGrand.border = thinBorder;

  const valGrand = ws.getCell(grandRowIdx, 6);
  const ppnTerm = params.ppnIncluded ? "" : `+F${ppnRowIdx}`;
  let grandFormula = discRowIdx ? `F${totalRowIdx}-F${discRowIdx}${ppnTerm}` : `F${totalRowIdx}${ppnTerm}`;
  if (pphRowIdx) {
    grandFormula += `+F${pphRowIdx}`; // valPph bernilai negatif
  }
  valGrand.value = {
    formula: grandFormula,
    result: finalGrandTotal,
  };
  valGrand.font = { name: "Calibri", size: 10, bold: true };
  valGrand.numFmt = "#,##0.00";
  valGrand.alignment = { horizontal: "right", vertical: "middle" };
  valGrand.border = thinBorder;

  // DP / Termin Row (jika ada skema DP atau Termin)
  if (params.dpLabel && params.dpAmount !== undefined) {
    const dpRowIdx = currRow++;
    const lblDp = ws.getCell(dpRowIdx, 5);
    lblDp.value = params.dpLabel.endsWith(":") ? params.dpLabel : `${params.dpLabel}    :`;
    lblDp.font = { name: "Calibri", size: 10, bold: true };
    lblDp.alignment = { horizontal: "right", vertical: "middle" };
    lblDp.border = thinBorder;

    const valDp = ws.getCell(dpRowIdx, 6);
    valDp.value = Number(params.dpAmount);
    valDp.font = { name: "Calibri", size: 10, bold: true };
    valDp.numFmt = "#,##0.00";
    valDp.alignment = { horizontal: "right", vertical: "middle" };
    valDp.border = thinBorder;
  }

  // 9. Notes Section
  const notesList =
    params.notes !== undefined
      ? params.notes
      : docType === "QUOTATION"
        ? DEFAULT_QUOTATION_NOTES
        : [];
  if (notesList.length > 0) {
    const notesRowIdx = currRow++;
    const cNotes = ws.getCell(notesRowIdx, 1);
    cNotes.value = "Notes:";
    cNotes.font = serifFont;

    notesList.forEach((nText, idx) => {
      const r = currRow++;
      const isBankInfo = /^(pembayaran|bank|no\.\s*rek|nama|alamat|bekasi)/i.test(nText.trim());
      if (!isBankInfo) {
        const cNum = ws.getCell(r, 1);
        cNum.value = idx + 1;
        cNum.font = serifFont;
        cNum.alignment = { horizontal: "center" };
      }

      if (isBankInfo && nText.includes(" : ")) {
        const parts = nText.split(" : ");
        const cLabel = ws.getCell(r, 2);
        cLabel.value = parts[0].trim();
        cLabel.font = serifFont;

        const cVal = ws.getCell(r, 3);
        cVal.value = `: ${parts.slice(1).join(" : ").trim()}`;
        cVal.font = serifFont;
      } else {
        const cTxt = ws.getCell(r, 2);
        cTxt.value = nText;
        cTxt.font = serifFont;
      }
    });
  }

  // Blank row
  currRow++;

  // 10. Contact Info Block (mengikuti konfigurasi template / Profil Perusahaan)
  const lh = params.letterhead;
  const contactObj = params.contact;
  const contacts: Array<{ text: string; link?: boolean }> = contactObj
    ? [
        ...(contactObj.phone?.trim() ? [{ text: `Telp : ${contactObj.phone.trim()}` }] : []),
        ...(contactObj.whatsapp?.trim() ? [{ text: `WA   : ${contactObj.whatsapp.trim()}` }] : []),
        ...(contactObj.email?.trim() ? [{ text: `Email : ${contactObj.email.trim()}`, link: true }] : []),
        ...(contactObj.website?.trim() ? [{ text: contactObj.website.trim(), link: true }] : []),
      ]
    : lh && (lh.phone || lh.email || lh.website)
      ? [
          ...(lh.phone ? [{ text: `Telp : ${lh.phone}` }] : []),
          ...(lh.email ? [{ text: `Email : ${lh.email}`, link: true }] : []),
          ...(lh.website ? [{ text: lh.website, link: true }] : []),
        ]
      : [
          { text: "Telp : 021 2284 3608" },
          { text: "WA   : 0859 5959 8852 / 0821 2345 9144" },
          { text: "Email : cs@ghinamultiprima.co.id", link: true },
          { text: "www.ghinamultiprima.co.id", link: true },
        ];
  contacts.forEach((ct) => {
    const r = currRow++;
    const cell = ws.getCell(r, 1);
    cell.value = ct.text;
    cell.font = ct.link
      ? {
          name: "Times New Roman",
          size: 11,
          underline: true,
          color: { argb: ct.text.startsWith("Email") ? "FF0000FF" : "FF000000" },
        }
      : serifFont;
  });

  // Blank row
  currRow++;

  // 11. Closing Paragraph
  const closeRow = currRow++;
  const cClose = ws.getCell(closeRow, 1);
  cClose.value = params.closingText?.trim() || cfg.defaultClosing;
  cClose.font = serifFont;

  // Blank row
  currRow++;

  // 12. TTD
  const ttdRow = currRow++;
  const cTtd = ws.getCell(ttdRow, 1);
  cTtd.value = "TTD";
  cTtd.font = { name: "Calibri", size: 10 };

  currRow += 2;
  const signerRow = currRow++;
  const cSigner = ws.getCell(signerRow, 1);
  cSigner.value = params.signerName?.trim() || "Sales";
  cSigner.font = serifFont;

  if (params.signerTitle?.trim()) {
    const cTitle = ws.getCell(currRow++, 1);
    cTitle.value = params.signerTitle.trim();
    cTitle.font = serifFont;
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

function readCellText(cell: ExcelJS.Cell): string {
  const val = cell.value;
  if (val == null) return "";
  if (typeof val === "object") {
    if ("result" in val && val.result != null) return String(val.result).trim();
    if ("text" in val && val.text != null) return String(val.text).trim();
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((rt) => rt.text).join("").trim();
    }
  }
  return String(val).trim();
}

function readCellNumber(cell: ExcelJS.Cell): number {
  const val = cell.value;
  if (val == null) return 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (typeof val === "object" && "result" in val && val.result != null) {
    if (typeof val.result === "number") return Number.isFinite(val.result) ? val.result : 0;
    const cleaned = String(val.result).replace(/[^0-9.-]/g, "");
    return Number(cleaned) || 0;
  }
  const str = readCellText(cell);
  // Handle "Rp 1,000" or "1.000.000" or "3,330.00"
  const withoutRp = str.replace(/rp/gi, "").trim();
  if (!withoutRp) return 0;
  // If ends with .00 or ,00 decimal
  const normalized = withoutRp
    .replace(/\.[0]{2}$/, "")
    .replace(/,[0]{2}$/, "")
    .replace(/[^0-9-]/g, "");
  return Number(normalized) || 0;
}

export async function parseQuotationXlsx(buffer: Buffer): Promise<{
  items: QuotationItemData[];
  total: number;
  ppn: number;
  discount: number;
  grandTotal: number;
  subject?: string;
  intro?: string;
  notes?: string[];
  customerName?: string;
  signerName?: string;
}> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as any);
  const ws = wb.worksheets[0];
  if (!ws) {
    return { items: [], total: 0, ppn: 0, discount: 0, grandTotal: 0 };
  }

  let subject: string | undefined;
  let intro: string | undefined;
  let customerName: string | undefined;
  let signerName: string | undefined;
  let headerRowIdx = -1;

  let colNo = 1;
  let colItem = 2;
  let colQty = 3;
  let colSatuan = 4;
  let colHarga = 5;
  let colTotal = 6;

  const maxRow = Math.min(ws.rowCount, 300);

  for (let r = 1; r <= maxRow; r++) {
    const row = ws.getRow(r);
    const aText = readCellText(row.getCell(1));
    const bText = readCellText(row.getCell(2));

    if (/^kepada\s+yth/i.test(aText)) {
      const nextRow = ws.getRow(r + 1);
      const cand = readCellText(nextRow.getCell(2)) || readCellText(nextRow.getCell(1));
      if (cand && !/^di\s+tempat/i.test(cand)) customerName = cand;
    }

    if (/^subject\s*:/i.test(aText)) {
      subject = aText.replace(/^subject\s*:\s*/i, "").trim();
    } else if (/^subject\s*:/i.test(bText)) {
      subject = bText.replace(/^subject\s*:\s*/i, "").trim();
    }

    if (/^sesuai\s+permintaan/i.test(aText)) {
      intro = aText.trim();
    }

    // Detect table header row ("Item / Jasa", "QTY", "Harga")
    if (headerRowIdx === -1) {
      const rowTexts: string[] = [];
      for (let c = 1; c <= 10; c++) {
        rowTexts.push(readCellText(row.getCell(c)).toLowerCase());
      }
      const hasItem = rowTexts.some((t) => t.includes("item") || t.includes("jasa") || t.includes("deskripsi") || t.includes("nama barang"));
      const hasQtyOrHarga = rowTexts.some((t) => t === "qty" || t.includes("harga") || t.includes("jumlah"));
      if (hasItem && hasQtyOrHarga) {
        headerRowIdx = r;
        rowTexts.forEach((t, idx) => {
          const colNum = idx + 1;
          if (t === "no" || t === "no.") colNo = colNum;
          else if (t.includes("item") || t.includes("jasa") || t.includes("deskripsi") || t.includes("barang")) colItem = colNum;
          else if (t === "qty" || t.includes("kuantitas") || t.includes("jumlah")) colQty = colNum;
          else if (t.includes("satuan") || t === "unit" || t === "uom") colSatuan = colNum;
          else if (t.includes("harga")) colHarga = colNum;
          else if (t.includes("total") || t.includes("subtotal")) colTotal = colNum;
        });
      }
    }
  }

  const items: QuotationItemData[] = [];
  const notes: string[] = [];
  let parsedTotal: number | undefined;
  let parsedPpn: number | undefined;
  let parsedDisc: number | undefined;
  let parsedGrandTotal: number | undefined;

  if (headerRowIdx > 0) {
    let inNotes = false;
    let inTtd = false;

    for (let r = headerRowIdx + 1; r <= maxRow; r++) {
      const row = ws.getRow(r);
      const aText = readCellText(row.getCell(colNo));
      const itemText = readCellText(row.getCell(colItem));
      const labelColText = readCellText(row.getCell(colHarga));
      const totalVal = readCellNumber(row.getCell(colTotal));

      if (/^notes\s*:/i.test(aText) || /^catatan\s*:/i.test(aText)) {
        inNotes = true;
        continue;
      }

      if (/^ttd$/i.test(aText)) {
        inNotes = false;
        inTtd = true;
        continue;
      }

      if (inTtd) {
        const cand = aText || itemText;
        if (cand && !signerName) signerName = cand;
        continue;
      }

      if (inNotes) {
        if (/^(telp|wa\s*:|email|www\.|sekian\s+surat)/i.test(aText)) {
          inNotes = false;
          continue;
        }
        if (itemText && (/^\d+$/.test(aText) || aText === "-")) {
          notes.push(itemText);
        } else if (aText && !itemText) {
          notes.push(aText.replace(/^\d+\.\s*/, ""));
        }
        continue;
      }

      // Collect all text in row to reliably detect summary labels
      const rowTexts: string[] = [];
      for (let c = 1; c <= 12; c++) {
        const txt = readCellText(row.getCell(c));
        if (txt) rowTexts.push(txt);
      }
      const joinedRow = rowTexts.join(" ").toUpperCase().trim();

      const findSummaryNum = (): number => {
        let v = readCellNumber(row.getCell(colTotal));
        if (v > 0) return v;
        for (let c = Math.max(colTotal, 10); c >= 1; c--) {
          const val = readCellNumber(row.getCell(c));
          if (val > 0) return val;
        }
        return 0;
      };

      if (
        joinedRow.includes("GRAND TOTAL") ||
        joinedRow.includes("TOTAL AFTER DISC") ||
        joinedRow.includes("TOTAL SETELAH DISKON") ||
        joinedRow.includes("TOTAL AKHIR")
      ) {
        const val = findSummaryNum();
        if (val > 0) parsedGrandTotal = val;
        continue;
      }
      if (joinedRow.includes("PPN") || joinedRow.includes("VAT") || joinedRow.includes("PAJAK")) {
        const val = findSummaryNum();
        parsedPpn = val;
        continue;
      }
      if (
        joinedRow.includes("DISC") ||
        joinedRow.includes("DISKON") ||
        joinedRow.includes("POTONGAN")
      ) {
        const val = findSummaryNum();
        parsedDisc = val;
        continue;
      }
      if (
        joinedRow.includes("SUBTOTAL") ||
        joinedRow.includes("SUB TOTAL") ||
        /\bTOTAL\b/.test(joinedRow)
      ) {
        const val = findSummaryNum();
        if (val > 0) parsedTotal = val;
        continue;
      }

      // Regular item row
      if (itemText && !/^(telp|wa\s*:|email|www\.|sekian\s+surat)/i.test(itemText)) {
        const qty = readCellNumber(row.getCell(colQty)) || 1;
        const satuan = readCellText(row.getCell(colSatuan)) || "Unit";
        let harga = readCellNumber(row.getCell(colHarga));
        if (harga === 0 && totalVal > 0 && qty > 0) {
          harga = Math.round(totalVal / qty);
        }
        items.push({
          id: String(items.length + 1),
          item: itemText,
          qty,
          satuan,
          harga,
        });
      }
    }
  }

  const itemsSum = items.reduce((acc, it) => acc + it.qty * it.harga, 0);
  const total = (parsedTotal !== undefined && parsedTotal > 0) ? parsedTotal : itemsSum;
  const discount = parsedDisc ?? 0;
  const netBeforeTax = Math.max(0, total - discount);

  let ppn = 0;
  let grandTotal = 0;

  if (parsedGrandTotal !== undefined && parsedGrandTotal > 0) {
    grandTotal = parsedGrandTotal;
    if (parsedPpn !== undefined) {
      ppn = parsedPpn;
    } else {
      ppn = grandTotal > netBeforeTax ? grandTotal - netBeforeTax : 0;
    }
  } else if (parsedPpn !== undefined && parsedPpn > 0) {
    ppn = parsedPpn;
    grandTotal = netBeforeTax + ppn;
  } else {
    ppn = 0;
    grandTotal = netBeforeTax;
  }

  return {
    items,
    total,
    ppn,
    discount,
    grandTotal,
    ...(subject ? { subject } : {}),
    ...(intro ? { intro } : {}),
    ...(notes.length > 0 ? { notes } : {}),
    ...(customerName ? { customerName } : {}),
    ...(signerName ? { signerName } : {}),
  };
}

export async function buildQuotationPdf(params: {
  docType?: DocumentExportType;
  quoteNo: string;
  date?: Date | string | null;
  city?: string;
  customerName?: string;
  customerAddress?: string;
  leadName?: string;
  letterhead?: ResolvedLetterhead;
  contact?: DocumentContactInfo;
  kopText?: string;
  kopLogoUrl?: string;
  kopLogoDataUrl?: string;
  subject?: string;
  intro?: string;
  closingText?: string;
  items?: QuotationItemData[];
  blankItems?: boolean;
  blankRowCount?: number;
  total?: number;
  ppn?: number;
  pph?: number;
  pphMode?: string;
  tipePph?: string;
  discount?: number;
  grandTotal?: number;
  /** Harga item sudah termasuk PPN: baris PPN hanya informasi, tidak ditambahkan lagi ke grand total. */
  ppnIncluded?: boolean;
  dpLabel?: string;
  dpAmount?: number;
  notes?: string[];
  signerName?: string;
  signerTitle?: string;
}): Promise<Buffer> {
  const { renderPdf } = await import("../common/pdf.js");
  const docType = params.docType ?? "QUOTATION";
  const cfg = getDocTypeConfig(docType, params.leadName);
  const isBlankMode = Boolean(params.blankItems);
  const blankCount = Math.max(1, params.blankRowCount ?? 8);

  const rawItems = Array.isArray(params.items) ? params.items : [];
  const effectiveItems: QuotationItemData[] = isBlankMode
    ? []
    : rawItems.length > 0
      ? rawItems
      : [
          {
            id: "1",
            item: params.leadName ? `Pengadaan & Instalasi ${params.leadName}` : "Pekerjaan",
            qty: 1,
            satuan: "Lot",
            harga: Number(params.total) || 0,
          },
        ];

  let calcSum = 0;
  let lineDiscSum = 0;
  const tableBody: any[] = [
    [
      { text: "No.", bold: true, alignment: "center", fillColor: "#00ffff", fontSize: 9 },
      { text: "Item / Jasa", bold: true, alignment: "center", fillColor: "#00ffff", fontSize: 9 },
      { text: "QTY", bold: true, alignment: "center", fillColor: "#00ffff", fontSize: 9 },
      { text: "Satuan", bold: true, alignment: "center", fillColor: "#00ffff", fontSize: 9 },
      { text: "Harga", bold: true, alignment: "center", fillColor: "#00ffff", fontSize: 9 },
      { text: "Total", bold: true, alignment: "center", fillColor: "#00ffff", fontSize: 9 },
    ],
  ];

  if (isBlankMode) {
    for (let idx = 0; idx < blankCount; idx++) {
      tableBody.push([
        { text: String(idx + 1), alignment: "center", fontSize: 9, margin: [0, 3, 0, 3] },
        { text: " ", fontSize: 9 },
        { text: " ", alignment: "center", fontSize: 9 },
        { text: " ", alignment: "center", fontSize: 9 },
        { text: " ", alignment: "right", fontSize: 9 },
        { text: " ", alignment: "right", fontSize: 9 },
      ]);
    }
  } else {
    effectiveItems.forEach((it, idx) => {
      const qty = Number(it.qty) || 1;
      const harga = Number(it.harga) || 0;
      const lineDisc = itemLineDiscount({ ...it, qty });
      const lineTotal = qty * harga - lineDisc;
      calcSum += lineTotal;
      lineDiscSum += lineDisc;
      const discText = itemDiscountLabel(it, lineDisc);

      const snSuffix =
        Array.isArray(it.serialNumbers) &&
        it.serialNumbers.length > 0 &&
        !it.serialNumbers.every((sn) => (it.item || "").includes(sn))
          ? `\nSN: ${it.serialNumbers.join(", ")}`
          : "";

      tableBody.push([
        { text: String(idx + 1), alignment: "center", fontSize: 9 },
        { text: `${it.item || "-"}${snSuffix}${discText ? `\n${discText}` : ""}`, fontSize: 9 },
        { text: String(qty), alignment: "center", fontSize: 9 },
        { text: it.satuan || "Unit", alignment: "center", fontSize: 9 },
        { text: `Rp ${harga.toLocaleString("id-ID")}`, alignment: "right", fontSize: 9 },
        { text: `Rp ${lineTotal.toLocaleString("id-ID")}`, alignment: "right", fontSize: 9 },
      ]);
    });
  }

  const finalTotal = isBlankMode ? 0 : rawItems.length > 0 ? calcSum : Number(params.total ?? calcSum) || 0;
  const finalDisc = isBlankMode
    ? 0
    : Math.max(0, (Number(params.discount ?? 0) || 0) - (rawItems.length > 0 ? lineDiscSum : 0));
  const netBeforeTax = Math.max(0, finalTotal - finalDisc);
  const finalPpn = isBlankMode
    ? 0
    : params.ppn !== undefined
      ? Number(params.ppn)
      : Math.round(netBeforeTax * 0.11);
  const finalPph = isBlankMode ? 0 : params.pph !== undefined ? Number(params.pph) : 0;
  const finalGrandTotal = isBlankMode
    ? 0
    : params.grandTotal !== undefined && Number(params.grandTotal) > 0
      ? Number(params.grandTotal)
      : Math.max(0, netBeforeTax + (params.ppnIncluded ? 0 : finalPpn) - finalPph);

  tableBody.push([
    { text: "", colSpan: 4, border: [false, true, false, false] },
    {},
    {},
    {},
    { text: "TOTAL", bold: true, alignment: "right", fontSize: 9 },
    { text: isBlankMode ? " " : `Rp ${finalTotal.toLocaleString("id-ID")}`, bold: true, alignment: "right", fontSize: 9 },
  ]);

  if (!isBlankMode && finalDisc > 0) {
    tableBody.push([
      { text: "", colSpan: 4, border: [false, false, false, false] },
      {},
      {},
      {},
      { text: lineDiscSum > 0 ? "DISC TAMBAHAN" : "DISC", bold: true, alignment: "right", fontSize: 9 },
      { text: `Rp ${finalDisc.toLocaleString("id-ID")}`, bold: true, alignment: "right", fontSize: 9 },
    ]);
  }

  tableBody.push([
    { text: "", colSpan: 4, border: [false, false, false, false] },
    {},
    {},
    {},
    {
      text: isBlankMode
        ? "PPN (11%)"
        : finalPpn > 0
          ? params.ppnIncluded
            ? "PPN 11% (SUDAH TERMASUK)"
            : "PPN (11%)"
          : "PPN",
      bold: true,
      alignment: "right",
      fontSize: 9,
    },
    { text: isBlankMode ? " " : `Rp ${finalPpn.toLocaleString("id-ID")}`, bold: true, alignment: "right", fontSize: 9 },
  ]);

  if (!isBlankMode && finalPph > 0) {
    tableBody.push([
      { text: "", colSpan: 4, border: [false, false, false, false] },
      {},
      {},
      {},
      { text: params.tipePph ? `POTONGAN ${params.tipePph.toUpperCase()}` : "POTONGAN PPH", bold: true, alignment: "right", fontSize: 9 },
      { text: `- Rp ${finalPph.toLocaleString("id-ID")}`, bold: true, alignment: "right", fontSize: 9 },
    ]);
  }

  tableBody.push([
    { text: "", colSpan: 4, border: [false, false, false, false] },
    {},
    {},
    {},
    { text: "GRAND TOTAL", bold: true, alignment: "right", fontSize: 9 },
    { text: isBlankMode ? " " : `Rp ${finalGrandTotal.toLocaleString("id-ID")}`, bold: true, alignment: "right", fontSize: 9 },
  ]);

  if (!isBlankMode && params.dpLabel && params.dpAmount !== undefined) {
    const formattedDpLabel = params.dpLabel.endsWith(":") ? params.dpLabel : `${params.dpLabel}    :`;
    tableBody.push([
      { text: "", colSpan: 4, border: [false, false, false, false] },
      {},
      {},
      {},
      { text: formattedDpLabel, bold: true, alignment: "right", fontSize: 9 },
      { text: `Rp ${Number(params.dpAmount).toLocaleString("id-ID")}`, bold: true, alignment: "right", fontSize: 9 },
    ]);
  }

  const city = params.city?.trim() || params.letterhead?.city || "Bekasi";
  const dateStr = `${city}, ${formatTanggalIndo(params.date)}`;
  const subjectText = params.subject?.trim() || cfg.defaultSubject;
  const introText = params.intro?.trim() || cfg.defaultIntro;
  const notesList =
    params.notes !== undefined
      ? params.notes
      : docType === "QUOTATION"
        ? DEFAULT_QUOTATION_NOTES
        : [];

  const pdfKop = params.letterhead ? buildPdfLetterhead(params.letterhead) : null;
  const images: Record<string, string> = {
    ...(pdfKop?.images ?? {}),
    ...(!pdfKop && params.kopLogoDataUrl ? { kopLogo: params.kopLogoDataUrl } : {}),
  };

  const kopBlock: Record<string, unknown> = pdfKop
    ? pdfKop.block
    : {
        table: {
          widths: params.kopLogoDataUrl ? [70, "*"] : ["*"],
          body: [
            params.kopLogoDataUrl
              ? [
                  {
                    image: "kopLogo",
                    width: 60,
                    alignment: "center",
                    margin: [4, 6, 4, 6],
                  },
                  {
                    text: params.kopText?.trim() || "PT GHINA MULTI PRIMA",
                    fontSize: params.kopText ? 10 : 14,
                    bold: true,
                    alignment: "center",
                    margin: [0, 8, 0, 8],
                    color: "#111827",
                  },
                ]
              : [
                  {
                    text: params.kopText?.trim() || "PT GHINA MULTI PRIMA",
                    fontSize: params.kopText ? 10 : 14,
                    bold: true,
                    alignment: "center",
                    margin: [0, 8, 0, 8],
                    color: "#111827",
                  },
                ],
          ],
        },
        layout: {
          hLineWidth: () => 1,
          vLineWidth: () => 1,
          hLineColor: () => "#9ca3af",
          vLineColor: () => "#9ca3af",
        },
        margin: [0, 0, 0, 10],
      };

  const lh = params.letterhead;
  const contactObj = params.contact;
  const contactLines = contactObj
    ? [
        ...(contactObj.phone?.trim() || contactObj.whatsapp?.trim() || contactObj.email?.trim() || contactObj.website?.trim()
          ? [{ text: "Untuk pertanyaan lebih lanjut bisa hubungi kami melalui :\n", fontSize: 9 }]
          : []),
        ...(contactObj.phone?.trim() ? [{ text: `Telp    : ${contactObj.phone.trim()}\n`, fontSize: 9 }] : []),
        ...(contactObj.whatsapp?.trim() ? [{ text: `WA      : ${contactObj.whatsapp.trim()}\n`, fontSize: 9 }] : []),
        ...(contactObj.email?.trim() ? [{ text: `Email  : ${contactObj.email.trim()}\n`, fontSize: 9, color: "#1d4ed8" }] : []),
        ...(contactObj.website?.trim() ? [{ text: `${contactObj.website.trim()}\n\n`, fontSize: 9, bold: true, color: "#1d4ed8" }] : [{ text: "\n", fontSize: 9 }]),
      ]
    : lh && (lh.phone || lh.email || lh.website)
      ? [
          { text: "Untuk pertanyaan lebih lanjut bisa hubungi kami melalui :\n", fontSize: 9 },
          ...(lh.phone ? [{ text: `Telp    : ${lh.phone}\n`, fontSize: 9 }] : []),
          ...(lh.email ? [{ text: `Email  : ${lh.email}\n`, fontSize: 9, color: "#1d4ed8" }] : []),
          ...(lh.website ? [{ text: `${lh.website}\n\n`, fontSize: 9, bold: true, color: "#1d4ed8" }] : [{ text: "\n", fontSize: 9 }]),
        ]
      : [
          { text: "Untuk pertanyaan lebih lanjut bisa hubungi kami melalui :\n", fontSize: 9 },
          { text: "Telp    : 021 2284 3608\n", fontSize: 9 },
          { text: "WA      : 0859 5959 8852 / 0821 2345 9144\n", fontSize: 9 },
          { text: "Email  : cs@ghinamultiprima.co.id\n", fontSize: 9, color: "#1d4ed8" },
          { text: "www.ghinamultiprima.co.id\n\n", fontSize: 9, bold: true, color: "#1d4ed8" },
        ];

  const docDefinition: Record<string, unknown> = {
    pageSize: "A4",
    pageMargins: [35, 30, 35, 30],
    ...(Object.keys(images).length > 0 ? { images } : {}),
    content: [
      kopBlock,
      // Tanggal Kanan
      {
        text: dateStr,
        fontSize: 10,
        bold: true,
        alignment: "right",
        margin: [0, 0, 0, 6],
      },
      // Kepada Yth
      {
        text: [
          { text: "Kepada Yth.\n", bold: true, fontSize: 10 },
          { text: `${params.customerName || cfg.recipientFallback}\n`, bold: true, fontSize: 10 },
          { text: `${params.customerAddress?.trim() || "Di Tempat"}\n\n`, bold: true, fontSize: 10 },
        ],
        margin: [0, 0, 0, 2],
      },
      // Subject & Document No
      {
        text: [
          { text: `Subject : ${subjectText}\n`, bold: true, fontSize: 10 },
          { text: `${cfg.numberLabel} : ${params.quoteNo}\n\n`, bold: true, fontSize: 10 },
        ],
        margin: [0, 0, 0, 2],
      },
      // Pembuka
      {
        text: [
          { text: "Dengan hormat,\n", fontSize: 10 },
          { text: `${introText}\n\n`, fontSize: 10 },
        ],
        margin: [0, 0, 0, 4],
      },
      // Tabel Items
      {
        table: {
          headerRows: 1,
          widths: [24, "*", 30, 45, 75, 75],
          body: tableBody,
        },
        layout: {
          hLineWidth: (i: number, node: any) =>
            i === 0 || i === 1 || i === node.table.body.length ? 1 : 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => "#000000",
          vLineColor: () => "#000000",
        },
        margin: [0, 0, 0, 10],
      },
      // Notes
      ...(notesList.length > 0
        ? [
            {
              text: "Notes:",
              fontSize: 10,
              bold: true,
              margin: [0, 4, 0, 2],
            },
            ...notesList.map((n) => {
              const isBankInfo = /^(pembayaran|bank|no\.\s*rek|nama|alamat|bekasi)/i.test(n.trim());
              return {
                text: isBankInfo ? n : `• ${n}`,
                fontSize: 9,
                margin: [isBankInfo ? 4 : 10, 1, 0, 1],
                bold: /^(pembayaran|nama)/i.test(n.trim()),
              };
            }),
          ]
        : []),
      // Kontak
      {
        text: contactLines,
        margin: [0, 6, 0, 4],
      },
      // Penutup & TTD
      {
        text: params.closingText?.trim() || cfg.defaultClosing,
        fontSize: 9,
        margin: [0, 0, 0, 10],
      },
      {
        columns: [
          {
            width: 150,
            stack: [
              { text: "TTD,\n\n\n\n", fontSize: 9 },
              {
                text: params.signerName || params.letterhead?.signatoryName || "Nama Penandatangan",
                fontSize: 10,
                bold: true,
                decoration: "underline",
              },
              ...(params.signerTitle?.trim() || params.letterhead?.signatoryTitle
                ? [
                    {
                      text: (params.signerTitle?.trim() || params.letterhead?.signatoryTitle) as string,
                      fontSize: 9,
                      margin: [0, 2, 0, 0],
                    },
                  ]
                : []),
            ],
          },
        ],
      },
    ],
  };

  return renderPdf(docDefinition);
}

