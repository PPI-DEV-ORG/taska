import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from "@nestjs/common";
import { IsOptional, IsString } from "class-validator";
import { UsersService } from "./users.service.js";
import { CreateUserDto, UpdateUserDto } from "./dto/user.dto.js";
import { Require } from "../common/decorators/require-permission.decorator.js";
import { CurrentUser, type RequestUser } from "../common/decorators/current-user.decorator.js";
import { PageQuery } from "../common/dto/page-query.js";

class UserQuery extends PageQuery {
  @IsOptional() @IsString()
  role?: string;

  @IsOptional() @IsString()
  status?: string;
}

@Controller("users")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Require("users", "L")
  list(@Query() q: UserQuery) {
    return this.users.list(q);
  }

  /** Pilihan anggota tim survey/proyek (hanya data minim). */
  @Get("options")
  options(@Query("role") role?: string) {
    return this.users.options(role);
  }

  @Get(":id")
  @Require("users", "L")
  get(@Param("id", ParseIntPipe) id: number) {
    return this.users.get(id);
  }

  @Post()
  @Require("users", "C")
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: RequestUser) {
    return this.users.create(dto, actor);
  }

  @Patch(":id")
  @Require("users", "U")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: RequestUser,
  ) {
    return this.users.update(id, dto, actor);
  }

  @Delete(":id")
  @Require("users", "U")
  remove(@Param("id", ParseIntPipe) id: number, @CurrentUser() actor: RequestUser) {
    return this.users.remove(id, actor);
  }
}
