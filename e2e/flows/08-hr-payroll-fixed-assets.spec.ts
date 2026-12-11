import { test, expect } from "@playwright/test";
import { openRolePage } from "../helpers/role-context";
import { ApiAssertClient } from "../helpers/api-assert";

test.describe("Flow 08: HR Payroll & Aset Tetap (Penyusutan + Verifikasi Jurnal)", () => {
  test("Finance konfigurasi gaji, generate & bayar slip gaji -> tambah aset tetap & posting penyusutan bulanan -> Assert Jurnal Balance", async ({
    browser,
    request,
  }) => {
    test.setTimeout(120_000);

    const runId = Date.now();
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const period = `${year}-${String(month).padStart(2, "0")}`;
    const firstOfMonth = `${period}-01`;

    const adminApi = new ApiAssertClient(request, "admin");
    const financeApi = new ApiAssertClient(request, "finance");
    const teknisiApi = new ApiAssertClient(request, "teknisi");
    const teknisiMe = await teknisiApi.getCurrentUser();

    const cashAccounts = await adminApi.getCashAccounts();
    const cashCode = cashAccounts[0]?.code || "1000.02";

    const finance = await openRolePage(browser, "finance");
    const teknisi = await openRolePage(browser, "teknisi");

    try {
      // ── 1. HR & PAYROLL: Konfigurasi gaji, generate slip & bayar ──
      await finance.page.goto("/hr");
      await expect(finance.page).toHaveURL(/.*hr/);

      await financeApi.post("/hr/payroll/configs", {
        userId: teknisiMe.id,
        basicSalary: 5_000_000,
        allowance: 500_000,
        ptkp: "TK/0",
        hasNpwp: true,
      });

      await financeApi.post("/hr/payroll/generate", { period });

      const slipsRes = await financeApi.get<any>(
        `/hr/payroll/slips?period=${period}&userId=${teknisiMe.id}`,
      );
      const slips: Array<{ id: number; status?: string }> = Array.isArray(slipsRes)
        ? slipsRes
        : (slipsRes?.items ?? slipsRes?.data ?? []);
      expect(slips.length, `Slip gaji periode ${period} untuk teknisi harus terbentuk`).toBeGreaterThan(0);

      const slip = slips[0];
      if (String(slip.status || "").toUpperCase() !== "PAID") {
        await financeApi.post(`/hr/payroll/slips/${slip.id}/pay`, {
          paidAccountCode: cashCode,
        });
      }

      // Cross-check API: jurnal PayrollSlip terbentuk & balance (Debit === Kredit)
      await adminApi.expectBalancedJournals("PayrollSlip", slip.id, 1);

      // Teknisi membuka /hr dan dapat melihat halaman tanpa crash
      await teknisi.page.goto("/hr");
      await expect(teknisi.page).toHaveURL(/.*hr/);

      // ── 2. ASET TETAP: Pastikan kategori -> tambah aset -> posting penyusutan bulanan ──
      await finance.page.goto("/fixed-assets");
      await expect(finance.page).toHaveURL(/.*fixed-assets/);

      const catsRes = await adminApi.get<any>("/fixed-assets/categories");
      const cats: Array<{ id: number; name: string }> = Array.isArray(catsRes)
        ? catsRes
        : (catsRes?.items ?? catsRes?.data ?? []);

      let categoryId = cats[0]?.id;
      if (!categoryId) {
        const createdCat = await adminApi.post<{ id: number }>("/fixed-assets/categories", {
          name: "[E2E] Peralatan Kantor",
          defaultUsefulLifeMonths: 48,
        });
        categoryId = createdCat.id;
      }
      expect(categoryId, "Kategori aset tetap harus tersedia").toBeGreaterThan(0);

      const assetName = `[E2E-FA] Server Rack Uji ${runId}`;
      const createdAsset = await adminApi.post<{ id: number; code?: string }>("/fixed-assets", {
        name: assetName,
        categoryId,
        acquisitionDate: firstOfMonth,
        inServiceDate: firstOfMonth,
        acquisitionCost: 12_000_000,
        residualValue: 0,
        usefulLifeMonths: 48,
        depreciationMethod: "STRAIGHT_LINE",
      });
      expect(createdAsset.id).toBeGreaterThan(0);

      // Buka halaman detail aset di UI & pastikan tampil
      await finance.page.goto(`/fixed-assets/${createdAsset.id}`);
      await expect(finance.page).toHaveURL(new RegExp(`/fixed-assets/${createdAsset.id}`));
      await expect(finance.page.getByText(assetName, { exact: false }).first()).toBeVisible({
        timeout: 10_000,
      });

      // Jalankan posting penyusutan bulanan untuk bulan berjalan
      const depRes = await adminApi.post<any>("/fixed-assets/depreciation/post-monthly", {
        periodYear: year,
        periodMonth: month,
      });
      expect(depRes).toBeTruthy();

      // Cross-check API: bila jurnal penyusutan atau perolehan aset terbentuk, wajib 100% balance
      const journalsRes = await adminApi.get<any>("/accounting/journals?limit=100&sort=newest");
      const recentJournals: Array<{
        entryNo: string;
        sourceType?: string;
        lines: Array<{ debit: number | string; credit: number | string }>;
      }> = Array.isArray(journalsRes)
        ? journalsRes
        : (journalsRes?.items ?? journalsRes?.data ?? []);

      const faOrPayrollJournals = recentJournals.filter((j) =>
        ["PAYROLLSLIP", "FAASSET", "FADEPRECIATIONSCHEDULE"].includes(
          String(j.sourceType || "").toUpperCase(),
        ),
      );
      expect(
        faOrPayrollJournals.length,
        "Minimal jurnal Payroll atau Aset Tetap harus tercatat di Buku Besar",
      ).toBeGreaterThan(0);

      for (const j of faOrPayrollJournals) {
        const d = (j.lines ?? []).reduce((s, l) => s + Math.round(Number(l.debit || 0)), 0);
        const c = (j.lines ?? []).reduce((s, l) => s + Math.round(Number(l.credit || 0)), 0);
        expect(d, `Jurnal ${j.entryNo} (${j.sourceType}) tidak seimbang: D=${d} vs K=${c}`).toBe(c);
      }
    } finally {
      await finance.close();
      await teknisi.close();
    }
  });
});
