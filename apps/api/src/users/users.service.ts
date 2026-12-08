import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import bcrypt from "bcryptjs";
import { Role } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { PageQuery, paginate } from "../common/dto/page-query.js";
import type { RequestUser } from "../common/decorators/current-user.decorator.js";
import { CreateUserDto, UpdateUserDto } from "./dto/user.dto.js";

const BUILTIN_ROLES = new Set<string>(Object.values(Role));
const CUSTOM_ROLE_RE = /^[A-Z0-9_]{1,64}$/;

function isBuiltInRole(role: string): role is Role {
  return BUILTIN_ROLES.has(role);
}

const SELECT = {
  id: true,
  email: true,
  name: true,
  phone: true,
  position: true,
  department: true,
  bankName: true,
  bankAccountNo: true,
  bankAccountName: true,
  role: true,
  status: true,
  warehouseId: true,
  warehouse: { select: { id: true, name: true } },
  lastLoginAt: true,
  createdAt: true,
} as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(q: PageQuery & { role?: string; status?: string }) {
    const where = {
      ...(q.role ? { role: q.role as never } : {}),
      ...(q.status ? { status: q.status as never } : {}),
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q } },
              { email: { contains: q.q } },
              { department: { contains: q.q } },
              { bankName: { contains: q.q } },
              { bankAccountNo: { contains: q.q } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.main.user.findMany({
        where,
        select: SELECT,
        orderBy: { name: "asc" },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.main.user.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  /** Opsi anggota tim (divisi) — minim, tanpa data sensitif. */
  async options(role?: string) {
    const list = await this.prisma.main.user.findMany({
      where: { status: "AKTIF", ...(role ? { role: role as never } : {}) },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        position: true,
        department: true,
        warehouse: { select: { name: true } },
      },
      orderBy: { name: "asc" },
    });
    return list.map((u) => ({
      ...u,
      warehouseName: u.warehouse?.name ?? "-",
    }));
  }

  async get(id: number) {
    const user = await this.prisma.main.user.findUnique({ where: { id }, select: SELECT });
    if (!user) throw new NotFoundException("Pengguna tidak ditemukan");
    return user;
  }

  private assertCanAssignRole(actor: RequestUser | undefined, targetRole: string) {
    if (targetRole === Role.SUPER_ADMIN && actor?.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException("Hanya Super Admin yang dapat membuat atau menetapkan peran Super Admin.");
    }
  }

  private assertCanModifyTarget(actor: RequestUser | undefined, targetRole: string) {
    if (targetRole === Role.SUPER_ADMIN && actor?.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException("Hanya Super Admin yang dapat mengubah atau menghapus akun Super Admin.");
    }
  }

  async create(dto: CreateUserDto, actor?: RequestUser) {
    const exists = await this.prisma.main.user.findUnique({ where: { email: dto.email } });
    if (exists) throw new ConflictException("Email sudah terdaftar");
    const { password, role, ...data } = dto;
    if (!password || password.length < 8) {
      throw new BadRequestException("Kata sandi wajib diisi minimal 8 karakter.");
    }
    const rawRole = String(role ?? "SALES").trim().toUpperCase();
    this.assertCanAssignRole(actor, rawRole);
    const passwordHash = await bcrypt.hash(password, 10);

    if (isBuiltInRole(rawRole)) {
      return this.prisma.main.user.create({
        data: {
          ...data,
          role: rawRole,
          passwordHash,
        },
        select: SELECT,
      });
    }

    if (!CUSTOM_ROLE_RE.test(rawRole)) {
      throw new BadRequestException("Kode role tidak valid.");
    }

    // Kolom MySQL User.role sudah VARCHAR(64), namun Prisma Client memvalidasi enum bawaan — tulis role kustom lewat SQL terparameter dalam satu transaksi.
    return this.prisma.main.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          ...data,
          role: Role.SALES,
          passwordHash,
        },
        select: SELECT,
      });
      await tx.$executeRaw`UPDATE \`User\` SET \`role\` = ${rawRole} WHERE \`id\` = ${created.id}`;
      return { ...created, role: rawRole as Role };
    });
  }

  async update(id: number, dto: UpdateUserDto, actor?: RequestUser) {
    const target = await this.get(id);
    this.assertCanModifyTarget(actor, String(target.role));
    const { password, warehouseId, role, ...rest } = dto;
    if (password !== undefined && password.length < 8) {
      throw new BadRequestException("Kata sandi minimal 8 karakter.");
    }
    const passwordHash = password ? await bcrypt.hash(password, 10) : undefined;
    const rawRole = role !== undefined ? String(role).trim().toUpperCase() : undefined;
    if (rawRole !== undefined) {
      this.assertCanAssignRole(actor, rawRole);
    }

    if (rawRole === undefined || isBuiltInRole(rawRole)) {
      return this.prisma.main.user.update({
        where: { id },
        data: {
          ...rest,
          ...(rawRole !== undefined ? { role: rawRole } : {}),
          ...(warehouseId !== undefined ? { warehouseId } : {}),
          ...(passwordHash ? { passwordHash } : {}),
        },
        select: SELECT,
      });
    }

    if (!CUSTOM_ROLE_RE.test(rawRole)) {
      throw new BadRequestException("Kode role tidak valid.");
    }

    return this.prisma.main.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: {
          ...rest,
          ...(warehouseId !== undefined ? { warehouseId } : {}),
          ...(passwordHash ? { passwordHash } : {}),
        },
        select: SELECT,
      });
      await tx.$executeRaw`UPDATE \`User\` SET \`role\` = ${rawRole} WHERE \`id\` = ${id}`;
      return { ...updated, role: rawRole as Role };
    });
  }

  async remove(id: number, actor?: RequestUser) {
    if (actor && actor.id === id) {
      throw new BadRequestException("Tidak dapat menghapus akun sendiri.");
    }
    const user = await this.prisma.main.user.findUnique({
      where: { id },
      select: { id: true, email: true, role: true },
    });
    if (!user) throw new NotFoundException("Pengguna tidak ditemukan");
    this.assertCanModifyTarget(actor, String(user.role));

    const [leads, projects, tasks, expenses, supplierPOs, requests, createdDN, attendances, payrolls] = await Promise.all([
      this.prisma.main.lead.count({ where: { owner_id: id } }),
      this.prisma.main.project.count({ where: { picId: id } }),
      this.prisma.main.task.count({ where: { assigneeId: id } }),
      this.prisma.main.expense.count({ where: { reporterId: id } }),
      this.prisma.main.supplierPO.count({ where: { createdById: id } }),
      this.prisma.main.purchaseRequest.count({ where: { requesterId: id } }),
      this.prisma.main.deliveryNote.count({ where: { creatorId: id } }),
      this.prisma.main.attendance.count({ where: { userId: id } }),
      this.prisma.main.payrollSlip.count({ where: { userId: id } }),
    ]);
    const used = [
      { label: "lead sebagai owner", count: leads },
      { label: "project sebagai PIC", count: projects },
      { label: "tugas sebagai penanggung jawab", count: tasks },
      { label: "pengeluaran sebagai pelapor", count: expenses },
      { label: "PO supplier sebagai pembuat", count: supplierPOs },
      { label: "request pembelian sebagai pemohon", count: requests },
      { label: "surat jalan sebagai pembuat", count: createdDN },
      { label: "catatan absensi", count: attendances },
      { label: "slip gaji", count: payrolls },
    ].filter((b) => b.count > 0);
    if (used.length) {
      throw new ConflictException(
        `Pengguna masih terlibat dalam data: ${used.map((b) => `${b.count} ${b.label}`).join(", ")}. Nonaktifkan akunnya saja agar riwayat tetap utuh.`,
      );
    }

    await this.prisma.main.user.delete({ where: { id } });
    return { id, deleted: true };
  }
}
