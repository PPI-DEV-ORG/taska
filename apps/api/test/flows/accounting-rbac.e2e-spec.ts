import dotenv from "dotenv";
import path from "path";
import { describe, it, expect, beforeAll } from "vitest";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env.test") });

const API_URL = (process.env.TEST_API_URL || "http://localhost:3030/api").replace(/\/+$/, "");
const ADMIN_EMAIL = process.env.TEST_ADMIN_EMAIL || "superadmin@akuntra.co.id";
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || "";
const USER_PASSWORD = process.env.TEST_USER_PASSWORD || "TestUser123!";

async function apiReq(
  method: string,
  endpoint: string,
  token?: string,
  body?: unknown,
): Promise<{ status: number; data: any }> {
  const res = await fetch(`${API_URL}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "Content-Type": "application/json",
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function login(email: string, password: string): Promise<string> {
  const res = await apiReq("POST", "/auth/login", undefined, { email, password });
  if (res.status !== 200) {
    throw new Error(`Login ${email} gagal (${res.status}): ${JSON.stringify(res.data)}`);
  }
  const token = res.data?.accessToken || res.data?.token;
  if (!token) throw new Error(`Token tidak ditemukan untuk ${email}`);
  return token;
}

describe("Phase 4: API Guardrails (RBAC, Period CLOSED 409, Integritas Jurnal)", () => {
  let adminToken = "";
  let financeToken = "";
  let teknisiToken = "";
  let salesToken = "";

  beforeAll(async () => {
    if (process.env.TEST_ALLOW_MUTATION !== "true") {
      throw new Error(
        "Safety guard: set TEST_ALLOW_MUTATION=\"true\" di .env.test sebelum menjalankan API guardrails.",
      );
    }
    if (!ADMIN_PASSWORD) {
      throw new Error("TEST_ADMIN_PASSWORD wajib diisi di .env.test.");
    }

    adminToken = await login(ADMIN_EMAIL, ADMIN_PASSWORD);

    // Pastikan user test tersedia (idempotent jika test:api:flows dijalankan sebelum Playwright setup)
    const usersRes = await apiReq("GET", "/users?limit=200", adminToken);
    const list: Array<{ email?: string }> = Array.isArray(usersRes.data)
      ? usersRes.data
      : (usersRes.data?.items ?? usersRes.data?.data ?? []);
    const emails = new Set(list.map((u) => String(u.email || "").toLowerCase()));

    const needed = [
      { email: "finance.e2e@akuntra.co.id", name: "E2E Finance", role: "FINANCE" },
      { email: "teknisi.e2e@akuntra.co.id", name: "E2E Teknisi", role: "TEKNISI" },
      { email: "sales.e2e@akuntra.co.id", name: "E2E Sales", role: "SALES" },
    ];
    for (const u of needed) {
      if (!emails.has(u.email)) {
        await apiReq("POST", "/users", adminToken, {
          ...u,
          password: USER_PASSWORD,
          status: "AKTIF",
        });
      }
    }

    financeToken = await login("finance.e2e@akuntra.co.id", USER_PASSWORD);
    teknisiToken = await login("teknisi.e2e@akuntra.co.id", USER_PASSWORD);
    salesToken = await login("sales.e2e@akuntra.co.id", USER_PASSWORD);
  });

  it("RBAC: Teknisi & Sales ditolak (403) mengakses Jurnal Umum akuntansi", async () => {
    const tekRes = await apiReq("GET", "/accounting/journals?limit=5", teknisiToken);
    expect(tekRes.status).toBe(403);

    const salesRes = await apiReq("GET", "/accounting/journals?limit=5", salesToken);
    expect(salesRes.status).toBe(403);
  });

  it("RBAC: Teknisi tidak melihat field harga beli (purchasePrice / avgCost) di daftar produk", async () => {
    const prodRes = await apiReq("GET", "/products?limit=20", teknisiToken);
    expect(prodRes.status).toBe(200);
    const items: any[] = Array.isArray(prodRes.data)
      ? prodRes.data
      : (prodRes.data?.items ?? prodRes.data?.data ?? []);
    for (const item of items) {
      expect(
        item.purchasePrice ?? null,
        `purchasePrice bocor ke role TEKNISI pada produk ${item.name}`,
      ).toBeNull();
      expect(
        item.avgCost ?? null,
        `avgCost bocor ke role TEKNISI pada produk ${item.name}`,
      ).toBeNull();
    }
  });

  it("RBAC: Finance (non-Bos/SuperAdmin) ditolak (403) saat approve tutup buku periode", async () => {
    const res = await apiReq("POST", "/accounting/periods/2026/1/approve-close", financeToken);
    expect(res.status).toBe(403);
  });

  it("Period Lock: Posting transaksi ke periode berstatus CLOSED ditolak dengan HTTP 409", async () => {
    // Wajib >= CUTOFF_DATE (2026-01-01 WIB) agar PostingService tidak skip karena rule cut-off
    const year = 2026;
    const month = 1;
    const closedDate = "2026-01-15";
    let createdExpId: number | null = null;

    try {
      // Tutup periode Januari 2026 (bila belum CLOSED)
      const reqClose = await apiReq("POST", `/accounting/periods/${year}/${month}/request-close`, adminToken);
      if (![200, 201].includes(reqClose.status)) {
        const msg = JSON.stringify(reqClose.data);
        expect(msg, `request-close ${year}/${month} gagal (${reqClose.status}): ${msg}`).toContain("CLOSED");
      }

      const appClose = await apiReq("POST", `/accounting/periods/${year}/${month}/approve-close`, adminToken);
      if (![200, 201].includes(appClose.status)) {
        const msg = JSON.stringify(appClose.data);
        expect(msg, `approve-close ${year}/${month} gagal (${appClose.status}): ${msg}`).toContain("CLOSED");
      }

      // Pastikan periode 2026/1 benar-benar berstatus CLOSED di DB
      const periodsRes = await apiReq("GET", `/accounting/periods?year=${year}`, adminToken);
      const periods: Array<{ month: number; status: string }> = Array.isArray(periodsRes.data)
        ? periodsRes.data
        : (periodsRes.data?.items ?? periodsRes.data?.data ?? []);
      const jan = periods.find((p) => Number(p.month) === month);
      expect(jan?.status, `Periode ${year}-${month} harus CLOSED sebelum uji 409`).toBe("CLOSED");

      // Buat pengeluaran di tanggal periode CLOSED, lalu setujui agar PostingService dipanggil pada exp.date (2026-01-15)
      const expRes = await apiReq("POST", "/expenses", adminToken, {
        date: closedDate,
        description: `[E2E-409] Uji periode tertutup ${Date.now()}`,
        amount: 25_000,
        fundingSource: "PERUSAHAAN",
      });
      if (expRes.status === 201 || expRes.status === 200) {
        createdExpId = expRes.data?.id ?? null;
        const approveRes = await apiReq("POST", `/expenses/${createdExpId}/status`, adminToken, {
          status: "DISETUJUI",
        });
        expect(
          approveRes.status,
          `Posting pengeluaran di periode CLOSED (${closedDate}) wajib ditolak dengan 409, status=${approveRes.status}, body=${JSON.stringify(approveRes.data)}`,
        ).toBe(409);
      } else {
        expect(expRes.status, `POST /expenses body=${JSON.stringify(expRes.data)}`).toBe(409);
      }
    } finally {
      // Bersihkan draft pengeluaran uji & wajib buka kembali periode 2026/1 agar DB test tetap bersih
      if (createdExpId) {
        await apiReq("DELETE", `/expenses/${createdExpId}`, adminToken).catch(() => {});
      }
      await apiReq("POST", `/accounting/periods/${year}/${month}/reopen`, adminToken, {
        reopenReason: "Cleanup otomatis setelah Phase 4 API guardrails test",
      });
    }
  });

  it("Integritas Akuntansi: 100% Jurnal Umum di DB test seimbang (SUM Debit === SUM Kredit)", async () => {
    const res = await apiReq("GET", "/accounting/journals?limit=500&sort=newest", adminToken);
    expect(res.status).toBe(200);
    const items: Array<{
      id: number;
      entryNo: string;
      lines: Array<{ debit: number | string; credit: number | string }>;
    }> = Array.isArray(res.data) ? res.data : (res.data?.items ?? res.data?.data ?? []);

    for (const entry of items) {
      const totalDebit = (entry.lines ?? []).reduce((s, l) => s + Math.round(Number(l.debit || 0)), 0);
      const totalCredit = (entry.lines ?? []).reduce((s, l) => s + Math.round(Number(l.credit || 0)), 0);
      expect(
        totalDebit,
        `Jurnal ${entry.entryNo} (#${entry.id}) tidak seimbang: Debit=${totalDebit} vs Kredit=${totalCredit}`,
      ).toBe(totalCredit);
    }
  });
});
