import { Injectable } from "@nestjs/common";
import type ExcelJS from "exceljs";
import { SettingsService, type CompanyProfile } from "../../settings/settings.service.js";
import { UploadService } from "../../upload/upload.service.js";

export interface ResolvedLetterhead {
  mode: "banner" | "logo-text" | "text-only";
  imageBuffer?: Buffer;
  imageExt?: "png" | "jpeg";
  imageDataUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  companyName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  npwp: string;
  city: string;
  bankName: string;
  bankAccount: string;
  bankHolder: string;
  signatoryName: string;
  signatoryTitle: string;
  kopText: string;
}

/** Deteksi format & dimensi PNG/JPEG langsung dari header biner tanpa dependency tambahan. */
export function inspectImageBuffer(buf: Buffer): {
  ext: "png" | "jpeg";
  mime: string;
  width?: number;
  height?: number;
} | null {
  if (!buf || buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A; IHDR width @ 16..19, height @ 20..23
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    const width = buf.length >= 24 ? buf.readUInt32BE(16) : undefined;
    const height = buf.length >= 24 ? buf.readUInt32BE(20) : undefined;
    return { ext: "png", mime: "image/png", width, height };
  }

  // JPEG: FF D8
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    let width: number | undefined;
    let height: number | undefined;
    while (offset + 8 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      offset += 2;
      // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        height = buf.readUInt16BE(offset + 3);
        width = buf.readUInt16BE(offset + 5);
        break;
      }
      const len = buf.readUInt16BE(offset);
      if (len < 2) break;
      offset += len;
    }
    return { ext: "jpeg", mime: "image/jpeg", width, height };
  }

  return null;
}

export function formatCompanyKopText(profile: Pick<CompanyProfile, "name" | "tagline" | "address" | "phone" | "email" | "website">): string {
  const name = profile.name?.trim() || "PT Ghina Multi Prima";
  const lines: string[] = [name.toUpperCase()];
  if (profile.tagline?.trim()) lines.push(profile.tagline.trim());
  if (profile.address?.trim()) lines.push(profile.address.trim());
  const contacts = [
    profile.phone?.trim() ? `Telp: ${profile.phone.trim()}` : "",
    profile.email?.trim() ? `Email: ${profile.email.trim()}` : "",
    profile.website?.trim() ? profile.website.trim() : "",
  ].filter(Boolean);
  if (contacts.length > 0) lines.push(contacts.join("  |  "));
  return lines.join("\n");
}

/** Bangun blok kop surat seragam untuk pdfmake. */
export function buildPdfLetterhead(letterhead: ResolvedLetterhead): {
  block: Record<string, unknown>;
  images: Record<string, string>;
} {
  const images: Record<string, string> = {};
  const contactLine = [
    letterhead.phone ? `Telp: ${letterhead.phone}` : "",
    letterhead.email ? `Email: ${letterhead.email}` : "",
    letterhead.website ? letterhead.website : "",
  ]
    .filter(Boolean)
    .join("  |  ");

  if (letterhead.mode === "banner" && letterhead.imageDataUrl) {
    images.kopBanner = letterhead.imageDataUrl;
    return {
      images,
      block: {
        stack: [
          {
            image: "kopBanner",
            fit: [525, 105],
            alignment: "center",
            margin: [0, 0, 0, 6],
          },
          {
            canvas: [{ type: "line", x1: 0, y1: 0, x2: 525, y2: 0, lineWidth: 1.5, lineColor: "#111827" }],
          },
        ],
        margin: [0, 0, 0, 10],
      },
    };
  }

  const textStack: Record<string, unknown>[] = [
    { text: letterhead.companyName.toUpperCase(), fontSize: 13, bold: true, color: "#111827" },
  ];
  if (letterhead.tagline) {
    textStack.push({ text: letterhead.tagline, fontSize: 9, color: "#374151", margin: [0, 1, 0, 0] });
  }
  if (letterhead.address) {
    textStack.push({ text: letterhead.address, fontSize: 8.5, color: "#4b5563", margin: [0, 2, 0, 0] });
  }
  if (contactLine) {
    textStack.push({ text: contactLine, fontSize: 8.5, color: "#4b5563", margin: [0, 1, 0, 0] });
  }

  if (letterhead.mode === "logo-text" && letterhead.imageDataUrl) {
    images.kopLogo = letterhead.imageDataUrl;
    return {
      images,
      block: {
        stack: [
          {
            table: {
              widths: [72, "*"],
              body: [
                [
                  { image: "kopLogo", fit: [64, 54], alignment: "center", margin: [0, 2, 6, 2] },
                  { stack: textStack, alignment: "left", margin: [4, 2, 0, 2] },
                ],
              ],
            },
            layout: "noBorders",
            margin: [0, 0, 0, 6],
          },
          {
            canvas: [{ type: "line", x1: 0, y1: 0, x2: 525, y2: 0, lineWidth: 1.5, lineColor: "#111827" }],
          },
        ],
        margin: [0, 0, 0, 10],
      },
    };
  }

  return {
    images,
    block: {
      stack: [
        {
          stack: textStack.map((item) => ({ ...item, alignment: "center" })),
          margin: [0, 2, 0, 6],
        },
        {
          canvas: [{ type: "line", x1: 0, y1: 0, x2: 525, y2: 0, lineWidth: 1.5, lineColor: "#111827" }],
        },
      ],
      margin: [0, 0, 0, 10],
    },
  };
}

/**
 * Terapkan kop surat resmi ke baris 1..4 worksheet ExcelJS.
 * Posisi tetap di A1:<lastCol>4 agar kompatibel penuh dengan parser upload Excel existing.
 */
