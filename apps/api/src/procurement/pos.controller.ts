import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { IsOptional, IsString } from "class-validator";
import { PosService } from "./pos.service.js";
import { PoDto, PoListQuery, ShipmentDto } from "./dto.js";
import { Require } from "../common/decorators/require-permission.decorator.js";
import { CurrentUser, type RequestUser } from "../common/decorators/current-user.decorator.js";

class PoStatusDto {
  @IsString()
  status!: string;

  /** Akun kas/bank sumber pembayaran saat PO ditandai Lunas (default: CASH_DEFAULT). */
  @IsOptional() @IsString()
  paidAccountCode?: string;
}

@Controller("supplier-pos")
export class PosController {
  constructor(private readonly service: PosService) {}

  @Get()
  @Require("procurement", "L")
  list(@Query() q: PoListQuery) {
    return this.service.list(q);
  }

  @Get("suggest-number")
  @Require("procurement", "L")
  suggestNumber() {
    return this.service.suggestNumber();
  }

  @Get("template-excel")
  @Require("procurement", "L")
  async downloadTemplateExcel(
    @Query("nomor") nomor: string | undefined,
    @Query("supplier") supplier: string | undefined,
    @Query("signer") signer: string | undefined,
    @CurrentUser() user: RequestUser,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.service.exportTemplateExcel({
      nomor,
      supplier,
      signer: signer || user?.name,
    });
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Length", buffer.length);
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(filename)}"`);
    res.end(buffer);
  }

  @Get(":id/excel")
  @Require("procurement", "L")
  async downloadExcel(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: RequestUser,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.service.exportExcel(id, user?.name);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Length", buffer.length);
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(filename)}"`);
    res.end(buffer);
  }

  @Get(":id/pdf")
  @Require("procurement", "L")
  async downloadPdf(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: RequestUser,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.service.exportPdf(id, user?.name);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Length", buffer.length);
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(filename)}"`);
    res.end(buffer);
  }

  @Get(":id")
  @Require("procurement", "L")
  get(@Param("id", ParseIntPipe) id: number) {
    return this.service.get(id);
  }

  @Post()
  @Require("procurement", "C")
  create(@Body() dto: PoDto, @CurrentUser() user: RequestUser) {
    return this.service.create(dto, user);
  }

  @Patch(":id")
  @Require("procurement", "U")
  update(@Param("id", ParseIntPipe) id: number, @Body() dto: PoDto, @CurrentUser() user: RequestUser) {
    return this.service.update(id, dto, user);
  }

  @Post(":id/status")
  @Require("procurement", "U")
  setStatus(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: PoStatusDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.setStatus(id, dto.status, user, dto.paidAccountCode);
  }

  @Post(":id/shipment")
  @Require("procurement", "U")
  setShipment(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: ShipmentDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.setShipment(id, dto, user);
  }

  @Post(":id/ready")
  @Require("procurement", "U")
  declareReady(@Param("id", ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.service.declareReady(id, user);
  }

  @Post(":id/cancel")
  @Require("procurement", "U")
  cancel(@Param("id", ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.service.cancel(id, user);
  }

  @Delete(":id")
  @Require("procurement", "U")
  remove(@Param("id", ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.service.remove(id, user);
  }
}
