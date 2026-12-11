import { expect, type APIRequestContext } from "@playwright/test";
import fs from "fs";
import { authFileFor, DUMMY_RECEIPT_PATH, type TestRole } from "./role-context";

export function testApiUrl(): string {
  return (process.env.TEST_API_URL || "http://localhost:3030/api").replace(/\/+$/, "");
}

/**
 * Baca access token dari storageState Playwright untuk role tertentu.
 */
export function readAccessToken(role: TestRole): string {
  const filePath = authFileFor(role);
  if (!fs.existsSync(filePath)) {
    throw new Error(`File auth untuk role '${role}' tidak ditemukan: ${filePath}. Jalankan setup terlebih dahulu.`);
  }
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as {
    origins?: Array<{ localStorage?: Array<{ name: string; value: string }> }>;
  };
  for (const origin of raw.origins ?? []) {
    const entry = (origin.localStorage ?? []).find((kv) => kv.name === "akuntra_access");
    if (entry?.value) return entry.value;
  }
  throw new Error(`Token akuntra_access tidak ditemukan di ${filePath}`);
}

export class ApiAssertClient {
  private readonly baseUrl: string;
  private readonly token: string;

  constructor(
    private readonly request: APIRequestContext,
    role: TestRole = "admin",
  ) {
    this.baseUrl = testApiUrl();
    this.token = readAccessToken(role);
  }

  private headers(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.token}`,
      "Content-Type": "application/json",
    };
  }

  async get<T = any>(endpoint: string): Promise<T> {
    const url = `${this.baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
    const res = await this.request.get(url, { headers: this.headers() });
    if (!res.ok()) {
      throw new Error(`GET ${url} gagal (${res.status()}): ${await res.text()}`);
    }
    return (await res.json()) as T;
  }

