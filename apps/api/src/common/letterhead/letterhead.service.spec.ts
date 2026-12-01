import { describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import {
  LetterheadService,
  buildPdfLetterhead,
  inspectImageBuffer,
  type ResolvedLetterhead,
} from "./letterhead.service.js";
import { buildQuotationPdf, buildQuotationXlsx, parseQuotationXlsx } from "../../crm/quotation-excel.js";

// PNG 1x1 valid (header IHDR width=1, height=1)
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

describe("LetterheadService & unified document export", () => {
  it("inspectImageBuffer membaca format & dimensi PNG dengan benar", () => {
    const info = inspectImageBuffer(TINY_PNG);
    expect(info).toEqual({ ext: "png", mime: "image/png", width: 1, height: 1 });
    expect(inspectImageBuffer(Buffer.from("not-an-image"))).toBeNull();
  });

  it("prioritas 1: memilih mode banner bila company.letterhead_file_id tersedia", async () => {
    const settings = {
      getCompanyProfile: vi.fn().mockResolvedValue({
        name: "PT Ghina Multi Prima",
        tagline: "IT & Security",
        address: "Bekasi",
        phone: "021-22843608",
        email: "cs@ghinamultiprima.co.id",
        website: "www.ghinamultiprima.co.id",
        npwp: "",
        city: "Bekasi",
        bankName: "BCA",
        bankAccount: "1234567890",
        bankHolder: "PT Ghina Multi Prima",
        signatoryName: "Direktur",
        signatoryTitle: "Direktur Utama",
        letterheadFileId: "42",
        logoFileId: "10",
        stampFileId: "",
        poTerms: "",
      }),
    };
    const upload = {
      read: vi.fn().mockResolvedValue({ buffer: TINY_PNG }),
    };

    const svc = new LetterheadService(settings as any, upload as any);
    const resolved = await svc.resolve();

    expect(resolved.mode).toBe("banner");
    expect(upload.read).toHaveBeenCalledWith(42);
    expect(resolved.imageDataUrl).toMatch(/^data:image\/png;base64,/);

    const pdfHead = buildPdfLetterhead(resolved);
    expect(pdfHead.images.kopBanner).toBeDefined();
  });

  it("menghasilkan template XLSX kosongan dengan nomor dokumen, kop banner, rumus aktif, dan notes untuk PO/SO/Invoice/Quotation", async () => {
    const letterhead: ResolvedLetterhead = {
      mode: "banner",
      imageBuffer: TINY_PNG,
      imageExt: "png",
      imageDataUrl: `data:image/png;base64,${TINY_PNG.toString("base64")}`,
      imageWidth: 800,
      imageHeight: 120,
      companyName: "PT Ghina Multi Prima",
      tagline: "",
      address: "Bekasi",
      phone: "021-22843608",
      email: "cs@ghinamultiprima.co.id",
      website: "www.ghinamultiprima.co.id",
      npwp: "",
      city: "Bekasi",
      bankName: "",
      bankAccount: "",
      bankHolder: "PT Ghina Multi Prima",
      signatoryName: "Purchasing",
      signatoryTitle: "Procurement",
      kopText: "PT GHINA MULTI PRIMA",
    };

    const buf = await buildQuotationXlsx({
      docType: "PO",
      quoteNo: "PO/2026/12/001",
      date: "2026-12-01T04:00:00.000Z",
      letterhead,
      contact: {
        phone: "021-9999-8888",
        whatsapp: "0812-3456-7890",
        email: "po@ghinamultiprima.co.id",
        website: "erp.ghinamultiprima.co.id",
      },
      signerName: "Budi Santoso",
      signerTitle: "Kepala Procurement",
      blankItems: true,
      notes: ["Barang dikirim sesuai jadwal", "Lampirkan surat jalan asli"],
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as any);
    const ws = wb.getWorksheet("Purchase Order");
    expect(ws).toBeDefined();
    expect(ws!.getImages().length).toBe(1);
    expect(String(ws!.getCell("A12").value)).toContain("PO No. : PO/2026/12/001");
    // Baris item 18..25 kosong (item, qty, satuan, harga = null) dengan rumus aktif di kolom F
    expect(ws!.getCell("B18").value).toBeNull();
    expect(ws!.getCell("C18").value).toBeNull();
    expect(ws!.getCell("E18").value).toBeNull();
    expect((ws!.getCell("F18").value as { formula?: string })?.formula).toContain("C18*E18");
    // Notes, kontak kustom, dan penandatangan tercetak di bawah tabel
    const allTexts: string[] = [];
    ws!.eachRow((r) => {
      r.eachCell((c) => {
        if (typeof c.value === "string") allTexts.push(c.value);
      });
    });
    expect(allTexts.some((t) => t.includes("Barang dikirim sesuai jadwal"))).toBe(true);
    expect(allTexts.some((t) => t.includes("021-9999-8888"))).toBe(true);
    expect(allTexts.some((t) => t.includes("0812-3456-7890"))).toBe(true);
    expect(allTexts.some((t) => t.includes("erp.ghinamultiprima.co.id"))).toBe(true);
    expect(allTexts.some((t) => t.includes("Budi Santoso"))).toBe(true);
  });

  it("output XLSX Quotation aktual tetap kompatibel dengan parseQuotationXlsx & PDF dapat dirender", async () => {
    const letterhead: ResolvedLetterhead = {
      mode: "text-only",
      companyName: "PT Ghina Multi Prima",
      tagline: "Security & IT Solutions",
      address: "Bekasi",
      phone: "021-22843608",
      email: "cs@ghinamultiprima.co.id",
      website: "www.ghinamultiprima.co.id",
      npwp: "",
      city: "Bekasi",
      bankName: "",
      bankAccount: "",
      bankHolder: "PT Ghina Multi Prima",
      signatoryName: "Sales",
      signatoryTitle: "Account Executive",
      kopText: "PT GHINA MULTI PRIMA\nSecurity & IT Solutions\nBekasi",
    };

    const xlsxBuf = await buildQuotationXlsx({
      docType: "QUOTATION",
      quoteNo: "PNW/2026/12/007",
      date: "2026-12-01T04:00:00.000Z",
      customerName: "PT Contoh Klien",
      letterhead,
      items: [{ id: "1", item: "Kamera CCTV 4MP", qty: 2, satuan: "Unit", harga: 1500000 }],
      notes: ["Penawaran berlaku 30 hari"],
    });
    const parsed = await parseQuotationXlsx(xlsxBuf);
    expect(parsed.items.length).toBe(1);
    expect(parsed.items[0]?.item).toContain("Kamera CCTV 4MP");
    expect(parsed.total).toBe(3000000);

    const pdfBuf = await buildQuotationPdf({
      docType: "SO",
      quoteNo: "SO/2026/12/009",
      date: "2026-12-01T04:00:00.000Z",
      customerName: "PT Contoh Klien",
      letterhead,
      items: [{ id: "1", item: "Instalasi CCTV", qty: 1, satuan: "Lot", harga: 5000000 }],
      notes: ["Mohon konfirmasi pesanan"],
    });
    expect(pdfBuf.subarray(0, 5).toString("utf8")).toBe("%PDF-");
  });
});
