import { test, expect } from "@playwright/test";
import { openRolePage, pickSearchableSelect, TEST_ROLE_USERS } from "../helpers/role-context";
import { ApiAssertClient } from "../helpers/api-assert";

test.describe("Flow 06: Operasional Lapangan (Survey, Laporan POC, Kunjungan & Maintenance)", () => {
  test("Sales buat Survey, POC, Kunjungan -> Teknisi buat Laporan Maintenance & buka detail (no 500)", async ({
    browser,
    request,
  }) => {
    test.setTimeout(150_000);

    const runId = Date.now();
    const customerName = "[E2E] PT Klien Uji";
    const leadTitle = `[E2E-SURVEY-LEAD] Prospek Survey ${runId}`;
    const surveyLoc = `[E2E-SURVEY] Gedung Operasional ${runId}`;
    const pocTitle = `[E2E-POC] Demo AI Camera ${runId}`;
    const visitTitle = `[E2E-VISIT] Presentasi Solusi ${runId}`;
    const mtnTitle = `[E2E-MTN] Maintenance Rutin Server ${runId}`;

    // Pastikan ada 1 prospek (Lead) valid untuk field wajib "Prospek terkait" di form Survey
    const salesApi = new ApiAssertClient(request, "sales");
    await salesApi.post("/leads", {
      name: leadTitle,
    });

    const sales = await openRolePage(browser, "sales");
    const teknisi = await openRolePage(browser, "teknisi");

    try {
      // ── 1. SALES membuat Survey baru (isi 4 field wajib: Prospek, Pelanggan, Lokasi, Tim survey) ──
      await sales.page.goto("/surveys");
      await expect(sales.page).toHaveURL(/.*surveys/);

      await sales.page
        .getByRole("button", { name: /Minta survey|Jadwalkan survey|Tambah survey/i })
        .first()
        .click();
      const surveyDialog = sales.page.getByRole("dialog").last();
      await expect(surveyDialog).toBeVisible({ timeout: 10_000 });

      const leadTrigger = surveyDialog.getByText(/Pilih prospek terkait/i).first();
      if (await leadTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(sales.page, leadTrigger, leadTitle);
      }

      const custTrigger = surveyDialog.getByText(/Pilih pelanggan/i).first();
      if (await custTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(sales.page, custTrigger, customerName);
      }

      const lokasiInput = surveyDialog.getByPlaceholder(/Alamat atau titik lokasi survey/i).first();
      await expect(lokasiInput).toBeVisible({ timeout: 10_000 });
      await lokasiInput.fill(surveyLoc);

      const timTrigger = surveyDialog
        .locator('[role="button"], [tabindex="0"], button')
        .filter({ hasText: /Pilih tim survey|Pilih Karyawan/i })
        .first();
      if (await timTrigger.isVisible().catch(() => false)) {
        await timTrigger.click();
        const timDialog = sales.page.getByRole("dialog").last();
        await expect(timDialog).toBeVisible({ timeout: 10_000 });
        const searchTim = timDialog.getByPlaceholder(/cari/i).first();
        if (await searchTim.isVisible().catch(() => false)) {
          await searchTim.fill(TEST_ROLE_USERS.teknisi.name);
        }
        const tekItem = timDialog.getByText(TEST_ROLE_USERS.teknisi.name, { exact: false }).last();
        await expect(tekItem).toBeVisible({ timeout: 10_000 });
        await tekItem.click();
        const selesaiBtn = timDialog.getByRole("button", { name: /Selesai|Simpan|Terapkan/i }).first();
        if (await selesaiBtn.isVisible().catch(() => false)) {
          await selesaiBtn.click();
        } else {
          await sales.page.keyboard.press("Escape");
        }
      }

      const [surveyRes] = await Promise.all([
        sales.page.waitForResponse(
          (r) => r.url().includes("/surveys") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        surveyDialog.getByRole("button", { name: /^Simpan$/i }).click(),
      ]);
      expect(surveyRes.ok(), `POST /surveys gagal: ${surveyRes.status()}`).toBeTruthy();
      const createdSurvey = (await surveyRes.json()) as { id: number };
      expect(createdSurvey.id).toBeGreaterThan(0);

      // Teknisi membuka detail survey
      await teknisi.page.goto(`/surveys/${createdSurvey.id}`);
      await expect(teknisi.page).toHaveURL(new RegExp(`/surveys/${createdSurvey.id}`));
      await expect(teknisi.page.getByText(surveyLoc, { exact: false }).first()).toBeVisible({
        timeout: 10_000,
      });

      // ── 2. SALES membuat Laporan POC & Demo ──
      await sales.page.goto("/poc-reports");
      await expect(sales.page).toHaveURL(/.*poc-reports/);

      await sales.page.getByRole("button", { name: /Tambah Laporan POC/i }).first().click();
      const pocDialog = sales.page.getByRole("dialog").last();
      await expect(pocDialog).toBeVisible({ timeout: 10_000 });

      await pocDialog.getByPlaceholder(/Demo UNV AI Camera/i).first().fill(pocTitle);
      const pocTipe = pocDialog.getByText(/Pilih tipe/i).first();
      if (await pocTipe.isVisible().catch(() => false)) {
        await pickSearchableSelect(sales.page, pocTipe, /Demo Klien/i);
      }

      const [pocRes] = await Promise.all([
        sales.page.waitForResponse(
          (r) => r.url().includes("/poc-reports") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        pocDialog.getByRole("button", { name: /^Simpan$/i }).click(),
      ]);
      expect(pocRes.ok(), `POST /poc-reports gagal: ${pocRes.status()}`).toBeTruthy();
      const createdPoc = (await pocRes.json()) as { id: number };
      expect(createdPoc.id).toBeGreaterThan(0);

      await sales.page.goto(`/poc-reports/${createdPoc.id}`);
      await expect(sales.page.getByText(pocTitle, { exact: false }).first()).toBeVisible({
        timeout: 10_000,
      });

      // ── 3. SALES membuat Laporan Kunjungan ──
      await sales.page.goto("/visit-reports");
      await expect(sales.page).toHaveURL(/.*visit-reports/);

      await sales.page.getByRole("button", { name: /Tambah Laporan Kunjungan/i }).first().click();
      const visitDialog = sales.page.getByRole("dialog").last();
      await expect(visitDialog).toBeVisible({ timeout: 10_000 });

      await visitDialog.getByPlaceholder(/Diskusi Solusi CCTV/i).first().fill(visitTitle);
      const visitTipe = visitDialog.getByText(/Pilih jenis/i).first();
      if (await visitTipe.isVisible().catch(() => false)) {
        await pickSearchableSelect(sales.page, visitTipe, /Business Meeting|Product Introduction/i);
      }

      const [visitRes] = await Promise.all([
        sales.page.waitForResponse(
          (r) => r.url().includes("/visit-reports") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        visitDialog.getByRole("button", { name: /^Simpan$/i }).click(),
      ]);
      expect(visitRes.ok(), `POST /visit-reports gagal: ${visitRes.status()}`).toBeTruthy();
      const createdVisit = (await visitRes.json()) as { id: number };
      expect(createdVisit.id).toBeGreaterThan(0);

      await sales.page.goto(`/visit-reports/${createdVisit.id}`);
      await expect(sales.page.getByText(visitTitle, { exact: false }).first()).toBeVisible({
        timeout: 10_000,
      });

      // ── 4. TEKNISI membuat Laporan Maintenance & buka detail (kunci fix FollowUp.creator) ──
      await teknisi.page.goto("/maintenance-reports");
      await expect(teknisi.page).toHaveURL(/.*maintenance-reports/);

      await teknisi.page.getByRole("button", { name: /Tambah Laporan Maintenance/i }).first().click();
      const mtnDialog = teknisi.page.getByRole("dialog").last();
      await expect(mtnDialog).toBeVisible({ timeout: 10_000 });

      await mtnDialog.getByPlaceholder(/Maintenance Rutin Server/i).first().fill(mtnTitle);
      const mtnTipe = mtnDialog.getByText(/Pilih jenis/i).first();
      if (await mtnTipe.isVisible().catch(() => false)) {
        await pickSearchableSelect(teknisi.page, mtnTipe, /Preventive|Rutin/i);
      }

      const [mtnRes] = await Promise.all([
        teknisi.page.waitForResponse(
          (r) => r.url().includes("/maintenance-reports") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        mtnDialog.getByRole("button", { name: /^Simpan$/i }).click(),
      ]);
      expect(mtnRes.ok(), `POST /maintenance-reports gagal: ${mtnRes.status()}`).toBeTruthy();
      const createdMtn = (await mtnRes.json()) as { id: number };
      expect(createdMtn.id).toBeGreaterThan(0);

      const [mtnDetailRes] = await Promise.all([
        teknisi.page.waitForResponse(
          (r) =>
            r.url().includes(`/maintenance-reports/${createdMtn.id}`) &&
            r.request().method() === "GET",
          { timeout: 15_000 },
        ),
        teknisi.page.goto(`/maintenance-reports/${createdMtn.id}`),
      ]);
      expect(mtnDetailRes.status(), "GET /maintenance-reports/:id tidak boleh 500").toBe(200);
      await expect(teknisi.page.getByText(mtnTitle, { exact: false }).first()).toBeVisible({
        timeout: 10_000,
      });
    } finally {
      await sales.close();
      await teknisi.close();
    }
  });
});