  async post<T = any>(endpoint: string, data?: unknown): Promise<T> {
    const url = `${this.baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
    const res = await this.request.post(url, { headers: this.headers(), data });
    if (!res.ok()) {
      throw new Error(`POST ${url} gagal (${res.status()}): ${await res.text()}`);
    }
    return (await res.json()) as T;
  }

  async patch<T = any>(endpoint: string, data?: unknown): Promise<T> {
    const url = `${this.baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
    const res = await this.request.patch(url, { headers: this.headers(), data });
    if (!res.ok()) {
      throw new Error(`PATCH ${url} gagal (${res.status()}): ${await res.text()}`);
    }
    return (await res.json()) as T;
  }

  async uploadDummyReceipt(category = "e2e-test"): Promise<number> {
    const url = `${this.baseUrl}/files?kind=foto&category=${encodeURIComponent(category)}`;
    const buffer = fs.readFileSync(DUMMY_RECEIPT_PATH);
    const res = await this.request.post(url, {
      headers: { Authorization: `Bearer ${this.token}` },
      multipart: {
        file: {
          name: "dummy-receipt.png",
          mimeType: "image/png",
          buffer,
        },
      },
    });
    if (!res.ok()) {
      throw new Error(`POST ${url} gagal (${res.status()}): ${await res.text()}`);
    }
    const body = (await res.json()) as { id?: number; file?: { id: number } };
    const id = body.id ?? body.file?.id;
    if (!id) throw new Error(`Response upload tidak mengembalikan fileId: ${JSON.stringify(body)}`);
    return id;
  }

  async uploadDummyFile(category = "task-proof", filePath = DUMMY_RECEIPT_PATH): Promise<number> {
    const url = `${this.baseUrl}/files?kind=foto&category=${encodeURIComponent(category)}`;
    const res = await this.request.post(url, {
      headers: { Authorization: `Bearer ${this.token}` },
      multipart: {
        file: {
          name: "dummy-proof.png",
          mimeType: "image/png",
          buffer: fs.readFileSync(filePath),
        },
      },
    });
    if (!res.ok()) {
      throw new Error(`POST ${url} gagal (${res.status()}): ${await res.text()}`);
    }
    const body = (await res.json()) as { id?: number; file?: { id: number } };
    const fileId = body.id ?? body.file?.id;
    if (!fileId) throw new Error(`Response upload tidak mengembalikan file id: ${JSON.stringify(body)}`);
    return fileId;
  }

  async getCurrentUser(): Promise<{ id: number; email: string; name: string; role: string }> {
    return this.get("/auth/me");
  }

  async getPettyCashWallet(employeeId: number): Promise<{
    balance: number;
    available: number;
    pendingCount?: number;
    pendingAmount?: number;
  }> {
    const res = await this.get<any>(`/cash-advances/wallet?employeeId=${employeeId}`);
    const w = res?.mine ?? res;
    return {
      balance: Number(w?.balance ?? 0),
      available: Number(w?.available ?? 0),
      pendingCount: w?.pendingCount != null ? Number(w.pendingCount) : undefined,
      pendingAmount: w?.pendingAmount != null ? Number(w.pendingAmount) : undefined,
    };
  }

  async getPettyCashWalletHistory(employeeId: number): Promise<
    Array<{
      key?: string;
      kind: string;
      title: string;
      amount: number;
      status?: string;
      ref?: string;
    }>
  > {
    const res = await this.get<any>(`/cash-advances/wallet/history?employeeId=${employeeId}`);
    return Array.isArray(res) ? res : (res?.entries ?? res?.items ?? res?.data ?? []);
  }

  async getCashAdvances(): Promise<any[]> {
    const res = await this.get<any>("/cash-advances?limit=100");
    return Array.isArray(res) ? res : (res?.items ?? res?.data ?? []);
  }

  async getExpenses(): Promise<any[]> {
    const res = await this.get<any>("/expenses?limit=100");
    return Array.isArray(res) ? res : (res?.items ?? res?.data ?? []);
  }

  async getCashAccounts(): Promise<Array<{ code: string; name: string }>> {
    const res = await this.get<any>("/accounting/accounts?cash=true&postable=true");
    return Array.isArray(res) ? res : (res?.items ?? res?.data ?? []);
  }

  async getProject(id: number): Promise<any> {
    return this.get(`/projects/${id}`);
  }

  async getInvoiceOut(id: number): Promise<any> {
    return this.get(`/invoices/${id}`);
  }

  async getQuotation(id: number): Promise<any> {
    return this.get(`/quotations/${id}`);
  }

  async getDocumentFormats(): Promise<Record<string, string>> {
    const res = await this.get<any>("/settings/company").catch(() => ({}));
    return (res?.docNumberFormats ?? res?.documentFormats ?? {}) as Record<string, string>;
  }

  async getProducts(): Promise<Array<{ id: number; sku?: string; name: string; stock?: number }>> {
    const res = await this.get<any>("/products?limit=200");
    return Array.isArray(res) ? res : (res?.items ?? res?.data ?? []);
  }

  async getSuppliers(): Promise<Array<{ id: number; name: string }>> {
    const res = await this.get<any>("/suppliers?limit=100");
    return Array.isArray(res) ? res : (res?.items ?? res?.data ?? []);
  }

  async getWarehouses(): Promise<Array<{ id: number; name: string }>> {
    const res = await this.get<any>("/warehouses?limit=50");
    return Array.isArray(res) ? res : (res?.items ?? res?.data ?? []);
  }

  async getProductStock(productId: number): Promise<number> {
    const prod = await this.get<any>(`/products/${productId}`);
    return Number(prod?.stock ?? 0);
  }

  async getInvoiceIn(id: number): Promise<any> {
    return this.get(`/invoice-in/${id}`);
  }

  async getJournalsBySource(sourceType: string, sourceId: number): Promise<
    Array<{
      id: number;
      entryNo: string;
      status: string;
      sourceType: string;
      sourceId: number;
      sourceEvent?: string | null;
      lines: Array<{
        accountCode: string;
        debit: number | string;
        credit: number | string;
      }>;
    }>
  > {
    const res = await this.get<any>("/accounting/journals?limit=200&sort=newest");
    const items: any[] = Array.isArray(res) ? res : (res?.items ?? res?.data ?? []);
    return items.filter(
      (j) =>
        String(j.sourceType).toUpperCase() === sourceType.toUpperCase() &&
        Number(j.sourceId) === Number(sourceId),
    );
  }

  /**
   * Pastikan setiap jurnal untuk dokumen tertentu seimbang (Debit === Kredit, rupiah utuh).
   */
  async expectBalancedJournals(
    sourceType: string,
    sourceId: number,
    minEntries = 1,
  ): Promise<
    Array<{
      id: number;
      entryNo: string;
      status: string;
      sourceEvent?: string | null;
      lines: Array<{ accountCode: string; debit: number; credit: number }>;
    }>
  > {
    const entries = await this.getJournalsBySource(sourceType, sourceId);
    expect(
      entries.length,
      `Minimal ${minEntries} jurnal untuk ${sourceType}#${sourceId} harus terbentuk`,
    ).toBeGreaterThanOrEqual(minEntries);

    return entries.map((entry) => {
      const normalizedLines = entry.lines.map((l) => ({
        accountCode: l.accountCode,
        debit: Math.round(Number(l.debit || 0)),
        credit: Math.round(Number(l.credit || 0)),
      }));
      const totalDebit = normalizedLines.reduce((s, l) => s + l.debit, 0);
      const totalCredit = normalizedLines.reduce((s, l) => s + l.credit, 0);
      expect(
        totalDebit,
        `Jurnal ${entry.entryNo} (${sourceType}#${sourceId}) tidak balance: D=${totalDebit} vs K=${totalCredit}`,
      ).toBe(totalCredit);
      expect(totalDebit, `Jurnal ${entry.entryNo} bernilai 0`).toBeGreaterThan(0);
      return {
        id: entry.id,
        entryNo: entry.entryNo,
        status: entry.status,
        sourceEvent: entry.sourceEvent,
        lines: normalizedLines,
      };
    });
  }
}
