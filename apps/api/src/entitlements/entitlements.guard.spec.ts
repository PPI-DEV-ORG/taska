import { ExecutionContext, ForbiddenException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { describe, expect, it } from "vitest";
import { IS_PUBLIC_KEY } from "../common/decorators/public.decorator.js";
import { PERMISSION_KEY, type PermissionMeta } from "../common/decorators/require-permission.decorator.js";
import { EntitlementsGuard } from "./entitlements.guard.js";
import { EntitlementsService } from "./entitlements.service.js";
import type { PackageKey } from "./packages.registry.js";
import { REQUIRED_PACKAGE_KEY } from "./require-package.decorator.js";

function makeService(enabledPackages?: string) {
  const config = {
    get: (key: string) => (key === "ENABLED_PACKAGES" ? enabledPackages : undefined),
  } as unknown as ConfigService;
  return new EntitlementsService(config);
}

function makeGuard(
  enabledPackages: string | undefined,
  meta: { isPublic?: boolean; requiredPkg?: PackageKey; perm?: PermissionMeta | null },
) {
  const reflector = {
    getAllAndOverride: (key: string) => {
      if (key === IS_PUBLIC_KEY) return meta.isPublic;
      if (key === REQUIRED_PACKAGE_KEY) return meta.requiredPkg;
      if (key === PERMISSION_KEY) return meta.perm;
      return undefined;
    },
  } as unknown as Reflector;
  const guard = new EntitlementsGuard(reflector, makeService(enabledPackages));
  const ctx = {
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
  return { guard, ctx };
}

describe("EntitlementsGuard", () => {
  it("allows every route when ENABLED_PACKAGES is unset (all enabled)", () => {
    const { guard, ctx } = makeGuard(undefined, { perm: { module: "stock", action: "L" } });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it("allows public, core, and licensed finance routes when ENABLED_PACKAGES=finance", () => {
    expect(makeGuard("finance", { isPublic: true }).guard.canActivate(makeGuard("finance", { isPublic: true }).ctx)).toBe(true);
    const core = makeGuard("finance", { perm: { module: "customers", action: "L" } });
    expect(core.guard.canActivate(core.ctx)).toBe(true);
    const fin = makeGuard("finance", { perm: { module: "invoices", action: "C" } });
    expect(fin.guard.canActivate(fin.ctx)).toBe(true);
    const acc = makeGuard("finance", { perm: { module: "accounting", action: "L" } });
    expect(acc.guard.canActivate(acc.ctx)).toBe(true);
  });

  it("blocks unlicensed supply_chain, products, wa_bot, and ai_chatbot routes with HTTP 403", () => {
    const stock = makeGuard("finance", { perm: { module: "stock", action: "L" } });
    expect(() => stock.guard.canActivate(stock.ctx)).toThrow(ForbiddenException);

    const products = makeGuard("finance", { perm: { module: "products", action: "L" } });
    expect(() => products.guard.canActivate(products.ctx)).toThrow(ForbiddenException);

    const wa = makeGuard("finance", { requiredPkg: "wa_bot" });
    expect(() => wa.guard.canActivate(wa.ctx)).toThrow(ForbiddenException);

    const ai = makeGuard("finance", { requiredPkg: "ai_chatbot" });
    expect(() => ai.guard.canActivate(ai.ctx)).toThrow(ForbiddenException);
  });
});
