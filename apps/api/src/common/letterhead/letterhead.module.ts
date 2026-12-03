import { Global, Module } from "@nestjs/common";
import { SettingsModule } from "../../settings/settings.module.js";
import { UploadModule } from "../../upload/upload.module.js";
import { LetterheadService } from "./letterhead.service.js";

@Global()
@Module({
  imports: [SettingsModule, UploadModule],
  providers: [LetterheadService],
  exports: [LetterheadService],
})
export class LetterheadModule {}
