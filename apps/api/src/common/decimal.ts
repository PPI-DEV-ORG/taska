import { Prisma } from "../generated/prisma/client.js";

export const Decimal = Prisma.Decimal;
export type Decimal = Prisma.Decimal;

/** Bulatkan harga satuan ke 4 angka di belakang koma (presisi basis HPP & unit rate). */
export function roundUnitPrice(value: number | string | Decimal | null | undefined): number {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 10_000) / 10_000;
}

/** Hitung harga satuan dari subtotal baris (Rupiah utuh) dibagi qty, presisi 4 desimal. */
export function computeUnitPriceFromSubtotal(subtotal: number, qty: number): number {
  const q = Number(qty);
  const sub = Number(subtotal);
  if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(sub)) return 0;
  return roundUnitPrice(sub / q);
}

/**
 * Hitung total baris dalam Rupiah utuh:
 * - Jika `explicitSubtotal` valid diberikan, pakai angka tersebut (dibulatkan Rupiah utuh).
 * - Jika tidak, hitung `Math.round(qty * unitPrice - discount)` agar tidak ada akumulasi error float.
 */
export function computeLineTotal(
  qty: number,
  unitPrice: number,
  discount = 0,
  explicitSubtotal?: number | null,
): number {
  if (explicitSubtotal != null && Number.isFinite(Number(explicitSubtotal))) {
    return Math.round(Number(explicitSubtotal) + Number.EPSILON);
  }
  const q = Number(qty) || 0;
  const p = Number(unitPrice) || 0;
  const d = Number(discount) || 0;
  return Math.round(q * p - d + Number.EPSILON);
}
