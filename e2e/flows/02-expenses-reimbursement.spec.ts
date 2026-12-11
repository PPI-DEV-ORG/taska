import { test, expect } from "@playwright/test";
import {
  openRolePage,
  pickSearchableSelect,
  uploadDummyFile,
  TEST_ROLE_USERS,
} from "../helpers/role-context";
import { ApiAssertClient } from "../helpers/api-assert";

test.describe("Flow 02: Pengeluaran Reimbursement + Filter User + Revert Jurnal", () => {
  test("Teknisi catat talangan pribadi -> Finance filter user & bayar -> Teknisi lihat bukti -> Finance revert ke Disetujui -> Assert Jurnal Reversal", async ({
    browser,
    request,
  }) => {
    test.setTimeout(120_000);

    const runId = Date.now();
    const expenseDesc = `[E2E-EXP] Parkir & Konsumsi Klien ${runId}`;
    const adminApi = new ApiAssertClient(request, "admin");

    const teknisi = await openRolePage(browser, "teknisi");
    const finance = await openRolePage(browser, "finance");

    try {
      // ── 1. TEKNISI catat pengeluaran talangan pribadi Rp 75.000 ──
      await teknisi.page.goto("/expenses/new");
      await expect(teknisi.page).toHaveURL(/.*expenses\/new/);

      await teknisi.page.getByPlaceholder(/Contoh: 150000|Nominal/i).first().fill("75000");
      await teknisi.page
        .getByPlaceholder(/Contoh: Isi bensin|Keperluan|Catatan|Keterangan/i)
        .first()
        .fill(expenseDesc);

      // Ubah sumber dana menjadi Talangan Pribadi (Reimbursement)
      const sumberTrigger = teknisi.page
        .getByText(/Dana Perusahaan|Kas Perusahaan|Pilih sumber|Saldo Petty Cash/i)
        .first();
      if (await sumberTrigger.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await pickSearchableSelect(teknisi.page, sumberTrigger, /Talangan Pribadi|Reimbursement/i);
      }

      const [createExpRes] = await Promise.all([
        teknisi.page.waitForResponse(
          (r) => r.url().includes("/expenses") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        teknisi.page
          .getByRole("button", { name: /Kirim Laporan Pengeluaran|Kirim Pengajuan|Simpan/i })
          .click(),
      ]);
      expect(createExpRes.ok(), `POST /expenses gagal: ${createExpRes.status()}`).toBeTruthy();
      const createdExp = (await createExpRes.json()) as { id: number };
      expect(createdExp.id).toBeGreaterThan(0);

      // ── 2. FINANCE filter per user di halaman Persetujuan lalu buka detail ──
      await finance.page.goto("/approvals");
      await expect(finance.page).toHaveURL(/.*approvals/);

      const userFilterTrigger = finance.page.getByText(/Semua pengaju/i).first();
      if (await userFilterTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(finance.page, userFilterTrigger, TEST_ROLE_USERS.teknisi.name);
      }

      // Buka langsung detail pengeluaran untuk proses Setujui & Bayar
      await finance.page.goto(`/expenses/${createdExp.id}`);
      await expect(finance.page).toHaveURL(new RegExp(`/expenses/${createdExp.id}`));

      // Klik Setujui & Bayar -> membuka modal konfirmasi (akun Kas/Bank default sudah terisi otomatis)
      const approveAndPayBtn = finance.page.getByRole("button", { name: /Setujui & Bayar/i }).first();
      await expect(approveAndPayBtn).toBeVisible({ timeout: 10_000 });
      await approveAndPayBtn.click();

      const payDialog = finance.page.getByRole("dialog").last();
      await expect(payDialog).toBeVisible({ timeout: 10_000 });

      if ((await payDialog.locator('input[type="file"]').count()) > 0) {
        await uploadDummyFile(payDialog);
      }

      const confirmPayBtn = payDialog
        .getByRole("button", { name: /Setujui & Selesaikan|Bayar|Konfirmasi|Simpan/i })
        .last();
      await expect(confirmPayBtn).toBeVisible({ timeout: 5_000 });
      const [payRes] = await Promise.all([
        finance.page.waitForResponse(
          (r) =>
            r.url().includes(`/expenses/${createdExp.id}`) &&
            ["PATCH", "POST"].includes(r.request().method()),
          { timeout: 15_000 },
        ),
        confirmPayBtn.click(),
      ]);
      expect(payRes.ok(), `Setujui & Bayar gagal: ${payRes.status()}`).toBeTruthy();

      // Cross-check API: status DIBAYAR dan jurnal pembayaran terbentuk & balance
      const expPaid = await adminApi.get<any>(`/expenses/${createdExp.id}`);
      expect(String(expPaid.status).toUpperCase()).toMatch(/DIBAYAR|PAID/);
      const paidJournals = await adminApi.expectBalancedJournals("EXPENSE", createdExp.id, 1);
      const countBeforeRevert = paidJournals.length;

      // ── 3. TEKNISI membuka detail pengeluaran -> verifikasi status Dibayar tampil ──
      await teknisi.page.goto(`/expenses/${createdExp.id}`);
      await expect(teknisi.page.getByText(expenseDesc, { exact: false }).first()).toBeVisible({
        timeout: 10_000,
      });
      await expect(teknisi.page.getByText(/Dibayar/i).first()).toBeVisible({ timeout: 10_000 });

      // ── 4. FINANCE revert status dari DIBAYAR -> DISETUJUI ──
      await finance.page.reload();
      const ubahStatusBtn = finance.page.getByRole("button", { name: /Ubah status/i }).first();
      await expect(ubahStatusBtn).toBeVisible({ timeout: 10_000 });
      await ubahStatusBtn.click();

      const statusDialog = finance.page.getByRole("dialog").last();
      await expect(statusDialog).toBeVisible({ timeout: 10_000 });

      const [revertRes] = await Promise.all([
        finance.page.waitForResponse(
          (r) =>
            r.url().includes(`/expenses/${createdExp.id}`) &&
            ["PATCH", "POST"].includes(r.request().method()),
          { timeout: 15_000 },
        ),
        statusDialog.getByText(/^Disetujui$/i).first().click(),
      ]);
      expect(revertRes.ok(), `Revert status DIBAYAR -> DISETUJUI gagal: ${revertRes.status()}`).toBeTruthy();

      // ── 5. Cross-Check API: status kembali DISETUJUI & jurnal pembalik (reversal) tercatat ──
      const expReverted = await adminApi.get<any>(`/expenses/${createdExp.id}`);
      expect(String(expReverted.status).toUpperCase()).toMatch(/DISETUJUI|APPROVED/);

      const journalsAfterRevert = await adminApi.expectBalancedJournals(
        "EXPENSE",
        createdExp.id,
        countBeforeRevert + 1,
      );
      expect(
        journalsAfterRevert.length,
        "Jurnal pembalik (reversal) harus ditambahkan tanpa menghapus jurnal lama",
      ).toBeGreaterThan(countBeforeRevert);
    } finally {
      await teknisi.close();
      await finance.close();
    }
  });
});
