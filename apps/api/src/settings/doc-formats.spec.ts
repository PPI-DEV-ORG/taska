import { describe, it, expect, vi } from "vitest";
import { SettingsService } from "./settings.service.js";
import { applyFormat } from "../document-number/document-number.service.js";
import type { RequestUser } from "../common/decorators/current-user.decorator.js";

function makeSettingsService() {
  const store = new Map<string, string>();
  const prisma = {
    main: {
      systemSetting: {
        findUnique: vi.fn().mockImplementation(async ({ where: { key } }: { where: { key: string } }) =>
          store.has(key) ? { key, value: store.get(key)! } : null,
        ),
        upsert: vi.fn().mockImplementation(async ({ where: { key }, update }: any) => {
          store.set(key, update.value);
          return { key, value: update.value };
        }),
      },
    },
  };
  return { svc: new SettingsService(prisma as never), store };
}

const adminUser: RequestUser = {
  id: 1,
  email: "admin@akuntra.co.id",
  name: "Super Admin",
  role: "SUPER_ADMIN",
};

describe("SettingsService docFormats & applyFormat", () => {
  it("menyimpan alias UI (penawaran, salesOrder, poSupplier, invoice, dll) ke kunci nomor.* dan mengembalikan keduanya", async () => {
    const { svc, store } = makeSettingsService();

    const updated = await svc.updateDocFormats(
      {
        penawaran: "QUO/{YYYY}/{MM}/{NNN}",
        salesOrder: "SO-CUST/{YYYY}/{MM}/{NNN}",
        poSupplier: "PO-SUP/{YYYY}/{MM}/{NNN}",
        invoice: "INV-26/{YYYY}/{MM}/{NNN}",
        suratJalan: "SJ/{YYYY}/{MM}/{NNN}",
        request: "PR/{YYYY}/{MM}/{NNN}",
        penerimaan: "GRN/{YYYY}/{MM}/{NNN}",
        kerusakan: "DMG/{YYYY}/{MM}/{NNN}",
      },
      adminUser,
    );

    expect(store.get("nomor.penawaran")).toBe("QUO/{YYYY}/{MM}/{NNN}");
    expect(store.get("nomor.clientPO")).toBe("SO-CUST/{YYYY}/{MM}/{NNN}");
    expect(store.get("nomor.pesanan")).toBe("PO-SUP/{YYYY}/{MM}/{NNN}");
    expect(store.get("nomor.pelanggan")).toBe("INV-26/{YYYY}/{MM}/{NNN}");
    expect(store.get("nomor.suratJalan")).toBe("SJ/{YYYY}/{MM}/{NNN}");
    expect(store.get("nomor.permintaan")).toBe("PR/{YYYY}/{MM}/{NNN}");
    expect(store.get("nomor.penerimaan")).toBe("GRN/{YYYY}/{MM}/{NNN}");
    expect(store.get("nomor.kerusakan")).toBe("DMG/{YYYY}/{MM}/{NNN}");

    expect(updated.penawaran).toBe("QUO/{YYYY}/{MM}/{NNN}");
    expect(updated["nomor.penawaran"]).toBe("QUO/{YYYY}/{MM}/{NNN}");
    expect(updated.salesOrder).toBe("SO-CUST/{YYYY}/{MM}/{NNN}");
    expect(updated.poSupplier).toBe("PO-SUP/{YYYY}/{MM}/{NNN}");
    expect(updated.invoice).toBe("INV-26/{YYYY}/{MM}/{NNN}");
  });

  it("applyFormat memformat QUO/{YYYY}/{MM}/{NNN} dengan benar", () => {
    expect(applyFormat("QUO/{YYYY}/{MM}/{NNN}", 2026, 12, 1)).toBe("QUO/2026/12/001");
    expect(applyFormat("INV/{YY}/{ROMAN_MM}/{NNNN}", 2026, 12, 7)).toBe("INV/26/XII/0007");
  });
});
