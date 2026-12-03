import { describe, it, expect, vi, beforeEach } from "vitest";
import { plainToInstance } from "class-transformer";
import { UsersService } from "./users.service.js";
import { CreateUserDto } from "./dto/user.dto.js";

describe("UsersService (custom dynamic roles)", () => {
  let service: UsersService;
  let prisma: any;

  beforeEach(() => {
    const tx = {
      user: {
        create: vi.fn().mockResolvedValue({ id: 10, email: "dev@akuntra.id", name: "Dev", role: "SALES" }),
        update: vi.fn().mockResolvedValue({ id: 5, email: "budi@akuntra.id", name: "Budi", role: "SALES" }),
      },
      $executeRaw: vi.fn().mockResolvedValue(1),
    };
    prisma = {
      main: {
        user: {
          findUnique: vi.fn(),
          create: vi.fn(),
          update: vi.fn(),
        },
        $transaction: vi.fn(async (fn: any) => fn(tx)),
        _tx: tx,
      },
    };
    service = new UsersService(prisma);
  });

  it("updates an existing user to a custom dynamic role outside Prisma Role enum", async () => {
    prisma.main.user.findUnique.mockResolvedValue({ id: 5, email: "budi@akuntra.id", role: "SALES" });

    const res = await service.update(5, { role: "SOFTWARE_ENGGINER" as any });

    expect(res.role).toBe("SOFTWARE_ENGGINER");
    expect(prisma.main._tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 5 },
        data: expect.not.objectContaining({ role: expect.anything() }),
      }),
    );
    expect(prisma.main._tx.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it("creates a new user with a custom dynamic role outside Prisma Role enum", async () => {
    prisma.main.user.findUnique.mockResolvedValue(null);

    const res = await service.create({
      email: "dev@akuntra.id",
      name: "Dev",
      password: "Password123!",
      role: "SOFTWARE_ENGGINER" as any,
    });

    expect(res.role).toBe("SOFTWARE_ENGGINER");
    expect(prisma.main._tx.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it("does not alias Software Engineer to SE (System Engineer / Pre-Sales)", () => {
    const dto = plainToInstance(CreateUserDto, {
      email: "se2@akuntra.id",
      name: "Dev",
      role: "Software Engineer",
    });
    expect(dto.role).toBe("SOFTWARE_ENGINEER");
  });
});
