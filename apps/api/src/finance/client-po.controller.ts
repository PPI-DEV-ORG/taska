import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Put, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { ClientPoService } from "./client-po.service.js";
import { ClientPoDirectSettlementDto, ClientPoDto, FinanceListQuery } from "./dto.js";
import { Require } from "../common/decorators/require-permission.decorator.js";
import { CurrentUser, type RequestUser } from "../common/decorators/current-user.decorator.js";

@Controller("client-po")
export class ClientPoController {
  constructor(private readonly service: ClientPoService) {}

  @Get()
  @Require("poClient", "L")
  list(@Query() q: FinanceListQuery) {
    return this.service.list(q);
  }

  @Get("suggest-number")
  @Require("poClient", "L")
  suggestNumber() {
    return this.service.suggestNumber();
  }

  @Get("template-excel")
  @Require("poClient", "L")
  async downloadTemplateExcel(
    @Query("nomor") nomor: string | undefined,
    @Query("customer") customer: string | undefined,
    @Query("signer") signer: string | undefined,
    @CurrentUser() user: RequestUser,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.service.exportTemplateExcel({
      nomor,
      customer,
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
  @Require("poClient", "L")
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
  @Require("poClient", "L")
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
  @Require("poClient", "L")
  get(@Param("id", ParseIntPipe) id: number) {
    return this.service.get(id);
  }

  @Post()
  @Require("poClient", "C")
  create(@Body() dto: ClientPoDto, @CurrentUser() user: RequestUser) {
    return this.service.create(dto, user);
  }

  @Put(":id")
  @Require("poClient", "U")
  update(@Param("id", ParseIntPipe) id: number, @Body() dto: ClientPoDto, @CurrentUser() user: RequestUser) {
    return this.service.update(id, dto, user);
  }

  @Patch(":id")
  @Require("poClient", "U")
  patch(@Param("id", ParseIntPipe) id: number, @Body() dto: ClientPoDto, @CurrentUser() user: RequestUser) {
    return this.service.update(id, dto, user);
  }

  @Post(":id/direct-settlement")
  @Require("financeOut", "U")
  directSettlement(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: ClientPoDirectSettlementDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.directSettlement(id, dto, user);
  }

  @Delete(":id")
  @Require("poClient", "U")
  remove(@Param("id", ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    return this.service.remove(id, user);
  }
}