export function applyExcelLetterhead(
  wb: ExcelJS.Workbook,
  ws: ExcelJS.Worksheet,
  letterhead: ResolvedLetterhead,
  colCount = 6,
): void {
  const lastColLetter = String.fromCharCode(64 + Math.max(1, Math.min(26, colCount)));

  for (let r = 1; r <= 4; r++) {
    ws.getRow(r).height = letterhead.mode === "banner" ? 26 : 20;
  }

  if (letterhead.mode === "banner" && letterhead.imageBuffer && letterhead.imageExt) {
    ws.mergeCells(`A1:${lastColLetter}4`);
    // Target lebar ~740px (sesuai total lebar kolom A..F ~112 char), tinggi maks 100px
    const maxW = 730;
    const maxH = 98;
    const srcW = letterhead.imageWidth || maxW;
    const srcH = letterhead.imageHeight || maxH;
    const scale = Math.min(maxW / srcW, maxH / srcH, 1);
    const width = Math.max(120, Math.round(srcW * scale));
    const height = Math.max(40, Math.round(srcH * scale));

    const imgId = wb.addImage({
      // ExcelJS runtime menerima Node Buffer secara langsung
      buffer: letterhead.imageBuffer as unknown as ArrayBuffer,
      extension: letterhead.imageExt,
    });
    ws.addImage(imgId, {
      tl: { col: 0, row: 0 },
      ext: { width, height },
    });
  } else if (letterhead.mode === "logo-text" && letterhead.imageBuffer && letterhead.imageExt) {
    ws.mergeCells("A1:A4");
    ws.mergeCells(`B1:${lastColLetter}4`);

    const maxW = 58;
    const maxH = 70;
    const srcW = letterhead.imageWidth || maxW;
    const srcH = letterhead.imageHeight || maxH;
    const scale = Math.min(maxW / srcW, maxH / srcH, 1);
    const width = Math.max(24, Math.round(srcW * scale));
    const height = Math.max(24, Math.round(srcH * scale));

    const imgId = wb.addImage({
      buffer: letterhead.imageBuffer as unknown as ArrayBuffer,
      extension: letterhead.imageExt,
    });
    ws.addImage(imgId, {
      tl: { col: 0.08, row: 0.15 },
      ext: { width, height },
    });

    const kopCell = ws.getCell("B1");
    kopCell.value = letterhead.kopText;
    kopCell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF111827" } };
    kopCell.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
  } else {
    ws.mergeCells(`A1:${lastColLetter}4`);
    const kopCell = ws.getCell("A1");
    kopCell.value = letterhead.kopText;
    kopCell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF111827" } };
    kopCell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  }

  for (let c = 1; c <= colCount; c++) {
    ws.getCell(4, c).border = {
      bottom: { style: "medium", color: { argb: "FF111827" } },
    };
  }
}

@Injectable()
export class LetterheadService {
  constructor(
    private readonly settings: SettingsService,
    private readonly upload: UploadService,
  ) {}

  async resolve(): Promise<ResolvedLetterhead> {
    const profile = await this.settings.getCompanyProfile().catch(
      (): CompanyProfile => ({
        name: "PT Ghina Multi Prima",
        address: "",
        phone: "",
        email: "",
        website: "",
        npwp: "",
        bankName: "",
        bankAccount: "",
        bankHolder: "PT Ghina Multi Prima",
        signatoryName: "Direktur Utama",
        signatoryTitle: "Direktur",
        logoFileId: "",
        stampFileId: "",
        tagline: "",
        city: "Bekasi",
        letterheadFileId: "",
        poTerms: "",
      }),
    );

    const companyName = profile.name?.trim() || "PT Ghina Multi Prima";
    const base: Omit<ResolvedLetterhead, "mode"> = {
      companyName,
      tagline: profile.tagline?.trim() || "",
      address: profile.address?.trim() || "",
      phone: profile.phone?.trim() || "",
      email: profile.email?.trim() || "",
      website: profile.website?.trim() || "",
      npwp: profile.npwp?.trim() || "",
      city: profile.city?.trim() || "Bekasi",
      bankName: profile.bankName?.trim() || "",
      bankAccount: profile.bankAccount?.trim() || "",
      bankHolder: profile.bankHolder?.trim() || companyName,
      signatoryName: profile.signatoryName?.trim() || "",
      signatoryTitle: profile.signatoryTitle?.trim() || "",
      kopText: formatCompanyKopText({ ...profile, name: companyName }),
    };

    // Prioritas 1: Gambar kop surat penuh dari Pengaturan Perusahaan (company.letterhead_file_id)
    const bannerId = Number(profile.letterheadFileId || 0);
    if (bannerId > 0) {
      const loaded = await this.loadImage(bannerId);
      if (loaded) {
        return { ...base, mode: "banner", ...loaded };
      }
    }

    // Prioritas 2: Logo perusahaan + teks identitas resmi (company.logo_file_id)
    const logoId = Number(profile.logoFileId || 0);
    if (logoId > 0) {
      const loaded = await this.loadImage(logoId);
      if (loaded) {
        return { ...base, mode: "logo-text", ...loaded };
      }
    }

    // Prioritas 3: Kop teks terstruktur resmi
    return { ...base, mode: "text-only" };
  }

  private async loadImage(fileId: number): Promise<{
    imageBuffer: Buffer;
    imageExt: "png" | "jpeg";
    imageDataUrl: string;
    imageWidth?: number;
    imageHeight?: number;
  } | null> {
    try {
      const file = await this.upload.read(fileId);
      const info = inspectImageBuffer(file.buffer);
      if (!info) return null;
      return {
        imageBuffer: file.buffer,
        imageExt: info.ext,
        imageDataUrl: `data:${info.mime};base64,${file.buffer.toString("base64")}`,
        imageWidth: info.width,
        imageHeight: info.height,
      };
    } catch {
      return null;
    }
  }
}
