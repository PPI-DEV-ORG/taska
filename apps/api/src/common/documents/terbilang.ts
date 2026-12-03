const SATUAN = [
  "",
  "satu",
  "dua",
  "tiga",
  "empat",
  "lima",
  "enam",
  "tujuh",
  "delapan",
  "sembilan",
  "sepuluh",
  "sebelas",
];

function terbilangInt(n: number): string {
  const num = Math.floor(Math.abs(n));
  if (num === 0) return "";
  if (num < 12) return SATUAN[num] ?? "";
  if (num < 20) return `${terbilangInt(num - 10)} belas`;
  if (num < 100) {
    const rest = num % 10;
    return `${terbilangInt(Math.floor(num / 10))} puluh${rest ? ` ${terbilangInt(rest)}` : ""}`;
  }
  if (num < 200) {
    const rest = num - 100;
    return `seratus${rest ? ` ${terbilangInt(rest)}` : ""}`;
  }
  if (num < 1000) {
    const rest = num % 100;
    return `${terbilangInt(Math.floor(num / 100))} ratus${rest ? ` ${terbilangInt(rest)}` : ""}`;
  }
  if (num < 2000) {
    const rest = num - 1000;
    return `seribu${rest ? ` ${terbilangInt(rest)}` : ""}`;
  }
  if (num < 1_000_000) {
    const rest = num % 1000;
    return `${terbilangInt(Math.floor(num / 1000))} ribu${rest ? ` ${terbilangInt(rest)}` : ""}`;
  }
  if (num < 1_000_000_000) {
    const rest = num % 1_000_000;
    return `${terbilangInt(Math.floor(num / 1_000_000))} juta${rest ? ` ${terbilangInt(rest)}` : ""}`;
  }
  if (num < 1_000_000_000_000) {
    const rest = num % 1_000_000_000;
    return `${terbilangInt(Math.floor(num / 1_000_000_000))} miliar${rest ? ` ${terbilangInt(rest)}` : ""}`;
  }
  const rest = num % 1_000_000_000_000;
  return `${terbilangInt(Math.floor(num / 1_000_000_000_000))} triliun${rest ? ` ${terbilangInt(rest)}` : ""}`;
}

/** Konversi angka Rupiah bulat menjadi kalimat terbilang bahasa Indonesia. */
export function terbilangRupiah(amount: number): string {
  if (!Number.isFinite(amount)) return "Nol rupiah";
  const rounded = Math.round(amount);
  if (rounded === 0) return "Nol rupiah";
  const prefix = rounded < 0 ? "Minus " : "";
  const words = terbilangInt(Math.abs(rounded)).replace(/\s+/g, " ").trim();
  const capitalized = words.charAt(0).toUpperCase() + words.slice(1);
  return `${prefix}${capitalized} rupiah`;
}
