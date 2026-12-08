import { Transform } from "class-transformer";
import { IsEmail, IsIn, IsInt, IsOptional, IsString, MinLength } from "class-validator";
import { Role } from "../../generated/prisma/client.js";
import { getDynamicRoles } from "../../rbac/permissions.js";

function normalizeRole(value: unknown) {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  const v = trimmed.toUpperCase().replace(/[\s-]+/g, "_");
  // Prioritaskan role dinamis (termasuk role kustom yang dibuat Super Admin)
  const dyn = getDynamicRoles();
  const matchedDyn = dyn.find(
    (r) =>
      r.code.toUpperCase() === v ||
      r.name.trim().toLowerCase() === trimmed.toLowerCase() ||
      r.name.trim().toUpperCase().replace(/[\s-]+/g, "_") === v,
  );
  if (matchedDyn) return matchedDyn.code;
  if (v === "SUPERADMIN" || v === "SUPER_ADMIN") return Role.SUPER_ADMIN;
  if (v === "ADMIN") return Role.ADMIN;
  if (v === "BOS" || v === "ADMIN_/_BOS") return Role.BOS;
  if (v === "SALES") return Role.SALES;
  if (v === "PM" || v === "PROJECT_MANAGER") return Role.PM;
  if (v === "TEKNISI" || v === "TECHNICIAN") return Role.TEKNISI;
  if (v === "PROCUREMENT" || v === "PURCHASING") return Role.PROCUREMENT;
  if (v === "FINANCE" || v === "KEUANGAN") return Role.FINANCE;
  if (v === "GUDANG" || v === "WAREHOUSE") return Role.GUDANG;
  if (v === "SE" || v === "SYSTEM_ENGINEER" || v === "SYSTEM_ENGINEER_/_PRESALES" || v === "PRESALES" || v === "PRE_SALES") return Role.SE;
  if (v === "HR" || v === "HRD" || v === "HUMAN_RESOURCE" || v === "HUMAN_RESOURCES" || v === "HR_/_PERSONALIA") return Role.HR;
  if (v === "AUDITOR") return Role.AUDITOR;
  if (v === "LEGAL") return Role.LEGAL;
  return v;
}

function normalizeActiveStatus(value: unknown) {
  if (typeof value !== "string") return value;
  const v = value.toUpperCase().trim().replace(/[\s\-]/g, "_");
  if (v === "AKTIF" || v === "ACTIVE") return "AKTIF";
  if (v === "NONAKTIF" || v === "NON_AKTIF" || v === "INACTIVE") return "NONAKTIF";
  return v;
}

export class CreateUserDto {
  @IsEmail()
  email!: string;

  @IsString({ message: "Kata sandi wajib diisi" })
  @MinLength(8, { message: "Kata sandi minimal 8 karakter" })
  password!: string;

  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional() @IsString()
  phone?: string;

  @IsOptional() @IsString()
  position?: string;

  @IsOptional() @IsString()
  department?: string;

  @IsOptional() @IsString()
  bankName?: string;

  @IsOptional() @IsString()
  bankAccountNo?: string;

  @IsOptional() @IsString()
  bankAccountName?: string;

  @Transform(({ value }) => normalizeRole(value))
  @IsOptional() @IsString()
  role?: Role;

  @Transform(({ value }) => normalizeActiveStatus(value))
  @IsOptional() @IsIn(["AKTIF", "NONAKTIF"])
  status?: "AKTIF" | "NONAKTIF";

  @IsOptional() @IsInt()
  warehouseId?: number;
}

export class UpdateUserDto {
  @IsOptional() @IsEmail()
  email?: string;

  @IsOptional() @IsString() @MinLength(1)
  name?: string;

  @IsOptional() @IsString()
  phone?: string;

  @IsOptional() @IsString()
  position?: string;

  @IsOptional() @IsString()
  department?: string;

  @IsOptional() @IsString()
  bankName?: string | null;

  @IsOptional() @IsString()
  bankAccountNo?: string | null;

  @IsOptional() @IsString()
  bankAccountName?: string | null;

  @Transform(({ value }) => normalizeRole(value))
  @IsOptional() @IsString()
  role?: Role;

  @Transform(({ value }) => normalizeActiveStatus(value))
  @IsOptional() @IsIn(["AKTIF", "NONAKTIF"])
  status?: "AKTIF" | "NONAKTIF";

  @IsOptional() @IsInt()
  warehouseId?: number | null;

  @IsOptional()
  @IsString()
  @MinLength(8, { message: "Kata sandi minimal 8 karakter" })
  password?: string;
}
