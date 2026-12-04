import { Controller, Get } from "@nestjs/common";
import { EntitlementsService } from "./entitlements.service.js";

/** Endpoint read-only untuk menyinkronkan daftar paket & modul aktif ke frontend. */
@Controller("entitlements")
export class EntitlementsController {
  constructor(private readonly entitlements: EntitlementsService) {}

  @Get()
  getEntitlements() {
    return this.entitlements.getSnapshot();
  }
}
