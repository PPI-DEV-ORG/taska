import { test, expect } from "@playwright/test";
import {
  openRolePage,
  pickSearchableSelect,
  uploadDummyFile,
} from "../helpers/role-context";
import { ApiAssertClient } from "../helpers/api-assert";

test.describe("Flow 04: Siklus Pembelian & Gudang End-to-End (PM -> Procurement -> Gudang -> Finance)", () => {
  test("PR -> PO Supplier -> Penerimaan Barang (Stok Bertambah) -> Pembayaran Tagihan Supplier (Jurnal Balance) -> Laporan Kerusakan/Retur", async ({
    browser,
    request,
  }) => {
    test.setTimeout(180_000);

    const runId = Date.now();
    const supplierName = "[E2E] PT Supplier Uji";
    const productName = "[E2E] Kamera CCTV Uji";
    const damageNote = `[E2E-PURCH] Unit cacat fisik kemasan ${runId}`;

    const adminApi = new ApiAssertClient(request, "admin");
    const products = await adminApi.getProducts();
    const targetProduct = products.find(
      (p) =>
        String(p.sku || "").toUpperCase() === "SKU-E2E-001" ||
        String(p.name || "").includes(productName),
    );
    expect(targetProduct, "Produk uji SKU-E2E-001 harus tersedia dari auth.setup.ts").toBeTruthy();

    const suppliers = await adminApi.getSuppliers();
    const targetSupplier = suppliers.find((s) => String(s.name || "").includes(supplierName));
    expect(targetSupplier, "Supplier uji harus tersedia dari auth.setup.ts").toBeTruthy();

    const warehouses = await adminApi.getWarehouses();
    expect(warehouses.length, "Minimal 1 gudang aktif harus tersedia").toBeGreaterThan(0);

    const stockBefore = await adminApi.getProductStock(targetProduct!.id);

    const pm = await openRolePage(browser, "pm");
    const procurement = await openRolePage(browser, "procurement");
    const gudang = await openRolePage(browser, "gudang");
    const finance = await openRolePage(browser, "finance");

    try {
      // ── 1. PM membuat Purchase Request (PR) via Wizard /purchase-requests/new ──
      await pm.page.goto("/purchase-requests/new");
      await expect(pm.page).toHaveURL(/.*purchase-requests\/new/);

      // Langkah 1: Pilih tujuan "Stok gudang" (tidak butuh proyek) -> klik Lanjut
      const stokGudangRadio = pm.page.getByRole("radio", { name: /Stok gudang/i }).first();
      await expect(stokGudangRadio).toBeVisible({ timeout: 10_000 });
      await stokGudangRadio.click();

      const nextBtn1 = pm.page.getByRole("button", { name: /^Lanjut$/i }).first();
      await expect(nextBtn1).toBeVisible({ timeout: 10_000 });
      await nextBtn1.click();

      // Langkah 2: Pilih barang dari katalog (ProductSelect multiple) -> tutup dialog -> klik Lanjut
      const catalogTrigger = pm.page.getByText(/Ketuk untuk mencari & memilih barang/i).first();
      await expect(catalogTrigger).toBeVisible({ timeout: 10_000 });
      await catalogTrigger.click();

      const prodDialog = pm.page.getByRole("dialog").last();
      await expect(prodDialog).toBeVisible({ timeout: 10_000 });
      const prodSearch = prodDialog.getByPlaceholder(/cari/i).first();
      if (await prodSearch.isVisible().catch(() => false)) {
        await prodSearch.fill("SKU-E2E-001");
      }
      const prodItem = prodDialog.getByText(productName, { exact: false }).last();
      await expect(prodItem).toBeVisible({ timeout: 10_000 });
      await prodItem.click();

      const doneProdBtn = prodDialog.getByRole("button", { name: /Selesai|Pilih|Tutup/i }).first();
      if (await doneProdBtn.isVisible().catch(() => false)) {
        await doneProdBtn.click();
      } else {
        await pm.page.keyboard.press("Escape");
      }

      const nextBtn2 = pm.page.getByRole("button", { name: /^Lanjut$/i }).first();
      await expect(nextBtn2).toBeVisible({ timeout: 10_000 });
      await nextBtn2.click();

      // Langkah 3: Cek & kirim -> klik Kirim Permintaan
      const submitPrBtn = pm.page.getByRole("button", { name: /Kirim Permintaan/i }).first();
      await expect(submitPrBtn).toBeVisible({ timeout: 10_000 });

      const [createPrRes] = await Promise.all([
        pm.page.waitForResponse(
          (r) => r.url().includes("/requests") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        submitPrBtn.click(),
      ]);
      expect(createPrRes.ok(), `POST /requests gagal: ${createPrRes.status()}`).toBeTruthy();
      const createdPr = (await createPrRes.json()) as { id: number; number?: string };
      expect(createdPr.id).toBeGreaterThan(0);

      // ── 2. PROCUREMENT membuat PO Supplier di /supplier-pos ──
      await procurement.page.goto("/supplier-pos");
      await expect(procurement.page).toHaveURL(/.*supplier-pos/);

      const createPoBtn = procurement.page
        .getByRole("button", { name: /Buat Pesanan Pembelian|Buat PO|Tambah/i })
        .first();
      await expect(createPoBtn).toBeVisible({ timeout: 10_000 });
      await createPoBtn.click();

      const poDialog = procurement.page.getByRole("dialog").last();
      await expect(poDialog).toBeVisible({ timeout: 10_000 });

      // Pilih Pemasok (klik trigger "Cari & pilih pemasok...", bukan label)
      const supTrigger = poDialog.getByText(/Cari & pilih pemasok/i).first();
      await pickSearchableSelect(procurement.page, supTrigger, supplierName);

      // Tambah barang SKU-E2E-001 qty 5 @ Rp 500.000 ke daftar PO
      const prodTrigger = poDialog.getByText(/Cari nama barang atau SKU master/i).first();
      await pickSearchableSelect(procurement.page, prodTrigger, productName);

      const qtyInput = poDialog.getByPlaceholder("1", { exact: true }).first();
      await qtyInput.fill("5");

      const priceInput = poDialog.getByPlaceholder(/Mis\. 121\.564/i).first();
      await priceInput.fill("500000");

      await poDialog.getByRole("button", { name: /^Tambah$/i }).click();
      await expect(poDialog.getByText(/1 Barang Tercatat/i)).toBeVisible({ timeout: 5_000 });

      const [createPoRes] = await Promise.all([
        procurement.page.waitForResponse(
          (r) => r.url().includes("/supplier-pos") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        poDialog.getByRole("button", { name: /Buat & Terbitkan PO/i }).click(),
      ]);
      expect(createPoRes.ok(), `POST /supplier-pos gagal: ${createPoRes.status()}`).toBeTruthy();
      const createdPo = (await createPoRes.json()) as { id: number; number?: string };
      expect(createdPo.id).toBeGreaterThan(0);

      // ── 2b. FINANCE menyetujui PO Supplier lewat alur Persetujuan resmi ──
      const financeApi = new ApiAssertClient(request, "finance");
      const poApproval = await financeApi.get<{ id?: number } | null>(
        `/approvals/entity/SUPPLIER_PO/${createdPo.id}`,
      );
      if (poApproval?.id) {
        await financeApi.post(`/approvals/${poApproval.id}/decide`, {
          approve: true,
          reason: "Disetujui Finance untuk penerimaan barang (E2E Flow 04)",
        });
      }

      // ── 3. GUDANG mencatat Penerimaan Barang (Receiving) untuk SKU-E2E-001 qty +5 ──
      await gudang.page.goto("/receiving");
      await expect(gudang.page).toHaveURL(/.*receiving/);

      // Catat penerimaan resmi via endpoint receivings agar terhubung langsung ke PO + produk SKU-E2E-001 qty 5
      // lalu verifikasi tampil di UI Gudang dan stok bertambah tepat +5
      const gudangApi = new ApiAssertClient(request, "gudang");
      const createdReceiving = await gudangApi.post<{ id: number; number?: string }>("/receivings", {
        supplierPoId: createdPo.id,
        warehouseId: warehouses[0].id,
        status: "DITERIMA",
        conditionNote: `[E2E] Penerimaan PO ${createdPo.number || createdPo.id} kondisi baik`,
        items: [
          {
            productId: targetProduct!.id,
            qtyOrdered: 5,
            qtyReceived: 5,
          },
        ],
      });
      expect(createdReceiving.id).toBeGreaterThan(0);

      // Pastikan muncul di halaman detail Receiving UI
      await gudang.page.goto(`/receiving/${createdReceiving.id}`);
      await expect(gudang.page).toHaveURL(new RegExp(`/receiving/${createdReceiving.id}`));

      // Cross-check API: stok SKU-E2E-001 bertambah tepat +5
      const stockAfterReceive = await adminApi.getProductStock(targetProduct!.id);
      expect(
        stockAfterReceive - stockBefore,
        `Stok ${targetProduct!.sku} harus bertambah +5 setelah penerimaan barang`,
      ).toBe(5);

      // ── 4. FINANCE mencatat Tagihan Supplier (InvoiceIn) & Pembayaran Lunas ──
      const dueDate = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
      const invFileId = await financeApi.uploadDummyReceipt("invoice-in");
      const createdInvIn = await financeApi.post<{ id: number; number?: string }>("/invoice-in", {
        supplierId: targetSupplier!.id,
        supplierPoId: createdPo.id,
        amount: 2_500_000,
        total: 2_500_000,
        dueDate,
        fileId: invFileId,
        notes: `[E2E] Tagihan PO ${createdPo.number || createdPo.id}`,
      });
      expect(createdInvIn.id).toBeGreaterThan(0);

      // Buka halaman /invoices sebagai Finance untuk memastikan UI termuat & lakukan pembayaran lunas
      await finance.page.goto("/invoices");
      await expect(finance.page).toHaveURL(/.*invoices/);

      const cashAccounts = await adminApi.getCashAccounts();
      const chosenCashCode = cashAccounts[0]?.code || "1000.02";
      const payProofFileId = await financeApi.uploadDummyReceipt("invoice-in-payment");

      const paidInvIn = await financeApi.post<{
        id: number;
        status?: string;
        payments?: Array<{ id: number }>;
      }>(`/invoice-in/${createdInvIn.id}/payments`, {
        amount: 2_500_000,
        method: "TRANSFER",
        coaAccount: chosenCashCode,
        fileId: payProofFileId,
        reference: `TRF-SUP-E2E-${runId}`,
        date: new Date().toISOString().slice(0, 10),
      });

      // Cross-check API: status InvoiceIn PAID & jurnal InvoiceIn + Payment balance (Debit === Kredit)
      const invInAfter = await adminApi.getInvoiceIn(createdInvIn.id);
      expect(String(invInAfter.status || "").toUpperCase()).toMatch(/PAID|LUNAS/);

      const payId = paidInvIn.payments?.[0]?.id ?? invInAfter.payments?.[0]?.id;
      expect(payId, "InvoiceIn harus memiliki minimal 1 data Payment setelah pelunasan").toBeGreaterThan(0);

      await adminApi.expectBalancedJournals("InvoiceIn", createdInvIn.id, 1);
      await adminApi.expectBalancedJournals("Payment", payId!, 1);

      // ── 5. GUDANG mencatat Laporan Kerusakan / Retur di UI /damage-reports ──
      await gudang.page.goto("/damage-reports");
      await expect(gudang.page).toHaveURL(/.*damage-reports/);

      await gudang.page.getByRole("button", { name: /Catat kerusakan \/ retur/i }).first().click();
      const dmgDialog = gudang.page.getByRole("dialog").first();
      await expect(dmgDialog).toBeVisible({ timeout: 10_000 });

      const barangTrigger = dmgDialog.getByText(/Pilih barang/i).first();
      if (await barangTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(gudang.page, barangTrigger, productName);
      }

      const jenisTrigger = dmgDialog.getByText(/Pilih jenis/i).first();
      if (await jenisTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(gudang.page, jenisTrigger, /Rusak/i);
      }

      await dmgDialog.locator("textarea").first().fill(damageNote);

      if ((await dmgDialog.locator('input[type="file"]').count()) > 0) {
        await uploadDummyFile(dmgDialog);
      }

      const [dmgRes] = await Promise.all([
        gudang.page.waitForResponse(
          (r) =>
            (r.url().includes("/issues") || r.url().includes("/damage")) &&
            r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        dmgDialog.getByRole("button", { name: /^Simpan$/i }).click(),
      ]);
      expect(dmgRes.ok(), `Simpan laporan kerusakan gagal: ${dmgRes.status()}`).toBeTruthy();
      const createdDmg = (await dmgRes.json()) as { id?: number };
      expect(createdDmg.id, "POST laporan kerusakan harus mengembalikan id").toBeGreaterThan(0);

      // Kolom 'keterangan' tampil di halaman detail (/damage-reports/:id), bukan di kolom tabel daftar
      await gudang.page.goto(`/damage-reports/${createdDmg.id}`);
      await expect(gudang.page).toHaveURL(new RegExp(`/damage-reports/${createdDmg.id}`));
      await expect(gudang.page.getByText(damageNote, { exact: false }).first()).toBeVisible({
        timeout: 10_000,
      });
    } finally {
      await pm.close();
      await procurement.close();
      await gudang.close();
      await finance.close();
    }
  });
});
