export const NOW = new Date("2026-10-08T14:00:00+07:00");

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export function rupiah(n: number | undefined | null): string {
  const v = Math.round(Number(n ?? 0));
  const s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${v < 0 ? "-" : ""}Rp ${s}`;
}

export function rupiahShort(n: number): string {
  if (n >= 1_000_000_000) return `Rp ${(n / 1_000_000_000).toFixed(1).replace(".", ",")} M`;
  if (n >= 1_000_000) return `Rp ${Math.round(n / 1_000_000)} jt`;
  return rupiah(n);
}

export function number(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function formatThousands(val: number | string | undefined | null): string {
  if (val == null || val === "") return "";
  const cleaned = String(val).replace(/\D/g, "");
  if (!cleaned) return "";
  return cleaned.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/**
 * Format angka harga satuan dengan dukungan desimal Indonesia (koma `,`, maks 4 digit).
 * Contoh: 121564.6667 → "121.564,6667", 100000 → "100.000", "121564," → "121.564,"
 */
export function formatDecimalId(val: number | string | undefined | null, maxDecimals = 4): string {
  if (val == null || val === "") return "";
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return "";
    const rounded = Math.round((val + Number.EPSILON) * Math.pow(10, maxDecimals)) / Math.pow(10, maxDecimals);
    const [intRaw = "0", decRaw = ""] = String(rounded).split(".");
    const intFmt = intRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return decRaw ? `${intFmt},${decRaw}` : intFmt;
  }
  const str = String(val).trim();
  if (!str) return "";
  // Jika sudah berisi koma (format Indonesia), pisahkan integer & desimal
  const commaIdx = str.indexOf(",");
  let intPart = "";
  let decPart = "";
  let hasDecimalSep = false;
  if (commaIdx >= 0) {
    hasDecimalSep = true;
    intPart = str.slice(0, commaIdx).replace(/\D/g, "");
    decPart = str.slice(commaIdx + 1).replace(/\D/g, "").slice(0, maxDecimals);
  } else if (/^\d+\.\d{1,4}$/.test(str)) {
    // Angka desimal JS murni seperti "121564.6667" (bukan pemisah ribuan)
    hasDecimalSep = true;
    const [i, d] = str.split(".");
    intPart = (i || "0").replace(/\D/g, "");
    decPart = (d || "").replace(/\D/g, "").slice(0, maxDecimals);
  } else {
    intPart = str.replace(/\D/g, "");
  }
  if (!intPart && !hasDecimalSep) return "";
  const intFmt = (intPart || "0").replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return hasDecimalSep ? `${intFmt},${decPart}` : intFmt;
}

/**
 * Parse input harga satuan Indonesia ("121.564,6667" atau "121564.6667") menjadi number presisi 4 desimal.
 */
export function parseDecimalId(val: number | string | undefined | null, maxDecimals = 4): number {
  if (val == null || val === "") return 0;
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return 0;
    const factor = Math.pow(10, maxDecimals);
    return Math.round((val + Number.EPSILON) * factor) / factor;
  }
  const str = String(val).trim();
  if (!str) return 0;
  let normalized = "";
  if (str.includes(",")) {
    const [intRaw = "", decRaw = ""] = str.split(",");
    normalized = `${intRaw.replace(/\D/g, "") || "0"}.${decRaw.replace(/\D/g, "").slice(0, maxDecimals)}`;
  } else if (/^\d+\.\d{1,4}$/.test(str)) {
    normalized = str;
  } else {
    normalized = str.replace(/\D/g, "");
  }
  const n = Number(normalized);
  if (!Number.isFinite(n)) return 0;
  const factor = Math.pow(10, maxDecimals);
  return Math.round((n + Number.EPSILON) * factor) / factor;
}

/** Hitung harga satuan dari subtotal baris (Rupiah utuh) dibagi qty dengan presisi 4 desimal. */
export function unitPriceFromSubtotal(subtotal: number, qty: number): number {
  const q = Number(qty);
  const sub = Number(subtotal);
  if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(sub)) return 0;
  return Math.round((sub / q + Number.EPSILON) * 10_000) / 10_000;
}

/** Format Rupiah untuk harga satuan: tampilkan maks 2 desimal hanya jika pecahan, tanpa ",00" jika bulat. */
export function rupiahUnit(n: number | undefined | null): string {
  const v = Number(n ?? 0);
  if (!Number.isFinite(v)) return "Rp 0";
  const rounded2 = Math.round((v + Number.EPSILON) * 100) / 100;
  const isWhole = Math.abs(rounded2 - Math.round(rounded2)) < 0.001;
  if (isWhole) return rupiah(Math.round(rounded2));
  const [intRaw = "0", decRaw = ""] = Math.abs(rounded2).toFixed(2).split(".");
  const intFmt = intRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const trimDec = decRaw.replace(/0+$/, "");
  return `${rounded2 < 0 ? "-" : ""}Rp ${intFmt}${trimDec ? `,${trimDec}` : ""}`;
}

/** "2026-10-08" -> "8 Okt 2026" */
export function tanggal(iso?: string): string {
  if (!iso) return "-";
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00+07:00` : iso);
  if (isNaN(d.getTime())) return iso;
  const wib = new Date(d.getTime() + 7 * 3600_000);
  return `${wib.getUTCDate()} ${BULAN[wib.getUTCMonth()]} ${wib.getUTCFullYear()}`;
}

