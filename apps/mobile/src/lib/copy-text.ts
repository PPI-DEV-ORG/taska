import { Platform, Share } from "react-native";

export type CopyTextResult = "copied" | "shared" | "failed";

/**
 * Salin teks ke clipboard pada Web, atau buka dialog Share bawaan perangkat pada Android/iOS
 * (agar langsung jalan lewat OTA tanpa butuh modul native expo-clipboard).
 */
export async function copyOrShareText(text: string, title?: string): Promise<CopyTextResult> {
  if (!text) return "failed";

  if (Platform.OS === "web") {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      try {
        await navigator.clipboard.writeText(text);
        return "copied";
      } catch {
        // lanjut fallback execCommand
      }
    }
    if (typeof document !== "undefined") {
      try {
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.top = "-9999px";
        textArea.style.left = "-9999px";
        textArea.style.opacity = "0";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(textArea);
        if (ok) return "copied";
      } catch {
        return "failed";
      }
    }
    return "failed";
  }

  try {
    await Share.share(title ? { message: text, title } : { message: text });
    return "shared";
  } catch {
    return "failed";
  }
}
