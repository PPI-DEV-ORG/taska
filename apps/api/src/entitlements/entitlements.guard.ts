import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { IS_PUBLIC_KEY } from "../common/decorators/public.decorator.js";
import { PERMISSION_KEY, type PermissionMeta } from "../common/decorators/require-permission.decorator.js";
import { EntitlementsService } from "./entitlements.service.js";
import { MODULE_TO_PACKAGE, PACKAGE_DEFINITIONS, type PackageKey } from "./packages.registry.js";
import { REQUIRED_PACKAGE_KEY } from "./require-package.decorator.js";

@Injectable()
export class EntitlementsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly entitlements: EntitlementsService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    // Fast-path O(1): instalasi dengan ENABLED_PACKAGES=all/kosong tidak terpengaruh sama sekali.
    if (this.entitlements.isAllEnabled()) return true;

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requiredPkg = this.reflector.getAllAndOverride<PackageKey | undefined>(REQUIRED_PACKAGE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (requiredPkg) {
      if (!this.entitlements.isEnabled(requiredPkg)) {
        const label = PACKAGE_DEFINITIONS[requiredPkg]?.label ?? requiredPkg;
        throw new ForbiddenException({
          code: "MODULE_NOT_LICENSED",
          package: requiredPkg,
          message: `Modul "${label}" tidak aktif pada paket langganan Anda.`,
        });
      }
      return true;
    }

    const perm = this.reflector.getAllAndOverride<PermissionMeta | null | undefined>(PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!perm?.module) return true;

    const pkg = MODULE_TO_PACKAGE[perm.module];
    if (!pkg || pkg === "core") return true;

    if (!this.entitlements.isEnabled(pkg)) {
      const label = PACKAGE_DEFINITIONS[pkg]?.label ?? pkg;
      throw new ForbiddenException({
        code: "MODULE_NOT_LICENSED",
        package: pkg,
        module: perm.module,
        message: `Modul "${label}" tidak aktif pada paket langganan Anda.`,
      });
    }

    return true;
  }
}
