import { Linking, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const ANDROID_DOWNLOAD_DIR_KEY = "akuntra_android_download_dir";

/** Buka URL file/dokumen secara aman di Web (tab baru) maupun Android/iOS (Linking.openURL). */
export function openExternalUrl(url: string): void {
  if (!url) return;
  if (Platform.OS === "web" && typeof window !== "undefined" && typeof window.open === "function") {
    window.open(url, "_blank");
    return;
  }
  Linking.openURL(url).catch(() => {});
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += chars[(triple >> 18) & 63];
    out += chars[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? chars[(triple >> 6) & 63] : "=";
    out += i + 2 < bytes.length ? chars[triple & 63] : "=";
  }
  return out;
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "file";
}

async function shareUri(uri: string, mimeType?: string, dialogTitle?: string): Promise<boolean> {
  const Sharing = await import("expo-sharing");
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(uri, {
    mimeType,
    dialogTitle: dialogTitle || "Simpan atau Bagikan Berkas",
  });
  return true;
}

/** Unduh file dari URL API (atau langsung pakai URI file:// lokal) lalu buka Share Sheet (simpan / cetak / kirim WA). */
export async function downloadAndShareUrl(
  url: string,
  filename: string,
  headers?: Record<string, string>,
  mimeType?: string,
): Promise<boolean> {
  if (Platform.OS === "web") return false;
  if (url.startsWith("file://")) {
    return shareUri(url, mimeType, filename);
  }
  const FileSystem = await import("expo-file-system/legacy");
  const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!dir) return false;
  const target = `${dir}${sanitizeFilename(filename)}`;
  const res = await FileSystem.downloadAsync(url, target, headers ? { headers } : undefined);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Gagal mengunduh berkas (HTTP ${res.status})`);
  }
  return shareUri(res.uri, mimeType, filename);
}

/**
 * Simpan file dari URL API langsung ke penyimpanan perangkat Android (via Storage Access Framework)
 * tanpa membuka menu Share. Pada iOS tetap membuka Share Sheet ("Save to Files").
 */
export async function saveUrlToDevice(
  url: string,
  filename: string,
  headers?: Record<string, string>,
  mimeType?: string,
): Promise<{ saved: boolean; cancelled?: boolean; filename: string }> {
  const safeName = sanitizeFilename(filename);
  if (Platform.OS === "web") {
    return { saved: false, filename: safeName };
  }
  if (Platform.OS !== "android") {
    const ok = await downloadAndShareUrl(url, safeName, headers, mimeType);
    return { saved: ok, filename: safeName };
  }

  const FileSystem = await import("expo-file-system/legacy");
  const isLocalFile = url.startsWith("file://");
  const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!isLocalFile && !dir) throw new Error("Direktori cache perangkat tidak tersedia.");

  const tempUri = isLocalFile ? url : `${dir}dl_${Date.now()}_${safeName}`;
  try {
    let readUri = tempUri;
    if (!isLocalFile) {
      const res = await FileSystem.downloadAsync(url, tempUri, headers ? { headers } : undefined);
      if (res.status < 200 || res.status >= 300) {
        throw new Error(`Gagal mengunduh berkas (HTTP ${res.status})`);
      }
      readUri = res.uri;
    }
    const base64 = await FileSystem.readAsStringAsync(readUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const resolvedMime =
      mimeType ||
      (safeName.toLowerCase().endsWith(".pdf")
        ? "application/pdf"
        : safeName.toLowerCase().endsWith(".png")
          ? "image/png"
          : /\.(jpe?g)$/i.test(safeName)
            ? "image/jpeg"
            : safeName.toLowerCase().endsWith(".xlsx")
              ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              : safeName.toLowerCase().endsWith(".docx")
                ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                : "application/octet-stream");

    const writeToSafDir = async (dirUri: string) => {
      const destUri = await FileSystem.StorageAccessFramework.createFileAsync(
        dirUri,
        safeName,
        resolvedMime,
      );
      await FileSystem.writeAsStringAsync(destUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
    };

    const cachedDirUri = await AsyncStorage.getItem(ANDROID_DOWNLOAD_DIR_KEY);
    if (cachedDirUri) {
      try {
        await writeToSafDir(cachedDirUri);
        return { saved: true, filename: safeName };
      } catch {
        // Izin folder lama mungkin sudah dicabut -> minta ulang di bawah
        await AsyncStorage.removeItem(ANDROID_DOWNLOAD_DIR_KEY).catch(() => {});
      }
    }

    const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!perm.granted || !perm.directoryUri) {
      return { saved: false, cancelled: true, filename: safeName };
    }
    await AsyncStorage.setItem(ANDROID_DOWNLOAD_DIR_KEY, perm.directoryUri).catch(() => {});
    await writeToSafDir(perm.directoryUri);
    return { saved: true, filename: safeName };
  } finally {
    if (!isLocalFile) {
      await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});
    }
  }
}

/** Simpan konten teks (CSV/HTML/DOC) ke cache perangkat native lalu buka Share Sheet. */
export async function saveAndShareTextFile(
  content: string,
  filename: string,
  mimeType = "text/csv",
): Promise<boolean> {
  if (Platform.OS === "web") return false;
  const FileSystem = await import("expo-file-system/legacy");
  const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!dir) return false;
  const target = `${dir}${sanitizeFilename(filename)}`;
  await FileSystem.writeAsStringAsync(target, content, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  return shareUri(target, mimeType, filename);
}

/** Simpan binary bytes (PDF/XLSX) ke cache privat perangkat native untuk pratinjau tanpa langsung mengunduh. */
export async function saveBytesToCache(bytes: Uint8Array, filename: string): Promise<string> {
  const FileSystem = await import("expo-file-system/legacy");
  const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!dir) throw new Error("Direktori cache perangkat tidak tersedia.");
  const target = `${dir}preview_${Date.now()}_${sanitizeFilename(filename)}`;
  await FileSystem.writeAsStringAsync(target, uint8ToBase64(bytes), {
    encoding: FileSystem.EncodingType.Base64,
  });
  return target;
}

/** Simpan binary bytes (PDF/XLSX) ke cache perangkat native lalu buka Share Sheet. */
export async function saveAndShareBytesFile(
  bytes: Uint8Array,
  filename: string,
  mimeType = "application/pdf",
): Promise<boolean> {
  if (Platform.OS === "web") return false;
  const FileSystem = await import("expo-file-system/legacy");
  const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!dir) return false;
  const target = `${dir}${sanitizeFilename(filename)}`;
  await FileSystem.writeAsStringAsync(target, uint8ToBase64(bytes), {
    encoding: FileSystem.EncodingType.Base64,
  });
  return shareUri(target, mimeType, filename);
}

/**
 * Simpan binary bytes (PDF/XLSX hasil generate POST) langsung ke folder penyimpanan Android
 * via Storage Access Framework (SAF) tanpa Share Sheet. Pada iOS tetap membuka Share Sheet.
 */
export async function saveBytesToDevice(
  bytes: Uint8Array,
  filename: string,
  mimeType = "application/pdf",
): Promise<{ saved: boolean; cancelled?: boolean; filename: string }> {
  const safeName = sanitizeFilename(filename);
  if (Platform.OS === "web") {
    return { saved: false, filename: safeName };
  }
  if (Platform.OS !== "android") {
    const ok = await saveAndShareBytesFile(bytes, safeName, mimeType);
    return { saved: ok, filename: safeName };
  }

  const FileSystem = await import("expo-file-system/legacy");
  const base64 = uint8ToBase64(bytes);

  const writeToSafDir = async (dirUri: string) => {
    const destUri = await FileSystem.StorageAccessFramework.createFileAsync(
      dirUri,
      safeName,
      mimeType,
    );
    await FileSystem.writeAsStringAsync(destUri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
  };

  const cachedDirUri = await AsyncStorage.getItem(ANDROID_DOWNLOAD_DIR_KEY);
  if (cachedDirUri) {
    try {
      await writeToSafDir(cachedDirUri);
      return { saved: true, filename: safeName };
    } catch {
      await AsyncStorage.removeItem(ANDROID_DOWNLOAD_DIR_KEY).catch(() => {});
    }
  }

  const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!perm.granted || !perm.directoryUri) {
    return { saved: false, cancelled: true, filename: safeName };
  }
  await AsyncStorage.setItem(ANDROID_DOWNLOAD_DIR_KEY, perm.directoryUri).catch(() => {});
  await writeToSafDir(perm.directoryUri);
  return { saved: true, filename: safeName };
}
