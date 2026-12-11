import { test, expect } from "@playwright/test";
import { openRolePage, pickSearchableSelect } from "../helpers/role-context";
import { ApiAssertClient } from "../helpers/api-assert";

test.describe("Flow 05: Request Barang, Pengiriman Supplier, Penerimaan UI & Stok Opname", () => {
  test("PM ajukan PR -> Finance/Admin setujui PR -> Cek Tracking Shipments -> Gudang Terima Barang lewat UI /receiving/new -> Cek Stok Opname", async ({
    browser,
    request,
  }) => {
    test.setTimeout(150_000);

    const runId = Date.now();
    const adminApi = new ApiAssertClient(request, "admin");

    const pm = await openRolePage(browser, "pm");
    const admin = await openRolePage(browser, "admin");
    const procurement = await openRolePage(browser, "procurement");
    const gudang = await openRolePage(browser, "gudang");

    try {
      // ── 1. PM mengajukan Request Barang (PR) via Wizard 3 langkah ──
      await pm.page.goto("/purchase-requests");
      await expect(pm.page).toHaveURL(/.*purchase-requests/);

      await pm.page.getByRole("button", { name: /Buat permintaan/i }).first().click();
      await expect(pm.page).toHaveURL(/.*purchase-requests\/new/);

      // Langkah 1: Pilih tujuan "Stok gudang" (tidak butuh proyek) -> klik Lanjut
      const stokGudangRadio = pm.page.getByRole("radio", { name: /Stok gudang/i }).first();
      await expect(stokGudangRadio).toBeVisible({ timeout: 10_000 });
      await stokGudangRadio.click();

      await pm.page.getByRole("button", { name: /^Lanjut$/i }).first().click();

      // Langkah 2: Pilih barang dari katalog (SKU-E2E-001) -> tutup dialog -> klik Lanjut
      const catalogTrigger = pm.page.getByText(/Ketuk untuk mencari & memilih barang/i).first();
      await expect(catalogTrigger).toBeVisible({ timeout: 10_000 });
      await catalogTrigger.click();

      const prodDialog = pm.page.getByRole("dialog").last();
      await expect(prodDialog).toBeVisible({ timeout: 10_000 });
      const prodSearch = prodDialog.getByPlaceholder(/cari/i).first();
      if (await prodSearch.isVisible().catch(() => false)) {
        await prodSearch.fill("SKU-E2E-001");
      }
      const prodItem = prodDialog.getByText("[E2E] Kamera CCTV Uji", { exact: false }).last();
      await expect(prodItem).toBeVisible({ timeout: 10_000 });
      await prodItem.click();

      const doneProdBtn = prodDialog.getByRole("button", { name: /Selesai|Pilih|Tutup/i }).first();
      if (await doneProdBtn.isVisible().catch(() => false)) {
        await doneProdBtn.click();
      } else {
        await pm.page.keyboard.press("Escape");
      }

      await pm.page.getByRole("button", { name: /^Lanjut$/i }).first().click();

      // Langkah 3: Cek & kirim -> klik Kirim Permintaan
      const [createPrRes] = await Promise.all([
        pm.page.waitForResponse(
          (r) => r.url().includes("/requests") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        pm.page.getByRole("button", { name: /Kirim Permintaan|Ajukan Permintaan Barang/i }).first().click(),
      ]);
      expect(createPrRes.ok(), `POST /requests gagal: ${createPrRes.status()}`).toBeTruthy();
      const createdPr = (await createPrRes.json()) as { id: number; number?: string };
      expect(createdPr.id).toBeGreaterThan(0);

      // ── 2. ADMIN membuka detail PR & menyetujui statusnya ──
      await admin.page.goto(`/purchase-requests/${createdPr.id}`);
      await expect(admin.page).toHaveURL(new RegExp(`/purchase-requests/${createdPr.id}`));

      const ubahStatusBtn = admin.page.getByRole("button", { name: /Ubah status/i }).first();
      if (await ubahStatusBtn.isVisible().catch(() => false)) {
        await ubahStatusBtn.click();
        const statusDialog = admin.page.getByRole("dialog").last();
        await expect(statusDialog).toBeVisible({ timeout: 5_000 });
        await Promise.all([
          admin.page
            .waitForResponse(
              (r) =>
                r.url().includes(`/requests/${createdPr.id}`) &&
                ["POST", "PATCH"].includes(r.request().method()),
              { timeout: 15_000 },
            )
            .catch(() => {}),
          statusDialog.getByText(/^Disetujui$/i).first().click(),
        ]);
      }

      // ── 3. PROCUREMENT memverifikasi halaman Tracking Pengiriman Supplier (/shipments) ──
      await procurement.page.goto("/shipments");
      await expect(procurement.page).toHaveURL(/.*shipments/);
      await expect(procurement.page.getByText(/Pengiriman dari Pemasok/i).first()).toBeVisible({
        timeout: 10_000,
      });
      await expect(procurement.page.getByText(/Belum dikirim/i).first()).toBeVisible();
      await expect(procurement.page.getByText(/Dikirim/i).first()).toBeVisible();

      // ── 4. Pastikan ada PO Supplier yang sudah DISETUJUI lalu GUDANG terima barang lewat UI /receiving/new ──
      const suppliers = await adminApi.getSuppliers();
      const products = await adminApi.getProducts();
      const targetProd = products.find((p) => String(p.sku || "").toUpperCase() === "SKU-E2E-001") ?? products[0];
      expect(suppliers.length).toBeGreaterThan(0);
      expect(targetProd).toBeTruthy();

      const procurementApi = new ApiAssertClient(request, "procurement");
      const financeApi = new ApiAssertClient(request, "finance");

      const approvedPo = await procurementApi.post<{ id: number; number: string }>("/supplier-pos", {
        supplierId: suppliers[0].id,
        date: new Date().toISOString().slice(0, 10),
        total: 500_000,
        items: [{ productId: targetProd!.id, qty: 1, price: 500_000 }],
      });
      // Persetujuan PO dilakukan oleh Finance lewat alur Approval resmi (/approvals/:id/decide)
      const poApproval = await financeApi.get<{ id?: number; status?: string }>(
        `/approvals/entity/SUPPLIER_PO/${approvedPo.id}`,
      );
      if (poApproval?.id && poApproval.status !== "DISETUJUI") {
        await financeApi.post(`/approvals/${poApproval.id}/decide`, { approve: true });
      }

      await gudang.page.goto("/receiving");
      await expect(gudang.page).toHaveURL(/.*receiving/);

      await gudang.page.getByRole("button", { name: /Terima barang/i }).first().click();
      await expect(gudang.page).toHaveURL(/.*receiving\/new/);

      // Klik trigger dropdown yang menampilkan nomor PO (hindari teks label "Pilih PO Pemasok *")
      const poTrigger = gudang.page.getByText(/PO\/\d+/).first();
      if (await poTrigger.isVisible().catch(() => false)) {
        await pickSearchableSelect(gudang.page, poTrigger, approvedPo.number);
      }

      // Isi SN bila produk default yang terpilih ber-SN
      const snTextarea = gudang.page.getByPlaceholder(/SN-/i).first();
      if (await snTextarea.isVisible().catch(() => false)) {
        await snTextarea.fill(`SN-E2E-RCV-${runId}`);
      }

      const conditionInput = gudang.page.getByPlaceholder(/Kondisi kemasan|catatan/i).first();
      if (await conditionInput.isVisible().catch(() => false)) {
        await conditionInput.fill(`[E2E-RCV] Kemasan rapi & barang utuh ${runId}`);
      }

      const [rcvRes] = await Promise.all([
        gudang.page.waitForResponse(
          (r) => r.url().includes("/receivings") && r.request().method() === "POST",
          { timeout: 15_000 },
        ),
        gudang.page.getByRole("button", { name: /Simpan Penerimaan/i }).click(),
      ]);
      const rcvBodyText = await rcvRes.text();
      expect(rcvRes.ok(), `POST /receivings via UI gagal (${rcvRes.status()}): ${rcvBodyText}`).toBeTruthy();
      const createdRcv = JSON.parse(rcvBodyText) as { id: number };
      expect(createdRcv.id).toBeGreaterThan(0);

      // Verifikasi halaman detail penerimaan terbuka bersih
      await gudang.page.goto(`/receiving/${createdRcv.id}`);
      await expect(gudang.page).toHaveURL(new RegExp(`/receiving/${createdRcv.id}`));

      // ── 5. GUDANG membuka halaman Stok Opname (/opname) & verifikasi panel + dialog SN ──
      await gudang.page.goto("/opname");
      await expect(gudang.page).toHaveURL(/.*opname/);
      await expect(gudang.page.getByText("Stok Opname", { exact: true }).first()).toBeVisible({
        timeout: 10_000,
      });
      await expect(gudang.page.getByText("Total Produk").first()).toBeVisible();

      // Verifikasi stok summary API tetap sehat (0 error)
      const productsAfter = await adminApi.getProducts();
      expect(productsAfter.length).toBeGreaterThan(0);
    } finally {
      await pm.close();
      await admin.close();
      await procurement.close();
      await gudang.close();
    }
  });
});