export function jam(iso: string): string {
  const d = new Date(iso);
  const wib = new Date(d.getTime() + 7 * 3600_000);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${p(wib.getUTCHours())}:${p(wib.getUTCMinutes())}`;
}

export function tanggalJam(iso: string): string {
  return `${tanggal(iso)}, ${jam(iso)}`;
}

export function waktuRelatif(iso: string): string {
  const diff = (NOW.getTime() - new Date(iso).getTime()) / 60000;
  if (diff < 1) return "baru saja";
  if (diff < 60) return `${Math.round(diff)} menit lalu`;
  if (diff < 1440) return `${Math.round(diff / 60)} jam lalu`;
  const days = Math.round(diff / 1440);
  return days === 1 ? "kemarin" : `${days} hari lalu`;
}

export function kelompokHari(iso: string): "Hari ini" | "Kemarin" | "Sebelumnya" {
  const diff = (NOW.getTime() - new Date(iso).getTime()) / 86400000;
  if (diff < 1) return "Hari ini";
  if (diff < 2) return "Kemarin";
  return "Sebelumnya";
}

export function daysFromNow(offset: number): string {
  return new Date(NOW.getTime() + offset * 86400000).toISOString().slice(0, 10);
}

export function hoursAgo(h: number): string {
  return new Date(NOW.getTime() - h * 3600_000).toISOString();
}

/** Bersihkan nomor HP menjadi format standar internasional 628xxx (tanpa +, tanpa spasi) */
export function cleanPhone(raw?: string | null): string {
  if (!raw) return "";
  let digits = String(raw).replace(/\D/g, "");
  if (digits.startsWith("0")) {
    digits = "62" + digits.slice(1);
  } else if (digits.startsWith("8")) {
    digits = "62" + digits;
  }
  return digits;
}

/** Format tampilan nomor telepon: +62 812-3456-7890 */
export function formatPhone(raw?: string | null): string {
  const p = cleanPhone(raw);
  if (!p) return raw ? String(raw) : "-";
  if (p.startsWith("62") && p.length >= 10) {
    const rest = p.slice(2);
    const p1 = rest.slice(0, 3);
    const p2 = rest.slice(3, 7);
    const p3 = rest.slice(7);
    return `+62 ${p1}-${p2}${p3 ? `-${p3}` : ""}`;
  }
  return `+${p}`;
}

/** Buat link WhatsApp langsung: https://wa.me/628xxx */
export function waLink(raw?: string | null): string {
  const p = cleanPhone(raw);
  return p ? `https://wa.me/${p}` : "";
}

/** Urutkan data secara menurun (terbaru ke terlama) berdasarkan tanggal/waktu, dengan fallback ke numeric ID */
export function compareDesc(a: any, b: any): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;

  // 1. Ekstrak timestamp/tanggal
  const dateA = a.createdAt || a.tanggal || a.dibuat || a.waktu || a.jadwal || a.mulai || a.date || a.updatedAt;
  const dateB = b.createdAt || b.tanggal || b.dibuat || b.waktu || b.jadwal || b.mulai || b.date || b.updatedAt;

  if (dateA && dateB) {
    const timeA = new Date(dateA).getTime();
    const timeB = new Date(dateB).getTime();
    if (!isNaN(timeA) && !isNaN(timeB) && timeA !== timeB) {
      return timeB - timeA; // terbaru di atas
    }
    if (String(dateA) !== String(dateB)) {
      const cmp = String(dateB).localeCompare(String(dateA));
      if (cmp !== 0) return cmp;
    }
  } else if (dateA && !dateB) {
    return -1;
  } else if (!dateA && dateB) {
    return 1;
  }

  // 2. Ekstrak numeric ID
  const rawIdA = a.rawId ?? a.id;
  const rawIdB = b.rawId ?? b.id;
  const numA = Number(String(rawIdA ?? "").replace(/\D/g, "")) || 0;
  const numB = Number(String(rawIdB ?? "").replace(/\D/g, "")) || 0;
  if (numA !== numB) {
    return numB - numA;
  }

  // 3. Fallback string ID
  return String(rawIdB ?? "").localeCompare(String(rawIdA ?? ""), undefined, { numeric: true });
}

