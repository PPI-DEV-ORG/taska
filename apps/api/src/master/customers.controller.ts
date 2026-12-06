import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from "@nestjs/common";
import { CustomersService } from "./customers.service.js";
import { CustomerContactDto, CustomerDto, ListQuery } from "./dto.js";
import { Require } from "../common/decorators/require-permission.decorator.js";

@Controller("customers")
export class CustomersController {
  constructor(private readonly service: CustomersService) {}

  @Get()
  @Require("customers", "L")
  list(@Query() q: ListQuery) {
    return this.service.list(q);
  }

  @Get("options")
  @Require("customers", "L")
  options() {
    return this.service.options();
  }

  @Get(":id")
  @Require("customers", "L")
  get(@Param("id", ParseIntPipe) id: number) {
    return this.service.get(id);
  }

  @Post()
  @Require("customers", "C")
  create(@Body() dto: CustomerDto) {
    return this.service.create(dto);
  }

  @Patch(":id")
  @Require("customers", "U")
  update(@Param("id", ParseIntPipe) id: number, @Body() dto: CustomerDto) {
    return this.service.update(id, dto);
  }

  @Delete(":id")
  @Require("customers", "U")
  remove(@Param("id", ParseIntPipe) id: number) {
    return this.service.remove(id);
  }

  @Get(":id/contacts")
  @Require("customers", "L")
  listContacts(@Param("id", ParseIntPipe) id: number) {
    return this.service.listContacts(id);
  }

  @Post(":id/contacts")
  @Require("customers", "C")
  addContact(@Param("id", ParseIntPipe) id: number, @Body() dto: CustomerContactDto) {
    return this.service.addContact(id, dto);
  }

  @Patch(":id/contacts/:contactId")
  @Require("customers", "U")
  updateContact(
    @Param("id", ParseIntPipe) id: number,
    @Param("contactId", ParseIntPipe) contactId: number,
    @Body() dto: CustomerContactDto,
  ) {
    return this.service.updateContact(id, contactId, dto);
  }

  @Delete(":id/contacts/:contactId")
  @Require("customers", "U")
  removeContact(
    @Param("id", ParseIntPipe) id: number,
    @Param("contactId", ParseIntPipe) contactId: number,
  ) {
    return this.service.removeContact(id, contactId);
  }
}
