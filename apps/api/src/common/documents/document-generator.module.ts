import { Module } from "@nestjs/common";
import { SettingsModule } from "../../settings/settings.module.js";
import { DocumentNumberModule } from "../../document-number/document-number.module.js";
import { DocumentGeneratorController } from "./document-generator.controller.js";

@Module({
  imports: [SettingsModule, DocumentNumberModule],
  controllers: [DocumentGeneratorController],
})
export class DocumentGeneratorModule {}
