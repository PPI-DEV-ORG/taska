import { Global, Module } from "@nestjs/common";
import { UploadModule } from "../../upload/upload.module.js";
import { LetterheadService } from "./letterhead.service.js";

@Global()
@Module({
  imports: [UploadModule],
  providers: [LetterheadService],
  exports: [LetterheadService],
})
export class LetterheadModule {}
