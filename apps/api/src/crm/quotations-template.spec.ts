import { describe, it, expect, vi } from "vitest";
import ExcelJS from "exceljs";
import { QuotationsService } from "./quotations.service.js";
import type { ResolvedLetterhead } from "../common/letterhead/letterhead.service.js";

// 1x1 PNG transparan valid untuk simulasi gambar kop surat yang diunggah
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

function makeLetterhead(): ResolvedLetterhead {
  return {
    companyName: "CV. GHINA MULTI PRIMA",
    tagline: "",
    address: "Jl. Bintara Jaya VIII",
    city: "Bekasi",
    phone: "08778888480",
    email: "contact@ghinamultiprima.com",
    website: "",
    npwp: "",
    bankName: "",
    bankAccount: "",
    bankHolder: "",
    signatoryName: "",
    signatoryTitle: "",
    poTerms: "",
    accentColor: "#0f766e",
    letterheadImage: {
      buffer: TINY_PNG,
      ext: "png",
      dataUrl: `data:image/png;base64,${TINY_PNG.toString("base64")}`,
      width: 600,
      height: 120,
    },
  };
}

function makeService() {
  const resolveLetterhead = vi.fn().mockResolvedValue(makeLetterhead());
  const prisma = {
    main: {
      quotation: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
      lead: {
        findUnique: vi.fn().mockResolvedValue({
          id: 10,
          name: "Pengadaan Access Control & CCTV Gedung",
          estimatedValue: 125_000_000,
          customer: { name: "PT Integrasi Sistem Solusindo" },
          owner: { name: "Sales A" },
        }),
      },
    },
  };
  const docnum = { suggest: vi.fn().mockResolvedValue("PNW/2026/12/002") };
  const settings = {
    getCompanyProfile: vi.fn().mockResolvedValue({
      name: "CV. GHINA MULTI PRIMA",
      address: "Jl. Bintara Jaya VIII",
      phone: "08778888480",
      email: "contact@ghinamultiprima.com",
      logoFileId: null,
    }),
  };

  const svc = new QuotationsService(
    prisma as never,
    {} as never,
    {} as never,
    docnum as never,
    {} as never,
    {} as never,
    {} as never,
    settings as never,
    { resolve: resolveLetterhead } as never,
  );
  return { svc, resolveLetterhead };
}

describe("QuotationsService.exportTemplateExcel letterhead", () => {
  it("menyertakan kop surat / header image saat lead belum punya penawaran", async () => {
    const { svc, resolveLetterhead } = makeService();
    const { buffer } = await svc.exportTemplateExcel({ leadId: 10 });

    expect(resolveLetterhead).toHaveBeenCalledTimes(1);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as never);
    const ws = wb.getWorksheet("Penawaran");
    expect(ws).toBeDefined();
    expect(ws!.getImages().length).toBeGreaterThan(0);
  });

  it("menyertakan kop surat / header image saat unduh template tanpa leadId", async () => {
    const { svc, resolveLetterhead } = makeService();
    const { buffer } = await svc.exportTemplateExcel({ customer: "PT Contoh" });

    expect(resolveLetterhead).toHaveBeenCalledTimes(1);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as never);
    const ws = wb.getWorksheet("Penawaran");
    expect(ws).toBeDefined();
    expect(ws!.getImages().length).toBeGreaterThan(0);

    // Pastikan Subject & Intro di-merge ke F dan wrapText aktif
    expect(ws!.getCell("A11").alignment?.wrapText).toBe(true);
    expect(ws!.getCell("A15").alignment?.wrapText).toBe(true);
    expect(ws!.getCell("F15").master.address).toBe("A15");

    // Pastikan TOTAL, PPN (meski nilai awal 0), dan GRAND TOTAL memakai formula aktif
    const totalCell = ws!.getCell("F19").value as { formula?: string };
    const ppnCell = ws!.getCell("F20").value as { formula?: string };
    const grandCell = ws!.getCell("F21").value as { formula?: string };
    expect(totalCell?.formula).toBe("SUM(F18:INDEX(F:F,ROW()-1))");
    expect(ppnCell?.formula).toBe("ROUND(F19*0.11,0)");
    expect(grandCell?.formula).toBe("F19+F20");

    // Pastikan semua sel nominal (Harga, Total, TOTAL, PPN, GRAND TOTAL) memakai format Rupiah ("Rp")
    expect(ws!.getCell("E18").numFmt).toContain("Rp");
    expect(ws!.getCell("F18").numFmt).toContain("Rp");
    expect(ws!.getCell("F19").numFmt).toContain("Rp");
    expect(ws!.getCell("F20").numFmt).toContain("Rp");
    expect(ws!.getCell("F21").numFmt).toContain("Rp");
  });
});
