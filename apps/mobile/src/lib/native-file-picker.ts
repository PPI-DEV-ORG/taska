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

export function inferMimeTypeFromName(name: string): string {
  const ext = (name.split(".").pop() || "").toLowerCase();
  return EXT_TO_MIME[ext] || "application/octet-stream";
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

  return list.map((file, idx) => {
    const rawName = file.name || file.uri.split("/").pop() || `file-${Date.now()}-${idx}`;
    const name = sanitizeFilename(rawName, idx);
    const mimeType = file.type && file.type.trim() ? file.type : inferMimeTypeFromName(name);
    const uri = ensureLocalUri(file, name, idx);
    return {
      uri,
      name,
      size: typeof file.size === "number" ? file.size : 0,
      mimeType,
    };
  });
}
