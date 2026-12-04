import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { UsersService } from "./users.service.js";
import { UploadService } from "../upload/upload.service.js";
import type { RequestUser } from "../common/decorators/current-user.decorator.js";

describe("Security Guards — UsersService & UploadService", () => {
  const adminActor: RequestUser = { id: 2, email: "admin@test.id", name: "Admin", role: "ADMIN" };
  const superActor: RequestUser = { id: 1, email: "sa@test.id", name: "SA", role: "SUPER_ADMIN" };
  const salesActor: RequestUser = { id: 3, email: "sales@test.id", name: "Sales", role: "SALES" };

  it("menolak non-SUPER_ADMIN membuat akun SUPER_ADMIN", async () => {
    const prisma = { main: { user: { findUnique: vi.fn().mockResolvedValue(null) } } } as never;
    const svc = new UsersService(prisma);

    await expect(
      svc.create(
        { email: "new@test.id", name: "New SA", password: "StrongPassword123!", role: "SUPER_ADMIN" as never },
        adminActor,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it("menolak non-SUPER_ADMIN mengubah akun SUPER_ADMIN", async () => {
    const prisma = {
      main: {
        user: {
          findUnique: vi.fn().mockResolvedValue({ id: 1, email: "sa@test.id", role: "SUPER_ADMIN" }),
        },
      },
    } as never;
    const svc = new UsersService(prisma);

    await expect(svc.update(1, { name: "Hacked" }, adminActor)).rejects.toThrow(ForbiddenException);
  });

  it("menolak membuat user tanpa password minimal 8 karakter", async () => {
    const prisma = { main: { user: { findUnique: vi.fn().mockResolvedValue(null) } } } as never;
    const svc = new UsersService(prisma);

    await expect(
      svc.create({ email: "u@test.id", name: "U", password: "short", role: "SALES" as never }, superActor),
    ).rejects.toThrow(BadRequestException);
  });

  it("menolak user menghapus akunnya sendiri", async () => {
    const prisma = { main: { user: { findUnique: vi.fn() } } } as never;
    const svc = new UsersService(prisma);

    await expect(svc.remove(1, superActor)).rejects.toThrow(BadRequestException);
  });

  it("menolak SALES membaca file payroll/absensi milik orang lain (anti-IDOR)", async () => {
    const prisma = {
      main: {
        file: {
          findUnique: vi.fn().mockResolvedValue({
            id: 99,
            uploadedById: 1,
            refType: "payroll",
            path: "dokumen/slip-gaji.pdf",
          }),
        },
      },
    } as never;
    const settings = { getNumber: vi.fn() } as never;
    const config = { get: vi.fn().mockReturnValue("./uploads") } as never;
    const uploadSvc = new UploadService(prisma, settings, config);

    await expect(uploadSvc.assertCanRead(99, salesActor)).rejects.toThrow(ForbiddenException);
  });

  it("mengizinkan pengunggah membaca filenya sendiri", async () => {
    const prisma = {
      main: {
        file: {
          findUnique: vi.fn().mockResolvedValue({
            id: 100,
            uploadedById: 3,
            refType: "dokumen",
            path: "dokumen/file-pribadi.pdf",
          }),
        },
      },
    } as never;
    const settings = { getNumber: vi.fn() } as never;
    const config = { get: vi.fn().mockReturnValue("./uploads") } as never;
    const uploadSvc = new UploadService(prisma, settings, config);

    await expect(uploadSvc.assertCanRead(100, salesActor)).resolves.toBeUndefined();
  });
});
