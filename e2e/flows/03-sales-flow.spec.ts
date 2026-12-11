import { test, expect } from "@playwright/test";
import {
  openRolePage,
  pickSearchableSelect,
  uploadDummyFile,
  TEST_ROLE_USERS,
} from "../helpers/role-context";
import { ApiAssertClient } from "../helpers/api-assert";

test.describe("Flow 03: Siklus Penjualan End-to-End (Sales -> PM -> Gudang -> Finance)", () => {
  test("Lead -> Penawaran -> SO -> Proyek & Tugas (Progress 50% -> 100% tetap berjalan) -> Surat Jalan -> Invoice -> Pembayaran -> Assert Jurnal", async ({
    browser,
    request,
  }) => {
    test.setTimeout(180_000);

    const runId = Date.now();
    const customerName = "[E2E] PT Klien Uji";
    const leadName = `[E2E-SALES] Integrasi CCTV ${runId}`;
    const longNeedNote =
      "1. Mendeteksi manusia di area berbahaya sekitar tumpukan material, jalur aktif kendaraan berat, dan area ketinggian tanpa APD. " +
      "2. Mendeteksi dwelling time truk serta antrean masuk-keluar gerbang utama secara real-time dengan notifikasi otomatis ke ruang kontrol. " +
      `[Run ${runId}]`;
    const projectName = `[E2E-SALES] Proyek CCTV ${runId}`;
    const task1Name = `[E2E-SALES] Tarik Kabel ${runId}`;
    const task2Name = `[E2E-SALES] Setting NVR ${runId}`;
    const completionNote1 = `[E2E] Tugas 1 selesai dites normal ${runId}`;
    const deliveryDest = `[E2E-SALES] Site Klien Jakarta ${runId}`;

    const adminApi = new ApiAssertClient(request, "admin");

    const sales = await openRolePage(browser, "sales");
    const pm = await openRolePage(browser, "pm");
    const gudang = await openRolePage(browser, "gudang");
    const finance = await openRolePage(browser, "finance");

    try {
      // ── 1. SALES membuat Lead baru + catatan kebutuhan panjang (> 250 karakter) ──
      await sales.page.goto("/leads");
      await expect(sales.page).toHaveURL(/.*leads/);

      await sales.page.getByRole("button", { name: /Tambah prospek/i }).first().click();
      const leadDialog = sales.page.getByRole("dialog").last();
      await expect(leadDialog).toBeVisible({ timeout: 10_000 });

      await leadDialog.getByPlaceholder(/Contoh: CCTV Gudang Baru/i).fill(leadName);

      const jenisTransaksiTrigger = leadDialog.getByText(/Pilih jenis transaksi/i).first();
      if (await jenisTransaksiTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(sales.page, jenisTransaksiTrigger, /Proyek \(Instalasi & Jasa\)/i);
      }

      const customerTrigger = leadDialog.getByText(/Pilih customer|Pilih perusahaan/i).first();
      if (await customerTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(sales.page, customerTrigger, customerName);
      }

      const sumberTrigger = leadDialog.getByText(/Pilih sumber/i).first();
      if (await sumberTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(sales.page, sumberTrigger, /Social Media|Website|Referral|Cold Call/i);
      }

      const [createLeadRes] = await Promise.all([
        sales.page.waitForResponse(
          (r) => r.url().includes("/leads") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        leadDialog.getByRole("button", { name: /^Simpan$/i }).click(),
      ]);
      expect(createLeadRes.ok(), `POST /leads gagal: ${createLeadRes.status()}`).toBeTruthy();
      const createdLead = (await createLeadRes.json()) as { id: number };
      expect(createdLead.id).toBeGreaterThan(0);

      // Buka detail Lead & simpan catatan kebutuhan panjang (menguji fix kolom TEXT, tidak boleh P2000)
      await sales.page.goto(`/leads/${createdLead.id}`);
      await expect(sales.page).toHaveURL(new RegExp(`/leads/${createdLead.id}`));

      const needInput = sales.page.getByPlaceholder(/Tulis ringkasan|kebutuhan teknis/i).first();
      if (await needInput.isVisible().catch(() => false)) {
        await needInput.fill(longNeedNote);
        const [patchLeadRes] = await Promise.all([
          sales.page.waitForResponse(
            (r) =>
              r.url().includes(`/leads/${createdLead.id}`) &&
              r.request().method() === "PATCH",
            { timeout: 15_000 },
          ),
          sales.page.getByRole("button", { name: /Simpan Perubahan/i }).click(),
        ]);
        expect(patchLeadRes.ok(), `PATCH /leads (catatan panjang) gagal: ${patchLeadRes.status()}`).toBeTruthy();
      }

      // ── 2. SALES membuat Penawaran (Quotation) & menyetujui statusnya ──
      await sales.page.goto("/quotations");
      await expect(sales.page).toHaveURL(/.*quotations/);

      await sales.page.getByRole("button", { name: /Buat penawaran/i }).first().click();
      const quoDialog = sales.page.getByRole("dialog").last();
      await expect(quoDialog).toBeVisible({ timeout: 10_000 });

      const quoCustTrigger = quoDialog.getByText(/Pilih customer|Pilih pelanggan/i).first();
      if (await quoCustTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(sales.page, quoCustTrigger, customerName);
      }

      const quoNilaiInput = quoDialog.getByPlaceholder(/Contoh: 25\.000\.000|Contoh: 10\.000\.000/i).first();
      await expect(quoNilaiInput).toBeVisible({ timeout: 10_000 });
      await quoNilaiInput.fill("10000000");

      const [createQuoRes] = await Promise.all([
        sales.page.waitForResponse(
          (r) => r.url().includes("/quotations") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        quoDialog.getByRole("button", { name: /Simpan Penawaran|^Simpan$/i }).click(),
      ]);
      expect(createQuoRes.ok(), `POST /quotations gagal: ${createQuoRes.status()}`).toBeTruthy();
      const createdQuo = (await createQuoRes.json()) as { id: number; number?: string };
      expect(createdQuo.id).toBeGreaterThan(0);

      // Verifikasi penomoran quotation tidak kosong
      const quoDetail = await adminApi.getQuotation(createdQuo.id);
      expect(String(quoDetail.number || "").length).toBeGreaterThan(3);

      // Buka detail penawaran & ubah status ke Disetujui
      await sales.page.goto(`/quotations/${createdQuo.id}`);
      await expect(sales.page).toHaveURL(new RegExp(`/quotations/${createdQuo.id}`));

      const quoStatusBtn = sales.page.getByRole("button", { name: /Ubah status/i }).first();
      if (await quoStatusBtn.isVisible().catch(() => false)) {
        await quoStatusBtn.click();
        const stDialog = sales.page.getByRole("dialog").last();
        await expect(stDialog).toBeVisible({ timeout: 5_000 });
        await Promise.all([
          sales.page.waitForResponse(
            (r) =>
              r.url().includes(`/quotations/${createdQuo.id}`) &&
              ["PATCH", "POST"].includes(r.request().method()),
            { timeout: 15_000 },
          ).catch(() => {}),
          stDialog.getByText(/^Disetujui$/i).first().click(),
        ]);
      }

      // ── 3. SALES membuat Sales Order (Client PO) dari Penawaran ──
      await sales.page.goto("/po-client");
      await expect(sales.page).toHaveURL(/.*po-client/);

      await sales.page
        .getByRole("button", { name: /Buat Pesanan Penjualan|Buat SO \/ PO|Tambah/i })
        .first()
        .click();
      const soDialog = sales.page.getByRole("dialog").last();
      await expect(soDialog).toBeVisible({ timeout: 10_000 });

      // Pilih Penawaran yang baru disetujui (mode "Dari Penawaran" aktif default)
      const quoPickerTrigger = soDialog.getByText(/Cari nomor penawaran/i).first();
      await expect(quoPickerTrigger).toBeVisible({ timeout: 10_000 });
      await pickSearchableSelect(sales.page, quoPickerTrigger, String(quoDetail.number));

      // Tambahkan 1 item jasa ke SO bila penawaran quick-create belum punya rincian item
      const addItemToggle = soDialog
        .getByText(/Tambah barang \/ jasa|Tambah item di luar penawaran/i)
        .first();
      if (await addItemToggle.isVisible().catch(() => false)) {
        await addItemToggle.click();
      }
      const customItemTab = soDialog.getByRole("button", { name: /Jasa \/ barang non-stok/i }).first();
      if (await customItemTab.isVisible({ timeout: 5_000 }).catch(() => false)) {
        await customItemTab.click();
        await soDialog
          .getByPlaceholder(/Contoh: Jasa instalasi|Contoh: Kabel/i)
          .first()
          .fill("Jasa instalasi & setting CCTV");
        await soDialog.getByPlaceholder("0", { exact: true }).first().fill("10000000");
        await soDialog.getByRole("button", { name: /Tambah ke SO/i }).click();
      }

      const submitSoBtn = soDialog.getByRole("button", { name: /Terbitkan SO|Simpan/i }).last();
      await expect(submitSoBtn).toBeEnabled({ timeout: 10_000 });

      const [createSoRes] = await Promise.all([
        sales.page.waitForResponse(
          (r) => r.url().includes("/client-po") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        submitSoBtn.click(),
      ]);
      expect(createSoRes.ok(), `POST /client-po gagal: ${createSoRes.status()}`).toBeTruthy();
      const createdSo = (await createSoRes.json()) as { id: number };
      expect(createdSo.id).toBeGreaterThan(0);

      // ── 4. PM membuat Proyek, menambah 2 Tugas, dan menyelesaikan keduanya ──
      await pm.page.goto("/projects");
      await expect(pm.page).toHaveURL(/.*projects/);

      await pm.page.getByRole("button", { name: /Buat proyek|Tambah proyek/i }).first().click();
      const projDialog = pm.page.getByRole("dialog").last();
      await expect(projDialog).toBeVisible({ timeout: 10_000 });

      await projDialog.getByPlaceholder(/Instalasi CCTV Gudang|Nama proyek/i).first().fill(projectName);

      const jenisTrigger = projDialog.getByText("Pilih jenis", { exact: true }).first();
      if (await jenisTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(pm.page, jenisTrigger, /Customer/i);
      }

      const projCustTrigger = projDialog.getByText(/Pilih customer|Pilih pelanggan/i).first();
      if (await projCustTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(pm.page, projCustTrigger, customerName);
      }

      const [createProjRes] = await Promise.all([
        pm.page.waitForResponse(
          (r) => r.url().includes("/projects") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        projDialog.getByRole("button", { name: /^Simpan$/i }).click(),
      ]);
      expect(createProjRes.ok(), `POST /projects gagal: ${createProjRes.status()}`).toBeTruthy();
      const createdProj = (await createProjRes.json()) as { id: number };
      expect(createdProj.id).toBeGreaterThan(0);

      // Buka detail Proyek -> tab Tugas -> buat 2 tugas
      await pm.page.goto(`/projects/${createdProj.id}`);
      await expect(pm.page).toHaveURL(new RegExp(`/projects/${createdProj.id}`));
      await expect(pm.page.getByText(projectName, { exact: false }).first()).toBeVisible({
        timeout: 15_000,
      });

      // Pakai .last() agar klik Chip tab "Tugas" di konten proyek, bukan menu "Tugas" di sidebar kiri
      const taskTab = pm.page.getByText("Tugas", { exact: true }).last();
      await expect(taskTab).toBeVisible({ timeout: 10_000 });
      await taskTab.click();
      await expect(pm.page).toHaveURL(new RegExp(`/projects/${createdProj.id}`));

      const addTask = async (title: string): Promise<number> => {
        await pm.page.getByRole("button", { name: /Tambah tugas/i }).first().click();
        const tDialog = pm.page.getByRole("dialog").last();
        await expect(tDialog).toBeVisible({ timeout: 10_000 });
        await tDialog.getByPlaceholder(/Penarikan kabel|Nama Tugas/i).first().fill(title);

        const picTrigger = tDialog.getByText(/Cari & pilih PIC tugas|Pilih PIC/i).first();
        if (await picTrigger.isVisible().catch(() => false)) {
          await pickSearchableSelect(pm.page, picTrigger, TEST_ROLE_USERS.teknisi.name);
        }

        const [tRes] = await Promise.all([
          pm.page.waitForResponse(
            (r) => r.url().includes("/tasks") && r.request().method() === "POST",
            { timeout: 15_000 },
          ),
          tDialog.getByRole("button", { name: /Simpan Tugas|Simpan/i }).click(),
        ]);
        expect(tRes.ok(), `POST /tasks gagal: ${tRes.status()}`).toBeTruthy();
        const createdTask = (await tRes.json()) as { id: number };
        await expect(tDialog).not.toBeVisible({ timeout: 10_000 });
        return createdTask.id;
      };

      const task1Id = await addTask(task1Name);
      const task2Id = await addTask(task2Name);
      expect(task1Id).toBeGreaterThan(0);
      expect(task2Id).toBeGreaterThan(0);

      // Tandai tugas selesai + lampirkan bukti + isi catatan penyelesaian (memverifikasi auto-progress proyek & catatan tampil)
      const completeTask = async (taskId: number, note: string) => {
        const proofFileId = await adminApi.uploadDummyFile("task-proof");
        await adminApi.patch(`/tasks/${taskId}`, {
          status: "DONE",
          progress: 100,
          proofFileId,
          completionNote: note,
        });
      };

      await completeTask(task1Id, completionNote1);

      // Cross-check API: 1 dari 2 tugas selesai -> progress proyek otomatis 50%
      const projAfterTask1 = await adminApi.getProject(createdProj.id);
      expect(
        Number(projAfterTask1.progress ?? projAfterTask1.progres ?? 0),
        "Progress proyek setelah 1/2 tugas selesai harus 50%",
      ).toBe(50);

      await completeTask(task2Id, `[E2E] Tugas 2 selesai ${runId}`);

      // Cross-check API: 2/2 tugas selesai -> progress 100%, tapi status proyek TIDAK otomatis SELESAI
      const projAfterTask2 = await adminApi.getProject(createdProj.id);
      expect(
        Number(projAfterTask2.progress ?? projAfterTask2.progres ?? 0),
        "Progress proyek setelah 2/2 tugas selesai harus 100%",
      ).toBe(100);
      expect(
        String(projAfterTask2.status || "").toUpperCase(),
        "Proyek dengan tugas 100% tidak boleh otomatis selesai",
      ).not.toMatch(/^(SELESAI|DONE|COMPLETED)$/);

      // Verifikasi catatan penyelesaian tampil di UI saat membuka detail tugas selesai
      await pm.page.reload();
      await expect(pm.page.getByText(projectName, { exact: false }).first()).toBeVisible({
        timeout: 15_000,
      });
      await pm.page.getByText("Tugas", { exact: true }).last().click();
      const task1Card = pm.page.getByText(task1Name, { exact: false }).first();
      if (await task1Card.isVisible().catch(() => false)) {
        await task1Card.click();
        await expect(pm.page.getByText(completionNote1, { exact: false }).first()).toBeVisible({
          timeout: 10_000,
        });
      }

      // ── 5. GUDANG membuat Surat Jalan & mengubah status ke Dikirim ──
      await gudang.page.goto("/delivery-notes/new");
      await expect(gudang.page).toHaveURL(/.*delivery-notes\/new/);

      await gudang.page.getByPlaceholder(/Gedung Wisma|Sudirman|Lokasi tujuan/i).first().fill(deliveryDest);
      const alasanInput = gudang.page.getByPlaceholder(/Instalasi reader|Alasan/i).first();
      if (await alasanInput.isVisible().catch(() => false)) {
        await alasanInput.fill(`Pengiriman perangkat untuk ${projectName}`);
      }

      const [createDnRes] = await Promise.all([
        gudang.page.waitForResponse(
          (r) => r.url().includes("/delivery-notes") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        gudang.page.getByRole("button", { name: /Ajukan Surat Jalan|Terbitkan Surat Jalan/i }).click(),
      ]);
      expect(createDnRes.ok(), `POST /delivery-notes gagal: ${createDnRes.status()}`).toBeTruthy();
      const createdDn = (await createDnRes.json()) as { id: number };
      expect(createdDn.id).toBeGreaterThan(0);

      await gudang.page.goto(`/delivery-notes/${createdDn.id}`);
      const dnStatusBtn = gudang.page.getByRole("button", { name: /Ubah status/i }).first();
      if (await dnStatusBtn.isVisible().catch(() => false)) {
        await dnStatusBtn.click();
        const dnDialog = gudang.page.getByRole("dialog").last();
        await expect(dnDialog).toBeVisible({ timeout: 5_000 });
        await dnDialog.getByText(/^Dikirim$/i).first().click();
      }

      // ── 6. FINANCE membuat Invoice & mencatat Pembayaran Lunas ──
      await finance.page.goto("/invoices");
      await expect(finance.page).toHaveURL(/.*invoices/);

      await finance.page.getByRole("button", { name: /Catat faktur|Tambah faktur/i }).first().click();
      const invDialog = finance.page.getByRole("dialog").last();
      await expect(invDialog).toBeVisible({ timeout: 10_000 });

      const custTab = invDialog.getByRole("button", { name: "Pelanggan" });
      if (await custTab.isVisible().catch(() => false)) {
        await custTab.click();
      }

      const invCustTrigger = invDialog.getByText(/Cari & pilih customer|Pilih pelanggan/i).first();
      if (await invCustTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(finance.page, invCustTrigger, customerName);
      }

      const invNilaiInput = invDialog.getByPlaceholder("Rp 0").first();
      await expect(invNilaiInput).toBeVisible({ timeout: 10_000 });
      await invNilaiInput.fill("10000000");

      const [createInvRes] = await Promise.all([
        finance.page.waitForResponse(
          (r) =>
            r.url().endsWith("/invoices") &&
            r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        invDialog.getByRole("button", { name: /Terbitkan Invoice|Simpan & Buat Faktur|Simpan/i }).click(),
      ]);
      expect(createInvRes.ok(), `POST /invoices gagal: ${createInvRes.status()}`).toBeTruthy();
      const createdInv = (await createInvRes.json()) as { id: number };
      expect(createdInv.id).toBeGreaterThan(0);

      // Buka detail Invoice -> Kirim ke pelanggan (mengubah DRAFT -> SENT dan memposting jurnal Piutang) -> Catat Pembayaran Lunas
      await finance.page.goto(`/invoices/${createdInv.id}`);
      await expect(finance.page).toHaveURL(new RegExp(`/invoices/${createdInv.id}`));

      const kirimBtn = finance.page.getByRole("button", { name: /Kirim ke pelanggan/i }).first();
      if (await kirimBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
        const [sendRes] = await Promise.all([
          finance.page.waitForResponse(
            (r) =>
              r.url().includes(`/invoices/${createdInv.id}/status`) &&
              r.request().method() === "POST",
            { timeout: 15_000 },
          ),
          kirimBtn.click(),
        ]);
        expect(sendRes.ok(), `POST /invoices/${createdInv.id}/status (SENT) gagal: ${sendRes.status()}`).toBeTruthy();
      }

      const payBtn = finance.page.getByRole("button", { name: /Catat pembayaran/i }).first();
      await expect(payBtn).toBeVisible({ timeout: 10_000 });
      await payBtn.click();

      const payDialog = finance.page.getByRole("dialog").last();
      await expect(payDialog).toBeVisible({ timeout: 10_000 });

      const refInput = payDialog.getByPlaceholder(/TRF-BCA/i).first();
      if (await refInput.isVisible().catch(() => false)) {
        await refInput.fill(`TRF-E2E-${runId}`);
      }

      // Pastikan akun Kas/Bank terpilih dengan klik metode TRANSFER
      const transferBtn = payDialog.getByRole("button", { name: /^TRANSFER$/i }).first();
      if (await transferBtn.isVisible().catch(() => false)) {
        await transferBtn.click();
      }

      if ((await payDialog.locator('input[type="file"]').count()) > 0) {
        await uploadDummyFile(payDialog);
      }

      const [payRes] = await Promise.all([
        finance.page.waitForResponse(
          (r) =>
            r.url().includes(`/invoices/${createdInv.id}/payments`) &&
            r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        payDialog.getByRole("button", { name: /Simpan Pembayaran/i }).click(),
      ]);
      expect(payRes.ok(), `POST /invoices/${createdInv.id}/payments gagal: ${payRes.status()}`).toBeTruthy();
      const updatedInvAfterPay = (await payRes.json()) as {
        id?: number;
        payments?: Array<{ id: number }>;
      };

      // ── 7. API Cross-Check Akhir: Status Invoice LUNAS & Jurnal Balance ──
      const invAfter = await adminApi.getInvoiceOut(createdInv.id);
      expect(String(invAfter.status || "").toUpperCase()).toMatch(/LUNAS|PAID/);

      const paymentId = updatedInvAfterPay.payments?.[0]?.id ?? invAfter.payments?.[0]?.id;
      expect(paymentId, "Invoice harus memiliki minimal 1 data Payment setelah pembayaran").toBeGreaterThan(0);

      await adminApi.expectBalancedJournals("InvoiceOut", createdInv.id, 1);
      await adminApi.expectBalancedJournals("Payment", paymentId!, 1);
    } finally {
      await sales.close();
      await pm.close();
      await gudang.close();
      await finance.close();
    }
  });
});
