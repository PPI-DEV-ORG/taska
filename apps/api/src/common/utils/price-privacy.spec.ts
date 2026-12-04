import { describe, expect, it } from "vitest";
import { canSeeModulePrice, canSeeProductSellPrice, stripPricesForModule } from "./price-privacy.js";
import { getDynamicRoles, setDynamicRoles } from "../../rbac/permissions.js";

describe("price-privacy (RBAC aksi P — bawaan & custom role)", () => {
  it("mengizinkan PROCUREMENT/FINANCE/SUPER_ADMIN melihat harga supply chain, dan menolak GUDANG", () => {
    expect(canSeeModulePrice("GUDANG", "supplier-pos")).toBe(false);
    expect(canSeeModulePrice("GUDANG", "receiving")).toBe(false);
    expect(canSeeModulePrice("GUDANG", "delivery-notes")).toBe(false);
    expect(canSeeModulePrice("GUDANG", "purchase-requests")).toBe(false);
    expect(canSeeProductSellPrice("GUDANG")).toBe(false);

    expect(canSeeModulePrice("PROCUREMENT", "supplier-pos")).toBe(true);
    expect(canSeeModulePrice("PROCUREMENT", "receiving")).toBe(true);
    expect(canSeeModulePrice("FINANCE", "purchase-requests")).toBe(true);
    expect(canSeeModulePrice("SUPER_ADMIN", "receiving")).toBe(true);
    // Sales tetap boleh lihat harga jual (karena punya akses quotations), meski tidak punya products:P
    expect(canSeeProductSellPrice("SALES")).toBe(true);
  });

  it("berlaku dinamis untuk custom role tanpa hardcode nama role", () => {
    const prev = getDynamicRoles();
    try {
      setDynamicRoles([
        ...prev,
        {
          code: "STAF_LOGISTIK_CABANG",
          name: "Staf Logistik Cabang",
          description: "Custom role gudang cabang tanpa akses harga",
          isSystem: false,
          permissions: {
            products: "MLCU",
            stock: "MLCU",
            receiving: "MLCU",
            "delivery-notes": "MLCU",
            "purchase-requests": "LU",
            "supplier-pos": "L",
          },
        },
        {
          code: "SUPERVISOR_LOGISTIK",
          name: "Supervisor Logistik",
          description: "Custom role gudang dengan akses harga",
          isSystem: false,
          permissions: {
            products: "MLCUP",
            stock: "MLCUP",
            receiving: "MLCUP",
            "delivery-notes": "MLCUP",
            "purchase-requests": "MLCUP",
            "supplier-pos": "MLP",
          },
        },
      ]);

      expect(canSeeModulePrice("STAF_LOGISTIK_CABANG", "receiving")).toBe(false);
      expect(canSeeProductSellPrice("STAF_LOGISTIK_CABANG")).toBe(false);

      expect(canSeeModulePrice("SUPERVISOR_LOGISTIK", "receiving")).toBe(true);
      expect(canSeeProductSellPrice("SUPERVISOR_LOGISTIK")).toBe(true);

      const payload = {
        items: [
          {
            id: 1,
            number: "PO-001",
            total: 5_000_000,
            dpp: 4_500_000,
            items: [{ id: 10, qty: 5, unitPrice: 900_000, total: 4_500_000 }],
          },
        ],
        total: 1,
        page: 1,
        limit: 20,
      };

      const stripped = stripPricesForModule(payload, "STAF_LOGISTIK_CABANG", "supplier-pos");
      expect(stripped.total).toBe(1);
      expect(stripped.items[0]).not.toHaveProperty("total");
      expect(stripped.items[0]?.items[0]).not.toHaveProperty("unitPrice");

      expect(stripPricesForModule(payload, "SUPERVISOR_LOGISTIK", "supplier-pos")).toBe(payload);
    } finally {
      setDynamicRoles(prev);
    }
  });
});
