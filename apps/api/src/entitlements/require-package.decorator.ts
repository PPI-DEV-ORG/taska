import { SetMetadata } from "@nestjs/common";
import type { PackageKey } from "./packages.registry.js";

export const REQUIRED_PACKAGE_KEY = "requiredPackage";

/** Tandai controller/endpoint agar hanya bisa diakses jika paket komersial tertentu aktif di ENABLED_PACKAGES. */
export const RequirePackage = (pkg: PackageKey) => SetMetadata(REQUIRED_PACKAGE_KEY, pkg);
