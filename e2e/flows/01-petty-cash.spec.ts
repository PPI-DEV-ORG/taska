import { test, expect } from "@playwright/test";
import {
  openRolePage,
  pickSearchableSelect,
  uploadDummyFile,
} from "../helpers/role-context";
import { ApiAssertClient } from "../helpers/api-assert";

test.describe("Flow 01: Petty Cash End-to-End (Teknisi <-> Finance)", () => {
  test("Ajukan -> Cairkan -> Catat Pemakaian -> Laporkan -> Verifikasi Partial Return -> Assert Wallet & Jurnal", async ({
    browser,
    request,
  }) => {
    test.setTimeout(120_000);

    const runId = Date.now();
    const requestDesc = `[E2E-PC] Survey Klien ${runId}`;
    const spendDesc = `[E2E-PC] Bensin & Tol ${runId}`;

    const adminApi = new ApiAssertClient(request, "admin");
    const teknisiApi = new ApiAssertClient(request, "teknisi");
    const teknisiMe = await teknisiApi.getCurrentUser();
    const walletBefore = await adminApi.getPettyCashWallet(teknisiMe.id);

    const teknisi = await openRolePage(browser, "teknisi");
    const finance = await openRolePage(browser, "finance");

    try {
      // ── 1. TEKNISI mengajukan Petty Cash Rp 100.000 ──
      await teknisi.page.goto("/cash-advances");
      await expect(teknisi.page).toHaveURL(/.*cash-advances/);

      await teknisi.page.getByRole("button", { name: /Ajukan untuk Tugas/i }).click();
      const createDialog = teknisi.page.getByRole("dialog").last();
      await expect(createDialog).toBeVisible({ timeout: 10_000 });

      await createDialog
        .getByPlaceholder(/Contoh: Bensin PP|keperluan/i)
        .fill(requestDesc);
      await createDialog.getByPlaceholder(/Contoh: 500\.000/i).fill("100000");

      const [createRes] = await Promise.all([
        teknisi.page.waitForResponse(
          (r) => r.url().includes("/cash-advances") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        createDialog.getByRole("button", { name: /Ajukan ke Finance/i }).click(),
      ]);
      expect(createRes.ok(), `POST /cash-advances gagal: ${createRes.status()}`).toBeTruthy();
      const created = (await createRes.json()) as { id: number; number: string };
      expect(created.id).toBeGreaterThan(0);

      // ── 2. FINANCE membuka pengajuan & mencairkan Rp 100.000 ──
      await finance.page.goto("/cash-advances");
      await expect(finance.page).toHaveURL(/.*cash-advances/);

      const rowForFinance = finance.page.getByText(requestDesc, { exact: false }).first();
      await expect(rowForFinance).toBeVisible({ timeout: 15_000 });
      await rowForFinance.click();

      const detailFinance = finance.page.getByRole("dialog").last();
      await expect(detailFinance).toBeVisible({ timeout: 10_000 });

      // Pada status DIAJUKAN, panel "Setujui & cairkan" otomatis terbuka.
      // Jika belum terbuka, klik tombol pembuka panel dulu.
      const accountTrigger = detailFinance.getByText(/Pilih akun kas \/ bank/i).first();
      if (!(await accountTrigger.isVisible({ timeout: 3_000 }).catch(() => false))) {
        const openDisburseBtn = detailFinance.getByRole("button", { name: /^Setujui & Cairkan$/i }).first();
        if (await openDisburseBtn.isVisible().catch(() => false)) {
          await openDisburseBtn.click();
        }
      }

      // Pilih akun Kas/Bank (cocokkan kode akun [1000.xx] / [110x] agar tidak match judul)
      if (await accountTrigger.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await pickSearchableSelect(finance.page, accountTrigger, /\[1000\.|\[110/i);
      }

      // Upload bukti pencairan (opsional) ke <input type="file"> FileUploader
      if ((await detailFinance.locator('input[type="file"]').count()) > 0) {
        await uploadDummyFile(detailFinance);
      }

      const [disburseRes] = await Promise.all([
        finance.page.waitForResponse(
          (r) =>
            r.url().includes(`/cash-advances/${created.id}/disburse`) &&
            r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        detailFinance.getByRole("button", { name: /^Setujui & Cairkan$/i }).last().click(),
      ]);
      expect(disburseRes.ok(), `Disburse gagal: ${disburseRes.status()}`).toBeTruthy();

      // Cross-check API: jurnal pencairan balance & saldo wallet naik +100.000
      const disburseJournals = await adminApi.expectBalancedJournals("CashAdvance", created.id, 1);
      expect(disburseJournals.length).toBeGreaterThanOrEqual(1);

      const walletAfterDisburse = await adminApi.getPettyCashWallet(teknisiMe.id);
      expect(walletAfterDisburse.balance - walletBefore.balance).toBe(100_000);

      // Tutup dialog Finance sementara
      await finance.page.keyboard.press("Escape");

      // ── 3. TEKNISI mencatat pemakaian Rp 30.000 dari tombol Catat Pemakaian ──
      await teknisi.page.reload();
      await expect(teknisi.page).toHaveURL(/.*cash-advances/);

      const catatBtn = teknisi.page.getByRole("button", { name: /Catat Pemakaian/i }).first();
      await expect(catatBtn).toBeEnabled({ timeout: 10_000 });
      await catatBtn.click();

      const spendDialog = teknisi.page.getByRole("dialog").last();
      await expect(spendDialog).toBeVisible({ timeout: 10_000 });

      // Pilih PC yang baru dicairkan (jika ada lebih dari 1 PC aktif)
      const pcOption = spendDialog.getByText(created.number, { exact: false }).first();
      if (await pcOption.isVisible().catch(() => false)) {
        await pcOption.click();
      }

      await spendDialog.getByPlaceholder(/Contoh: Bensin & tol/i).fill(spendDesc);
      await spendDialog.getByPlaceholder("0", { exact: true }).fill("30000");

      // Upload foto nota ke <input type="file"> FileUploader & tunggu autoFlush selesai
      const uploadDone = teknisi.page
        .waitForResponse(
          (r) => r.url().includes("/upload") && r.request().method() === "POST",
          { timeout: 15_000 },
        )
        .catch(() => null);
      await uploadDummyFile(spendDialog);
      await uploadDone;

      const [itemRes] = await Promise.all([
        teknisi.page.waitForResponse(
          (r) =>
            r.url().includes(`/cash-advances/${created.id}/items`) &&
            r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        spendDialog.getByRole("button", { name: /^Simpan$/i }).click(),
      ]);
      expect(itemRes.ok(), `Catat pemakaian gagal: ${itemRes.status()}`).toBeTruthy();

      // Verifikasi pemakaian langsung muncul di Mutasi saldo saya (API & UI)
      const history = await adminApi.getPettyCashWalletHistory(teknisiMe.id);
      expect(
        history.some(
          (h) =>
            h.kind === "PAKAI" &&
            Number(h.amount) === -30_000 &&
            String(h.title || "").includes(spendDesc),
        ),
        "Pemakaian petty cash (-Rp 30.000) harus muncul di Mutasi saldo saya",
      ).toBeTruthy();

      // ── 4. TEKNISI melaporkan Petty Cash ke Finance ──
      await teknisi.page.reload();
      const pcNumberPattern = new RegExp(created.number.replace(/\//g, "\\/"));
      const pcRowTeknisi = teknisi.page.getByRole("button", { name: pcNumberPattern }).first();
      await expect(pcRowTeknisi).toBeVisible({ timeout: 10_000 });
      await pcRowTeknisi.click();

      const detailTeknisi = teknisi.page.getByRole("dialog").last();
      await expect(detailTeknisi).toBeVisible({ timeout: 10_000 });
      await expect(detailTeknisi.getByText(spendDesc, { exact: false })).toBeVisible();

      const [reportRes] = await Promise.all([
        teknisi.page.waitForResponse(
          (r) =>
            r.url().includes(`/cash-advances/${created.id}/report`) &&
            r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        detailTeknisi.getByRole("button", { name: /Kirim.*laporan.*Finance/i }).click(),
      ]);
      expect(reportRes.ok(), `Report petty cash gagal: ${reportRes.status()}`).toBeTruthy();

      // ── 5. FINANCE verifikasi dengan Partial Return (kembalikan Rp 50.000 dari sisa Rp 70.000) ──
      await finance.page.reload();
      const pendingRowFinance = finance.page.getByRole("button", { name: pcNumberPattern }).first();
      await expect(pendingRowFinance).toBeVisible({ timeout: 15_000 });
      await pendingRowFinance.click();

      const settleDialog = finance.page.getByRole("dialog").last();
      await expect(settleDialog).toBeVisible({ timeout: 10_000 });
      await expect(settleDialog.getByText(spendDesc, { exact: false })).toBeVisible();

      // Pilih opsi "Dikembalikan ke kas" lalu ubah nominal dikembalikan menjadi 50.000
      await settleDialog.getByText(/Dikembalikan ke kas/i).first().click();

      const inputs = settleDialog.locator("input");
      const inputCount = await inputs.count();
      let filledReturn = false;
      for (let i = 0; i < inputCount; i++) {
        const inp = inputs.nth(i);
        const val = await inp.inputValue().catch(() => "");
        if (/70[.,]?000/.test(val)) {
          await inp.fill("50000");
          filledReturn = true;
          break;
        }
      }
      if (!filledReturn) {
        await settleDialog.getByPlaceholder("0").last().fill("50000");
      }

      const retAccountTrigger = settleDialog.getByText(/Pilih akun tujuan|Pilih akun kas/i).first();
      if (await retAccountTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(finance.page, retAccountTrigger, /\[1000\.|\[110/i);
      }

      await settleDialog.getByRole("button", { name: /Verifikasi & periksa ringkasan/i }).click();
      await expect(settleDialog.getByText(/Yakin bukukan laporan ini\?/i)).toBeVisible({ timeout: 5_000 });

      const [settleRes] = await Promise.all([
        finance.page.waitForResponse(
          (r) =>
            r.url().includes(`/cash-advances/${created.id}/settle`) &&
            r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        settleDialog.getByRole("button", { name: /Ya, bukukan/i }).click(),
      ]);
      expect(settleRes.ok(), `Settle petty cash gagal: ${settleRes.status()}`).toBeTruthy();

      // ── 6. API Cross-Check Akhir: Jurnal balance & sisa wallet naik +20.000 (100k - 30k - 50k) ──
      await adminApi.expectBalancedJournals("CashAdvance", created.id, 2);

      const walletAfterSettle = await adminApi.getPettyCashWallet(teknisiMe.id);
      expect(
        walletAfterSettle.balance - walletBefore.balance,
        "Sisa saldo wallet setelah pencairan 100rb, pakai 30rb, dan partial return 50rb harus +20.000",
      ).toBe(20_000);
    } finally {
      await teknisi.close();
      await finance.close();
    }
  });
});
