import { ForbiddenException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { UploadService } from "./upload.service.js";

function makeService(overrides: {
  fileRow?: { id: number; path: string; refType: string | null; refId: string | null; uploadedById: number | null } | null;
  taskDoc?: { id: number; assigneeId: number | null; project: { picId: number | null } | null } | null;
}) {
  const prisma = {
    main: {
      file: { findUnique: vi.fn().mockResolvedValue(overrides.fileRow ?? null) },
      invoiceOut: { findFirst: vi.fn().mockResolvedValue(null) },
      payment: { findFirst: vi.fn().mockResolvedValue(null) },
      expense: { findFirst: vi.fn().mockResolvedValue(null) },
      supplierPO: { findFirst: vi.fn().mockResolvedValue(null) },
      purchaseRequest: { findFirst: vi.fn().mockResolvedValue(null) },
      documentationPhoto: { findFirst: vi.fn().mockResolvedValue(null) },
      task: { findFirst: vi.fn().mockResolvedValue(overrides.taskDoc ?? null) },
    },
  };
  const config = { get: vi.fn().mockReturnValue(undefined) };
  return new UploadService(prisma as never, {} as never, config as never);
}

describe("UploadService.assertCanRead (bukti tugas)", () => {
  it("mengizinkan PM mengakses berkas bukti tugas dengan refType task-proof", async () => {
    const svc = makeService({
      fileRow: { id: 97, path: "dokumen/2026-12/proof.pdf", refType: "task-proof", refId: "42", uploadedById: 9 },
    });

    await expect(
      svc.assertCanRead(97, { id: 13, email: "pm@akuntra.co.id", name: "PM Iyan", role: "PM" }),
    ).resolves.toBeUndefined();
  });

  it("mengizinkan PM mengakses berkas bukti tugas lama tanpa refType lewat relasi task", async () => {
    const svc = makeService({
      fileRow: { id: 96, path: "dokumen/2026-12/legacy-proof.pdf", refType: null, refId: null, uploadedById: 9 },
      taskDoc: { id: 42, assigneeId: 9, project: { picId: 13 } },
    });

    await expect(
      svc.assertCanRead(96, { id: 13, email: "pm@akuntra.co.id", name: "PM Iyan", role: "PM" }),
    ).resolves.toBeUndefined();
  });

  it("tetap menolak role tanpa akses proyek/tugas pada berkas task-proof", async () => {
    const svc = makeService({
      fileRow: { id: 97, path: "dokumen/2026-12/proof.pdf", refType: "task-proof", refId: "42", uploadedById: 9 },
    });

    await expect(
      svc.assertCanRead(97, { id: 25, email: "guest@akuntra.co.id", name: "Guest", role: "GUEST_ONLY" }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("mengizinkan Finance mengakses bukti cash-advance dan clientPo lintas uploader", async () => {
    const svcCa = makeService({
      fileRow: { id: 101, path: "dokumen/2026-12/nota.jpg", refType: "cash-advance-item", refId: "5", uploadedById: 9 },
    });
    await expect(
      svcCa.assertCanRead(101, { id: 20, email: "fin@akuntra.co.id", name: "Finance", role: "FINANCE" }),
    ).resolves.toBeUndefined();

    const svcPo = makeService({
      fileRow: { id: 102, path: "dokumen/2026-12/po.pdf", refType: "clientPo", refId: "8", uploadedById: 9 },
    });
    await expect(
      svcPo.assertCanRead(102, { id: 20, email: "fin@akuntra.co.id", name: "Finance", role: "FINANCE" }),
    ).resolves.toBeUndefined();
  });

  it("mengizinkan semua pengguna login mengakses logo kop dokumen perusahaan", async () => {
    const svc = makeService({
      fileRow: { id: 103, path: "kop-logo/2026-12/logo.png", refType: "kop-logo", refId: null, uploadedById: 1 },
    });
    await expect(
      svc.assertCanRead(103, { id: 13, email: "pm@akuntra.co.id", name: "PM Iyan", role: "PM" }),
    ).resolves.toBeUndefined();
  });
});
