import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  DEFAULT_COMPANY_NAME,
  DEFAULT_COMPANY_TAGLINE,
  type ResolvedLetterhead,
} from "../letterhead/letterhead.service.js";
import { DOCUMENT_TYPES, type GenerateDocumentDto } from "./document-types.js";
import { buildUnifiedDocDefinition, buildUnifiedDocumentPdf } from "./document-pdf.builder.js";
import { buildUnifiedDocumentExcel } from "./document-excel.builder.js";

const SAMPLE_LH: ResolvedLetterhead = {
  companyName: DEFAULT_COMPANY_NAME,
  tagline: DEFAULT_COMPANY_TAGLINE,
  address: "Jl. Raya Bekasi No. 10",
  phone: "021-888888",
  email: "info@ghinamultiprima.co.id",
  website: "ghinamultiprima.co.id",
  npwp: "01.234.567.8-901.000",
  city: "Bekasi",
  bankName: "BCA",
  bankAccount: "1234567890",
  bankHolder: DEFAULT_COMPANY_NAME,
  signatoryName: "Budi",
  signatoryTitle: "Direktur",
  poTerms: "",
};

function makeDto(docType: GenerateDocumentDto["docType"], overrides: Partial<GenerateDocumentDto> = {}): GenerateDocumentDto {
  return {
    docType,
    docNumber: `DOC/${docType.toUpperCase()}/2026/12/001`,
    dateText: "2026-12-03",
    city: "Bekasi",
    partyLeft: { company: "PT Pelanggan Contoh", pic: "Andi", address: "Jakarta" },
    partyRight: { company: "Gudang Utama", pic: "Rina", address: "Bekasi" },
    items: [
      { sku: "SKU-1", description: "Kamera CCTV 4MP", serialNumber: "SN-001", qty: 2, unit: "Unit", unitPrice: 750000, condition: "Baik" },
      { sku: "SKU-2", description: "Kabel RJ45", serialNumber: "", qty: 10, unit: "Pcs", unitPrice: 15000, condition: "Baik" },
    ],
    ppnRate: 11,
    notes: ["Catatan contoh satu", "Catatan contoh dua"],
    ...overrides,
  };
}

