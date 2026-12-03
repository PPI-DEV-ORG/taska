import { describe, expect, it } from "vitest";
import { terbilangRupiah } from "./terbilang.js";

describe("terbilangRupiah", () => {
  it("mengonversi angka nol dan puluhan/ratusan", () => {
    expect(terbilangRupiah(0)).toBe("Nol rupiah");
    expect(terbilangRupiah(11)).toBe("Sebelas rupiah");
    expect(terbilangRupiah(150)).toBe("Seratus lima puluh rupiah");
  });

  it("mengonversi ribuan dan jutaan rupiah", () => {
    expect(terbilangRupiah(1_000)).toBe("Seribu rupiah");
    expect(terbilangRupiah(12_500_000)).toBe("Dua belas juta lima ratus ribu rupiah");
    expect(terbilangRupiah(1_250_750_000)).toBe("Satu miliar dua ratus lima puluh juta tujuh ratus lima puluh ribu rupiah");
  });
});
