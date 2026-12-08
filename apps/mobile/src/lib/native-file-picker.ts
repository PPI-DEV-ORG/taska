import { File, Paths } from "expo-file-system";

export type PickedNativeFile = {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
};

const EXT_TO_MIME: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  md: "text/markdown",
  markdown: "text/markdown",
  txt: "text/plain",
  zip: "application/zip",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  mp4: "video/mp4",
  mkv: "video/x-matroska",
  mov: "video/quicktime",
  avi: "video/x-msvideo",
};

const MIME_TO_EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "text/csv": "csv",
  "application/csv": "csv",
  "text/markdown": "md",
  "text/x-markdown": "md",
  "text/plain": "txt",
  "application/zip": "zip",
  "application/x-zip-compressed": "zip",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/heif": "heif",
  "video/mp4": "mp4",
  "video/x-matroska": "mkv",
  "video/quicktime": "mov",
  "video/x-msvideo": "avi",
};

export function inferMimeTypeFromName(name: string): string {
  const dotIdx = name.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === name.length - 1) return "application/octet-stream";
  const ext = name.slice(dotIdx + 1).toLowerCase();
  return EXT_TO_MIME[ext] || "application/octet-stream";
}

export function inferExtensionFromMimeType(mimeType?: string | null): string {
  if (!mimeType) return "";
  const clean = mimeType.split(";")[0]?.trim().toLowerCase() || "";
  return MIME_TO_EXT[clean] || "";
}

function hasKnownExtension(name: string): boolean {
  const dotIdx = name.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === name.length - 1) return false;
  const ext = name.slice(dotIdx + 1).toLowerCase();
  return Boolean(EXT_TO_MIME[ext]);
}

async function detectExtensionFromMagicBytes(file: File): Promise<string> {
  try {
    const handle = file.open();
    try {
      const head = await handle.readBytes(12);
      if (head.length >= 4 && head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) {
        return "pdf";
      }
      if (head.length >= 4 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) {
        return "png";
      }
      if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
        return "jpg";
      }
      if (
        head.length >= 12 &&
        head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 &&
        head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50
      ) {
        return "webp";
      }
      if (head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) {
        return "zip";
      }
    } finally {
      handle.close();
    }
  } catch {
    // Abaikan jika SAF stream tidak mendukung readBytes
  }
  return "";
}

function sanitizeFilename(raw: string, fallbackIndex: number): string {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {}
  const base = decoded.split(/[\\/]/).pop()?.trim() || `file-${Date.now()}-${fallbackIndex}`;
  return base.replace(/[^\w.\- ()]/g, "_");
}

function ensureLocalUri(picked: File, safeName: string, index: number): string {
  if (!picked.uri.startsWith("content://")) {
    return picked.uri;
  }
  // Android SAF content:// URI bisa gagal dibaca FormData saat staged; salin ke cache lokal.
  try {
    const dest = new File(Paths.cache, `upload-${Date.now()}-${index}-${safeName}`);
    picked.copy(dest);
    return dest.uri;
  } catch {
    return picked.uri;
  }
}

export async function pickNativeDocuments(options?: {
  multiple?: boolean;
  mimeTypes?: string | string[];
}): Promise<PickedNativeFile[]> {
  const mimeTypes = options?.mimeTypes ?? "*/*";
  const pickedResult = options?.multiple
    ? await File.pickFileAsync({ multipleFiles: true, mimeTypes })
    : await File.pickFileAsync({ multipleFiles: false, mimeTypes });

  if (pickedResult.canceled || !pickedResult.result) {
    return [];
  }

  const list = Array.isArray(pickedResult.result)
    ? pickedResult.result
    : [pickedResult.result];

  return Promise.all(list.map(async (file, idx) => {
    const rawName = file.name || file.uri.split("/").pop() || `file-${Date.now()}-${idx}`;
    let name = sanitizeFilename(rawName, idx);
    let mimeType = file.type && file.type.trim() ? file.type.trim() : "";

    // Android SAF (Downloads/Recent/Documents) sering mengembalikan nama tanpa ekstensi seperti "document_1000282705".
    if (!hasKnownExtension(name)) {
      const extFromMime = inferExtensionFromMimeType(mimeType);
      const inferredExt = extFromMime || (await detectExtensionFromMagicBytes(file));
      if (inferredExt) {
        name = `${name}.${inferredExt}`;
        if (!mimeType || mimeType === "application/octet-stream") {
          mimeType = EXT_TO_MIME[inferredExt] || mimeType;
        }
      }
    }

    if (!mimeType) {
      mimeType = inferMimeTypeFromName(name);
    }

    const uri = ensureLocalUri(file, name, idx);
    return {
      uri,
      name,
      size: typeof file.size === "number" ? file.size : 0,
      mimeType,
    };
  }));
}