describe("Unified Document PDF & Excel Builders", () => {
  it("menghasilkan PDF dan XLSX valid untuk semua 7 jenis dokumen tanpa nomor halaman di footer", async () => {
    for (const docType of DOCUMENT_TYPES) {
      const dto = makeDto(docType);
      const def = buildUnifiedDocDefinition(dto, SAMPLE_LH);
      expect(def.footer).toBeUndefined();

      const pdfBuf = await buildUnifiedDocumentPdf(dto, SAMPLE_LH);
      expect(pdfBuf.subarray(0, 5).toString("utf8")).toBe("%PDF-");

      const xlsxBuf = await buildUnifiedDocumentExcel(dto, SAMPLE_LH);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(xlsxBuf as unknown as ArrayBuffer);
      expect(wb.worksheets.length).toBe(1);
    }
  });

  it("tetap memunculkan kolom Serial Number dengan sel kosong bila barang tidak memiliki SN", () => {
    const dto = makeDto("surat-jalan", {
      showSerialColumn: true,
      items: [{ description: "Kabel UTP", serialNumber: "", qty: 5, unit: "Roll", remark: "Utuh" }],
    });
    const def = buildUnifiedDocDefinition(dto, SAMPLE_LH);
    const content = def.content as Array<Record<string, unknown>>;
    const itemsTable = content.find((n) => {
      const t = n.table as { headerRows?: number } | undefined;
      return t?.headerRows === 1;
    }) as { table: { body: Array<Array<{ text: string }>> } };

    expect(itemsTable).toBeDefined();
    const headers = itemsTable.table.body[0].map((c) => c.text);
    expect(headers).toContain("Serial Number");
    const snColIdx = headers.indexOf("Serial Number");
    expect(itemsTable.table.body[1][snColIdx].text).toBe("");
  });

  it("menghilangkan kolom Serial Number ketika showSerialColumn=false", () => {
    const dto = makeDto("penawaran", {
      showSerialColumn: false,
      items: [{ description: "Jasa Instalasi", serialNumber: "", qty: 1, unit: "Lot", unitPrice: 2000000 }],
    });
    const def = buildUnifiedDocDefinition(dto, SAMPLE_LH);
    const content = def.content as Array<Record<string, unknown>>;
    const itemsTable = content.find((n) => {
      const t = n.table as { headerRows?: number } | undefined;
      return t?.headerRows === 1;
    }) as { table: { body: Array<Array<{ text: string }>> } };

    const headers = itemsTable.table.body[0].map((c) => c.text);
    expect(headers).not.toContain("Serial Number");
  });

  it("mengatur page break aman untuk dokumen panjang 40 baris (headerRows=1, dontBreakRows=true, unbreakable signatures)", async () => {
    const manyItems = Array.from({ length: 40 }, (_, i) => ({
      sku: `SKU-${i + 1}`,
      description: `Perangkat Jaringan Item #${i + 1}`,
      serialNumber: i % 2 === 0 ? `SN-${1000 + i}` : "",
      qty: 1,
      unit: "Unit",
      unitPrice: 500000,
    }));
    const dto = makeDto("po", { items: manyItems });
    const def = buildUnifiedDocDefinition(dto, SAMPLE_LH);
    const content = def.content as Array<Record<string, unknown>>;
    const itemsTable = content.find((n) => {
      const t = n.table as { headerRows?: number; dontBreakRows?: boolean } | undefined;
      return t?.headerRows === 1;
    }) as { table: { headerRows: number; dontBreakRows: boolean } };

    expect(itemsTable.table.headerRows).toBe(1);
    expect(itemsTable.table.dontBreakRows).toBe(true);
    expect(content[content.length - 1].unbreakable).toBe(true);

    const pdfBuf = await buildUnifiedDocumentPdf(dto, SAMPLE_LH);
    expect(pdfBuf.length).toBeGreaterThan(2000);
  });

  it("mengatur label Ref. SO default dan layout TTD 1/2/3/4 sesuai aturan", () => {
    const invDef = buildUnifiedDocDefinition(makeDto("invoice", { refPoNumber: "SO/2026/12/001" }), SAMPLE_LH);
    const invContent = invDef.content as Array<Record<string, any>>;
    const invText = JSON.stringify(invContent);
    expect(invText).toContain("Ref. SO: ");
    expect(invText).not.toContain("Ref. PO/SPK");
    const invSigCols = invContent[invContent.length - 1].stack[1].columns as Array<Record<string, any>>;
    expect(invSigCols.length).toBe(2);
    expect(invSigCols[0].stack[0].alignment).toBe("left");

    const poDef = buildUnifiedDocDefinition(makeDto("po"), SAMPLE_LH);
    const poContent = poDef.content as Array<Record<string, any>>;
    const poSigCols = poContent[poContent.length - 1].stack[1].columns as Array<Record<string, any>>;
    expect(poSigCols.length).toBe(3);
    expect(JSON.stringify(poSigCols)).toContain("Procurement");
    expect(JSON.stringify(poSigCols)).toContain("Finance");

    const stDef = buildUnifiedDocDefinition(makeDto("serah-terima"), SAMPLE_LH);
    const stContent = stDef.content as Array<Record<string, any>>;
    const stSigCols = stContent[stContent.length - 1].stack[1].columns as Array<Record<string, any>>;
    expect(stSigCols.length).toBe(5);

    const penDef = buildUnifiedDocDefinition(makeDto("penawaran"), SAMPLE_LH);
    const penContent = penDef.content as Array<Record<string, any>>;
    expect(JSON.stringify(penContent[penContent.length - 1])).toContain("Sales");
  });
});
