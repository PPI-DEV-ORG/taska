import {
  Injectable,
  Logger,
  UnauthorizedException,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService, type JwtSignOptions } from "@nestjs/jwt";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service.js";
import { AuditService } from "../audit/audit.service.js";
import type { RequestUser } from "../common/decorators/current-user.decorator.js";

const MAX_ATTEMPTS = 5;
const MAX_IP_ATTEMPTS = 15;
const WINDOW_MS = 15 * 60 * 1000;

type RateEntry = { count: number; firstAt: number };

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly attempts = new Map<string, RateEntry>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  private ttlMs(ttl: string): number {
    const m = /^(\d+)\s*(s|m|h|d)?$/.exec(ttl.trim());
    if (!m) return 7 * 24 * 3600 * 1000;
    const n = Number(m[1]);
    const unit = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2] ?? "h"] ?? 3600000;
    return n * unit;
  }

  private hash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private checkRate(key: string, ipKey?: string) {
    const now = Date.now();
    const entry = this.attempts.get(key);
    if (entry && now - entry.firstAt <= WINDOW_MS && entry.count >= MAX_ATTEMPTS) {
      throw new HttpException(
        "Terlalu banyak percobaan login gagal untuk akun ini. Coba lagi dalam 15 menit",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (ipKey) {
      const ipEntry = this.attempts.get(ipKey);
      if (ipEntry && now - ipEntry.firstAt <= WINDOW_MS && ipEntry.count >= MAX_IP_ATTEMPTS) {
        throw new HttpException(
          "Terlalu banyak percobaan login gagal dari perangkat/jaringan ini. Coba lagi dalam 15 menit",
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  private fail(key: string, ipKey?: string) {
    const now = Date.now();
    const bump = (k: string) => {
      const entry = this.attempts.get(k);
      if (!entry || now - entry.firstAt > WINDOW_MS) {
        this.attempts.set(k, { count: 1, firstAt: now });
      } else {
        entry.count += 1;
      }
    };
    bump(key);
    if (ipKey) bump(ipKey);
  }

  private clearRate(key: string) {
    this.attempts.delete(key);
  }

  private async issueTokens(user: { id: number; email: string; name: string; role: string }) {
    const accessTtl = this.config.get<string>("JWT_ACCESS_TTL") ?? "1h";
    const refreshTtl = this.config.get<string>("JWT_REFRESH_TTL") ?? "7d";

    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email, name: user.name, role: user.role },
      { expiresIn: accessTtl as JwtSignOptions["expiresIn"] },
    );

    const refreshToken = randomBytes(48).toString("hex");
    await this.prisma.main.refreshToken.create({
      data: {
        tokenHash: this.hash(refreshToken),
        userId: user.id,
        expiresAt: new Date(Date.now() + this.ttlMs(refreshTtl)),
      },
    });

    return { accessToken, refreshToken };
  }

  async login(email: string, password: string, meta: { ip?: string; userAgent?: string }) {
    const normEmail = String(email || "").trim().toLowerCase();
    const key = `${normEmail}|${meta.ip ?? "-"}`;
    const ipKey = meta.ip ? `ip:${meta.ip}` : undefined;
    this.checkRate(key, ipKey);

    const user = await this.prisma.main.user.findUnique({ where: { email: normEmail } });
    const ok = user && user.status === "AKTIF" && (await bcrypt.compare(password, user.passwordHash));

    if (!ok) {
      this.fail(key, ipKey);
      throw new UnauthorizedException("Email atau password salah");
    }
    this.clearRate(key);

    const tokens = await this.issueTokens(user);
    await this.prisma.main.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log({
      actor: { id: user.id, email: user.email, name: user.name, role: user.role },
      action: "LOGIN",
      entityType: "user",
      entityId: user.id,
    });

    const { passwordHash: _ignored, ...safe } = user;
    const avatar = await this.prisma.main.file.findFirst({
      where: { refType: "user-avatar", refId: String(user.id) },
      orderBy: { id: "desc" },
    });
    return { ...tokens, user: { ...safe, avatarFileId: avatar?.id ?? null, lastLoginAt: new Date() } };
  }

  async refresh(rawToken: string, _meta: { ip?: string; userAgent?: string }) {
    const tokenHash = this.hash(rawToken);
    const stored = await this.prisma.main.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedException("Sesi berakhir. Silakan login ulang");
    }
    if (stored.user.status !== "AKTIF") {
      throw new UnauthorizedException("Akun tidak aktif");
    }

    // rotasi: token lama dicabut, token baru diterbitkan
    await this.prisma.main.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    const tokens = await this.issueTokens(stored.user);
    return { ...tokens, user: { id: stored.user.id, email: stored.user.email, name: stored.user.name, role: stored.user.role } };
  }

  async logout(rawToken: string, meta: { ip?: string; userAgent?: string }) {
    const tokenHash = this.hash(rawToken);
    const stored = await this.prisma.main.refreshToken.findUnique({ where: { tokenHash } });
    if (stored && !stored.revokedAt) {
      await this.prisma.main.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date(), ip: meta.ip, userAgent: meta.userAgent },
      });
    }
    return { ok: true };
  }

  async me(user: RequestUser) {
    const [row, avatar] = await Promise.all([
      this.prisma.main.user.findUnique({
        where: { id: user.id },
        select: {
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
          lastLoginAt: true,
        },
      }),
      this.prisma.main.file.findFirst({
        where: { refType: "user-avatar", refId: String(user.id) },
        orderBy: { id: "desc" },
      }),
    ]);
    if (!row) throw new UnauthorizedException();
    return { ...row, avatarFileId: avatar?.id ?? null };
  }

  async updateMe(
    user: RequestUser,
    dto: {
      name?: string;
      phone?: string;
      bankName?: string;
      bankAccountNo?: string;
      bankAccountName?: string;
      avatarFileId?: number;
    },
  ) {
    if (
      dto.name?.trim() ||
      dto.phone !== undefined ||
      dto.bankName !== undefined ||
      dto.bankAccountNo !== undefined ||
      dto.bankAccountName !== undefined
    ) {
      await this.prisma.main.user.update({
        where: { id: user.id },
        data: {
          ...(dto.name?.trim() ? { name: dto.name.trim() } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
          ...(dto.bankName !== undefined ? { bankName: dto.bankName.trim() || null } : {}),
          ...(dto.bankAccountNo !== undefined ? { bankAccountNo: dto.bankAccountNo.trim() || null } : {}),
          ...(dto.bankAccountName !== undefined ? { bankAccountName: dto.bankAccountName.trim() || null } : {}),
        },
      });
    }
    if (dto.avatarFileId) {
      const targetFile = await this.prisma.main.file.findUnique({
        where: { id: dto.avatarFileId },
        select: { id: true, uploadedById: true },
      });
      if (targetFile && (targetFile.uploadedById === user.id || user.role === "SUPER_ADMIN")) {
        await this.prisma.main.file
          .update({
            where: { id: dto.avatarFileId },
            data: { refType: "user-avatar", refId: String(user.id) },
          })
          .catch(() => {});
      }
    }
    return this.me(user);
  }

  async changePassword(user: RequestUser, oldPassword: string, newPassword: string) {
    const row = await this.prisma.main.user.findUnique({ where: { id: user.id } });
    if (!row) throw new UnauthorizedException("Pengguna tidak ditemukan");
    const valid = await bcrypt.compare(oldPassword, row.passwordHash);
    if (!valid) {
      throw new HttpException("Password lama tidak sesuai", HttpStatus.BAD_REQUEST);
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.main.$transaction([
      this.prisma.main.user.update({
        where: { id: user.id },
        data: { passwordHash },
      }),
      this.prisma.main.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { ok: true };
  }

  /** Bersihkan entri rate limit (untuk test). */
  resetRateLimit() {
    this.attempts.clear();
  }
}
