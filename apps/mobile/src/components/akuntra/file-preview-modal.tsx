import * as React from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Download,
  ExternalLink,
  FileText,
  Printer,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { PdfWebView } from "@/components/akuntra/pdf-webview";
import { downloadAndShareUrl, openExternalUrl, saveUrlToDevice } from "@/lib/native-download";
import { apiBase, getAccess } from "@/services/api";
import { colors } from "@/tokens";

export type FilePreviewOptions = {
  url: string;
  fileName?: string | null;
  mimeType?: string | null;
  title?: string | null;
  /** Bila true, URL blob: (web) atau file:// cache sementara (native) dibersihkan saat modal ditutup. */
  revokeOnClose?: boolean;
};

type PreviewKind = "image" | "pdf" | "spreadsheet" | "docx" | "text" | "other" | "unknown";

type DocxBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "table"; rows: string[][] };

type DocxPreviewData = {
  fileName?: string;
  blocks: DocxBlock[];
  truncated?: boolean;
};

type SpreadsheetSheet = {
  name: string;
  rows: string[][];
  totalRows: number;
  totalCols: number;
  truncated: boolean;
};

type SpreadsheetPreviewData = {
  fileName?: string;
  sheets: SpreadsheetSheet[];
};

function excelColLetter(index: number): string {
  let n = index;
  let out = "";
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

function extractFileIdFromUrl(url: string): string | null {
  const m = /\/files\/(\d+)(?:[/?#]|$)/.exec(url);
  return m?.[1] ?? null;
}

type Listener = (opts: FilePreviewOptions | null) => void;
const listeners = new Set<Listener>();

/** Buka pratinjau file langsung di dalam aplikasi (gambar, PDF, teks) tanpa langsung mengunduh. */
export function openFilePreview(options: FilePreviewOptions): void {
  if (!options?.url) return;
  if (listeners.size === 0) {
    openExternalUrl(options.url);
    return;
  }
  listeners.forEach((fn) => fn(options));
}

export function closeFilePreview(): void {
  listeners.forEach((fn) => fn(null));
}

function inferKindFromMime(mime?: string | null): PreviewKind {
  const m = (mime || "").toLowerCase().split(";")[0]?.trim() || "";
  if (!m) return "unknown";
  if (m.startsWith("image/")) return "image";
  if (m === "application/pdf") return "pdf";
  if (
    m === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    m === "application/vnd.ms-excel" ||
    m === "text/csv"
  ) {
    return "spreadsheet";
  }
  if (
    m === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }
  if (m.startsWith("text/") || m === "application/json" || m === "application/xml") return "text";
  return "other";
}

function inferKindFromNameOrUrl(name?: string | null, url?: string | null): PreviewKind {
  const cleanUrlPath = (url || "").split("?")[0]?.split("#")[0] || "";
  const probe = `${name || ""} ${cleanUrlPath}`.toLowerCase();
  if (/\.(png|jpe?g|webp|gif|bmp|heic|avif)(\b|$)/.test(probe)) return "image";
  if (/\.pdf(\b|$)|\/pdf(\/|$)/.test(probe)) return "pdf";
  if (/\.(xlsx|xls|csv)(\b|$)|\/(excel|template-excel)(\/|$)/.test(probe)) return "spreadsheet";
  if (/\.docx(\b|$)/.test(probe)) return "docx";
  if (/\.(txt|json|md|log|xml|yml|yaml)(\b|$)/.test(probe)) return "text";
  if (/\.(doc|pptx?|zip|rar|7z|mp4|mov|mp3|wav)(\b|$)/.test(probe)) return "other";
  return "unknown";
}

function parseFilenameFromDisposition(header?: string | null): string | null {
  if (!header) return null;
  const utf8Match = /filename\*=UTF-8''([^;\n]+)/i.exec(header);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^"|"$/g, ""));
    } catch {
      return utf8Match[1].trim();
    }
  }
  const plainMatch = /filename="?([^";\n]+)"?/i.exec(header);
  if (plainMatch?.[1]) {
    try {
      return decodeURIComponent(plainMatch[1].trim());
    } catch {
      return plainMatch[1].trim();
    }
  }
  return null;
}

function defaultFilename(kind: PreviewKind, name?: string | null, title?: string | null): string {
  if (name && name.trim()) return name.trim();
  const base = (title || "berkas").replace(/[^a-zA-Z0-9._ -]/g, "_").trim() || "berkas";
  if (kind === "pdf") return base.endsWith(".pdf") ? base : `${base}.pdf`;
  if (kind === "image") return /\.\w+$/.test(base) ? base : `${base}.jpg`;
  if (kind === "text") return /\.\w+$/.test(base) ? base : `${base}.txt`;
  return base;
}

let cachedWebPortalNodes: { outer: HTMLDivElement; inner: HTMLDivElement } | null = null;

function getWebPortalNodes(): { outer: HTMLDivElement; inner: HTMLDivElement } | null {
  if (Platform.OS !== "web" || typeof document === "undefined") return null;
  if (!cachedWebPortalNodes) {
    const outer = document.createElement("div");
    outer.style.position = "fixed";
    outer.style.inset = "0";
    outer.style.zIndex = "99999";
    outer.style.pointerEvents = "auto";
    outer.style.display = "none";
    const inner = document.createElement("div");
    inner.style.width = "100%";
    inner.style.height = "100%";
    inner.style.display = "flex";
    outer.appendChild(inner);
    cachedWebPortalNodes = { outer, inner };
  }
  return cachedWebPortalNodes;
}

function WebZoomableImage({
  url,
  alt,
  zoom,
  onError,
}: {
  url: string;
  alt: string;
  zoom: number;
  onError: () => void;
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const dragRef = React.useRef<{
    active: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({ active: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });
  const [dragging, setDragging] = React.useState(false);

  const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (zoom <= 1 || !containerRef.current) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: containerRef.current.scrollLeft,
      scrollTop: containerRef.current.scrollTop,
    };
    setDragging(true);
  };

  const onMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !containerRef.current) return;
    e.preventDefault();
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    containerRef.current.scrollLeft = dragRef.current.scrollLeft - dx;
    containerRef.current.scrollTop = dragRef.current.scrollTop - dy;
  };

  const endDrag = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setDragging(false);
  };

  return (
    <div
      ref={containerRef}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={endDrag}
      onMouseLeave={endDrag}
      style={{
        width: "100%",
        height: "100%",
        overflow: "auto",
        display: "flex",
        alignItems: zoom === 1 ? "center" : "flex-start",
        justifyContent: zoom === 1 ? "center" : "flex-start",
        padding: 12,
        boxSizing: "border-box",
        cursor: zoom > 1 ? (dragging ? "grabbing" : "grab") : "default",
        userSelect: "none",
      }}
    >
      <img
        src={url}
        alt={alt}
        draggable={false}
        onError={onError}
        style={
          zoom === 1
            ? {
                maxWidth: "100%",
                maxHeight: "100%",
                objectFit: "contain",
                display: "block",
                margin: "auto",
              }
            : {
                width: `${zoom * 100}%`,
                height: "auto",
                maxWidth: "none",
                maxHeight: "none",
                display: "block",
                margin: "auto",
              }
        }
      />
    </div>
  );
}

export function FilePreviewHost() {
  const insets = useSafeAreaInsets();
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const [current, setCurrent] = React.useState<FilePreviewOptions | null>(null);
  const [kind, setKind] = React.useState<PreviewKind>("unknown");
  const [resolvedName, setResolvedName] = React.useState<string>("");
  const [resolvedMime, setResolvedMime] = React.useState<string | undefined>(undefined);
  const [detecting, setDetecting] = React.useState(false);
  const [textContent, setTextContent] = React.useState<string | null>(null);
  const [spreadsheet, setSpreadsheet] = React.useState<SpreadsheetPreviewData | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = React.useState(0);
  const [docxData, setDocxData] = React.useState<DocxPreviewData | null>(null);
  const [previewError, setPreviewError] = React.useState<string | null>(null);
  const [sharing, setSharing] = React.useState(false);
  const [saveMessage, setSaveMessage] = React.useState<string | null>(null);
  const [imageZoom, setImageZoom] = React.useState(1);

  const resetStateFor = React.useCallback((opts: FilePreviewOptions | null) => {
    setCurrent(opts);
    setTextContent(null);
    setSpreadsheet(null);
    setActiveSheetIdx(0);
    setDocxData(null);
    setPreviewError(null);
    setSaveMessage(null);
    setImageZoom(1);
    if (!opts?.url) {
      setKind("unknown");
      setResolvedName("");
      setResolvedMime(undefined);
      setDetecting(false);
      return;
    }
    const fromMime = inferKindFromMime(opts.mimeType);
    const initial =
      fromMime !== "unknown" ? fromMime : inferKindFromNameOrUrl(opts.fileName, opts.url);
    setKind(initial);
    setResolvedName(opts.fileName || opts.title || "Pratinjau Berkas");
    setResolvedMime(opts.mimeType || undefined);
    setDetecting(
      initial === "unknown" || initial === "text" || initial === "spreadsheet" || initial === "docx",
    );
  }, []);

  React.useEffect(() => {
    listeners.add(resetStateFor);
    return () => {
      listeners.delete(resetStateFor);
    };
  }, [resetStateFor]);

  React.useEffect(() => {
    if (!current?.url) return;

    let cancelled = false;
    const initialFromMime = inferKindFromMime(current.mimeType);
    const initialKind =
      initialFromMime !== "unknown"
        ? initialFromMime
        : inferKindFromNameOrUrl(current.fileName, current.url);

    const token = getAccess();
    const headers: Record<string, string> | undefined = token
      ? { Authorization: `Bearer ${token}` }
      : undefined;

    (async () => {
      let finalKind = initialKind;
      let finalMime = current.mimeType || undefined;
      let finalName = current.fileName || "";

      if (finalKind === "unknown") {
        try {
          const headRes = await fetch(current.url, { method: "HEAD", headers });
          if (!cancelled && headRes.ok) {
            const ct = headRes.headers.get("content-type");
            const cd = headRes.headers.get("content-disposition");
            const parsedName = parseFilenameFromDisposition(cd);
            if (parsedName && !finalName) finalName = parsedName;
            if (ct) {
              finalMime = ct.split(";")[0]?.trim();
              finalKind = inferKindFromMime(finalMime);
            }
            if (finalKind === "unknown" && finalName) {
              finalKind = inferKindFromNameOrUrl(finalName, current.url);
            }
          }
        } catch {
          // Abaikan jika server tidak mengizinkan HEAD
        }
      }

      if (finalKind === "unknown") {
        finalKind = "other";
      }

      if (cancelled) return;
      setKind(finalKind);
      setResolvedMime(finalMime);
      setResolvedName(defaultFilename(finalKind, finalName || current.fileName, current.title));

      if (finalKind === "spreadsheet") {
        const fileId = extractFileIdFromUrl(current.url);
        if (!fileId) {
          if (!cancelled) {
            setKind("other");
            setDetecting(false);
          }
          return;
        }
        try {
          const previewUrl = `${apiBase()}/files/${fileId}/spreadsheet-preview`;
          const res = await fetch(previewUrl, { headers });
          const body = (await res.json().catch(() => null)) as
            | (SpreadsheetPreviewData & { message?: string | string[] })
            | null;
          if (!res.ok) {
            const msg = Array.isArray(body?.message) ? body.message[0] : body?.message;
            throw new Error(msg || `Gagal memuat pratinjau Excel (HTTP ${res.status})`);
          }
          if (!cancelled && body && Array.isArray(body.sheets)) {
            setSpreadsheet(body);
            if (body.fileName) {
              setResolvedName(body.fileName);
            }
          }
        } catch (e) {
          if (!cancelled) {
            setPreviewError((e as Error)?.message || "Gagal memuat pratinjau spreadsheet.");
          }
        }
      }

      if (finalKind === "docx") {
        const fileId = extractFileIdFromUrl(current.url);
        if (!fileId) {
          if (!cancelled) {
            setKind("other");
            setDetecting(false);
          }
          return;
        }
        try {
          const previewUrl = `${apiBase()}/files/${fileId}/docx-preview`;
          const res = await fetch(previewUrl, { headers });
          const body = (await res.json().catch(() => null)) as
            | (DocxPreviewData & { message?: string | string[] })
            | null;
          if (!res.ok) {
            const msg = Array.isArray(body?.message) ? body.message[0] : body?.message;
            throw new Error(msg || `Gagal memuat pratinjau Word (HTTP ${res.status})`);
          }
          if (!cancelled && body && Array.isArray(body.blocks)) {
            setDocxData(body);
            if (body.fileName) {
              setResolvedName(body.fileName);
            }
          }
        } catch (e) {
          if (!cancelled) {
            setPreviewError((e as Error)?.message || "Gagal memuat pratinjau dokumen Word.");
          }
        }
      }

      if (finalKind === "text") {
        try {
          const res = await fetch(current.url, { headers });
          if (!res.ok) throw new Error(`Gagal memuat teks (HTTP ${res.status})`);
          const raw = await res.text();
          if (!cancelled) {
            setTextContent(
              raw.length > 300_000
                ? `${raw.slice(0, 300_000)}\n\n... (konten dipotong untuk pratinjau, silakan unduh untuk melihat penuh)`
                : raw,
            );
          }
        } catch (e) {
          if (!cancelled) {
            setPreviewError((e as Error)?.message || "Gagal memuat isi berkas.");
          }
        }
      }

      if (!cancelled) setDetecting(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [current]);

  const handleClose = React.useCallback(() => {
    if (current?.revokeOnClose && current.url) {
      const targetUrl = current.url;
      if (Platform.OS === "web" && targetUrl.startsWith("blob:")) {
        setTimeout(() => {
          try {
            URL.revokeObjectURL(targetUrl);
          } catch {}
        }, 1000);
      } else if (Platform.OS !== "web" && targetUrl.startsWith("file://")) {
        import("expo-file-system/legacy")
          .then((fs) => fs.deleteAsync(targetUrl, { idempotent: true }))
          .catch(() => {});
      }
    }
    resetStateFor(null);
  }, [current, resetStateFor]);

  const handleDownloadOrShare = React.useCallback(async () => {
    if (!current?.url) return;
    const filename = resolvedName || defaultFilename(kind, current.fileName, current.title);
    const token = getAccess();
    const headers = token ? { Authorization: `Bearer ${token}` } : undefined;

    if (Platform.OS === "web") {
      setSharing(true);
      try {
        if (current.url.startsWith("blob:")) {
          const a = document.createElement("a");
          a.href = current.url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          return;
        }
        const res = await fetch(current.url, { headers });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const objectUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = objectUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
      } catch {
        openExternalUrl(current.url);
      } finally {
        setSharing(false);
      }
      return;
    }

    setSharing(true);
    setSaveMessage(null);
    try {
      const result = await saveUrlToDevice(current.url, filename, headers, resolvedMime);
      if (result.saved) {
        setSaveMessage(`Tersimpan: ${result.filename}`);
      } else if (!result.cancelled) {
        openExternalUrl(current.url);
      }
    } catch (e) {
      setPreviewError((e as Error)?.message || "Gagal menyimpan berkas.");
    } finally {
      setSharing(false);
    }
  }, [current, kind, resolvedMime, resolvedName]);

  const handleShareNative = React.useCallback(async () => {
    if (!current?.url || Platform.OS === "web") return;
    const filename = resolvedName || defaultFilename(kind, current.fileName, current.title);
    const token = getAccess();
    const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
    setSharing(true);
    try {
      const ok = await downloadAndShareUrl(current.url, filename, headers, resolvedMime);
      if (!ok) {
        openExternalUrl(current.url);
      }
    } catch (e) {
      setPreviewError((e as Error)?.message || "Gagal membagikan berkas.");
    } finally {
      setSharing(false);
    }
  }, [current, kind, resolvedMime, resolvedName]);

  const handlePrint = React.useCallback(async () => {
    if (!current?.url) return;
    if (Platform.OS !== "web") {
      // Di Android/iOS tanpa expo-print: buka Share/Print Sheet sistem agar user bisa pilih layanan Print atau viewer PDF
      await handleShareNative();
      return;
    }

    setSharing(true);
    let tempObjectUrl: string | null = null;
    try {
      let targetUrl = current.url;
      if (!targetUrl.startsWith("blob:")) {
        const token = getAccess();
        const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
        const res = await fetch(targetUrl, { headers });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        tempObjectUrl = URL.createObjectURL(new Blob([blob], { type: resolvedMime || "application/pdf" }));
        targetUrl = tempObjectUrl;
      }

      const iframe = document.createElement("iframe");
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      iframe.src = targetUrl;
      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          openExternalUrl(targetUrl);
        }
        setTimeout(() => {
          iframe.remove();
          if (tempObjectUrl) {
            try {
              URL.revokeObjectURL(tempObjectUrl);
            } catch {}
          }
        }, 60_000);
      };
      document.body.appendChild(iframe);
    } catch {
      openExternalUrl(current.url);
    } finally {
      setSharing(false);
    }
  }, [current, handleShareNative, resolvedMime]);

  // Di Web, gunakan dua lapis container (outer -> inner):
  // React 19 mendelegasikan event portal di `inner`, lalu `outer` menghentikan
  // propagasi native ke `document` agar Dialog di bawahnya (mis. Detail File) tidak ikut tertutup.
  React.useEffect(() => {
    const nodes = getWebPortalNodes();
    if (!nodes) return;
    const { outer } = nodes;
    if (!current) {
      outer.style.display = "none";
      return;
    }
    if (!outer.parentNode) {
      document.body.appendChild(outer);
    }
    outer.style.display = "flex";

    const stopEvent = (e: Event) => {
      e.stopPropagation();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        handleClose();
      }
    };
    outer.addEventListener("pointerdown", stopEvent);
    outer.addEventListener("mousedown", stopEvent);
    outer.addEventListener("touchstart", stopEvent);
    outer.addEventListener("click", stopEvent);
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      outer.removeEventListener("pointerdown", stopEvent);
      outer.removeEventListener("mousedown", stopEvent);
      outer.removeEventListener("touchstart", stopEvent);
      outer.removeEventListener("click", stopEvent);
      window.removeEventListener("keydown", onKeyDown, true);
      outer.style.display = "none";
    };
  }, [current, handleClose]);

  if (!current) return null;

  const topPad = Platform.OS === "web" ? 12 : Math.max(insets.top, 12);
  const bottomPad = Platform.OS === "web" ? 12 : Math.max(insets.bottom, 12);

  const modalInner = (
    <View
      className={
        Platform.OS === "web"
          ? "flex-1 bg-black/70 items-center justify-center p-4"
          : "flex-1 bg-background"
      }
      style={Platform.OS === "web" ? { width: "100%", height: "100%" } : undefined}
    >
      <View
        className={
          Platform.OS === "web"
            ? "w-full max-w-5xl h-[90vh] rounded-xl overflow-hidden bg-background border border-border shadow-2xl"
            : "flex-1 w-full bg-background"
        }
      >
          {/* Header */}
          <View
            style={{ paddingTop: topPad }}
            className="flex-row items-center justify-between gap-2 px-3 pb-2.5 border-b border-border bg-card"
          >
            <View className="flex-1 min-w-0">
              <Text
                numberOfLines={1}
                ellipsizeMode="middle"
                className="text-sm font-semibold text-foreground"
              >
                {resolvedName || current.title || "Pratinjau Berkas"}
              </Text>
              {resolvedMime ? (
                <Text numberOfLines={1} className="text-[11px] text-muted-foreground">
                  {resolvedMime}
                </Text>
              ) : null}
            </View>

            <View className="flex-row items-center gap-1.5 shrink-0">
              {kind === "image" && !previewError ? (
                <>
                  <Pressable
                    onPress={() => setImageZoom((z) => Math.max(1, Math.round((z - 0.5) * 10) / 10))}
                    className="p-2 rounded-lg bg-muted/60 active:bg-muted"
                    accessibilityLabel="Perkecil gambar"
                  >
                    <ZoomOut size={16} color={colors.text} />
                  </Pressable>
                  <Pressable
                    onPress={() => setImageZoom((z) => Math.min(3, Math.round((z + 0.5) * 10) / 10))}
                    className="p-2 rounded-lg bg-muted/60 active:bg-muted"
                    accessibilityLabel="Perbesar gambar"
                  >
                    <ZoomIn size={16} color={colors.text} />
                  </Pressable>
                </>
              ) : null}

              {kind === "pdf" && !previewError ? (
                <Button
                  size="sm"
                  variant="outline"
                  onPress={handlePrint}
                  disabled={sharing}
                  className="h-8 px-2.5"
                >
                  <Printer size={14} color={colors.text} />
                  <Text className="text-xs font-medium text-foreground">Cetak</Text>
                </Button>
              ) : null}

              <Button
                size="sm"
                variant="outline"
                onPress={handleDownloadOrShare}
                disabled={sharing}
                className="h-8 px-2.5"
              >
                <Download size={14} color={colors.text} />
                <Text className="text-xs font-medium text-foreground">
                  {sharing ? "Memproses..." : "Unduh"}
                </Text>
              </Button>

              {Platform.OS === "web" ? (
                <Pressable
                  onPress={() => openExternalUrl(current.url)}
                  className="p-2 rounded-lg bg-muted/60 active:bg-muted"
                  accessibilityLabel="Buka di tab baru"
                >
                  <ExternalLink size={16} color={colors.text} />
                </Pressable>
              ) : (
                <Pressable
                  onPress={handleShareNative}
                  disabled={sharing}
                  className="p-2 rounded-lg bg-muted/60 active:bg-muted"
                  accessibilityLabel="Bagikan berkas"
                >
                  <Share2 size={16} color={colors.text} />
                </Pressable>
              )}

              <Pressable
                onPress={handleClose}
                className="p-2 rounded-lg bg-muted/60 active:bg-muted"
                accessibilityLabel="Tutup pratinjau"
              >
                <X size={18} color={colors.text} />
              </Pressable>
            </View>
          </View>

          {/* Notifikasi tersimpan */}
          {saveMessage ? (
            <View className="px-3 py-2 bg-success/15 border-b border-success/30 flex-row items-center justify-between gap-2">
              <Text numberOfLines={1} className="text-xs font-medium text-success flex-1">
                ✓ {saveMessage}
              </Text>
              <Pressable onPress={() => setSaveMessage(null)} className="px-1">
                <X size={14} color={colors.success} />
              </Pressable>
            </View>
          ) : null}

          {/* Body */}
          <View style={{ flex: 1, minHeight: 0, paddingBottom: bottomPad }} className="bg-muted/30">
            {detecting ? (
              <View className="flex-1 items-center justify-center gap-2 p-6">
                <ActivityIndicator size="large" color={colors.primary} />
                <Text className="text-xs text-muted-foreground">Memuat pratinjau berkas...</Text>
              </View>
            ) : previewError ? (
              <View className="flex-1 items-center justify-center gap-3 p-6">
                <View className="size-14 rounded-2xl bg-danger/10 items-center justify-center">
                  <FileText size={28} color={colors.danger} />
                </View>
                <Text className="text-sm font-semibold text-foreground text-center">
                  Pratinjau tidak dapat ditampilkan
                </Text>
                <Text className="text-xs text-muted-foreground text-center max-w-xs">
                  {previewError}
                </Text>
                <Button onPress={handleDownloadOrShare} disabled={sharing} className="mt-1">
                  <Download size={15} color="#fff" />
                  <Text className="text-xs text-white font-semibold">
                    {sharing ? "Menyiapkan..." : "Simpan / Buka di Aplikasi Lain"}
                  </Text>
                </Button>
              </View>
            ) : kind === "image" ? (
              Platform.OS === "web" ? (
                <WebZoomableImage
                  url={current.url}
                  alt={resolvedName || "Pratinjau gambar"}
                  zoom={imageZoom}
                  onError={() => setPreviewError("Gagal memuat gambar.")}
                />
              ) : (
                <ScrollView
                  style={{ flex: 1 }}
                  contentContainerStyle={{ flexGrow: 1 }}
                  nestedScrollEnabled
                >
                  <ScrollView
                    horizontal
                    contentContainerStyle={{
                      flexGrow: 1,
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 12,
                    }}
                    nestedScrollEnabled
                  >
                    <Image
                      source={{
                        uri: current.url,
                        headers: getAccess() ? { Authorization: `Bearer ${getAccess()}` } : undefined,
                      }}
                      contentFit="contain"
                      style={{
                        width: Math.max(winWidth - 24, 280) * imageZoom,
                        height: Math.max(winHeight * 0.72, 360) * imageZoom,
                      }}
                      onError={() => setPreviewError("Gagal memuat gambar.")}
                    />
                  </ScrollView>
                </ScrollView>
              )
            ) : kind === "pdf" ? (
              <PdfWebView
                key={current.url}
                url={current.url}
                title={resolvedName}
                onError={(msg) => setPreviewError(msg)}
              />
            ) : kind === "spreadsheet" && spreadsheet ? (
              (() => {
                const activeSheet = spreadsheet.sheets[activeSheetIdx] ?? spreadsheet.sheets[0];
                if (!activeSheet || activeSheet.rows.length === 0) {
                  return (
                    <View className="flex-1 items-center justify-center p-6">
                      <Text className="text-xs text-muted-foreground">Sheet ini kosong.</Text>
                    </View>
                  );
                }
                const colCount = activeSheet.totalCols || activeSheet.rows[0]?.length || 1;
                return (
                  <View style={{ flex: 1 }}>
                    <View className="flex-row items-center justify-between gap-2 px-3 py-2 border-b border-border bg-card">
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 6, alignItems: "center" }}
                      >
                        {spreadsheet.sheets.map((s, idx) => {
                          const selected = idx === activeSheetIdx;
                          return (
                            <Pressable
                              key={`${s.name}-${idx}`}
                              onPress={() => setActiveSheetIdx(idx)}
                              className={
                                selected
                                  ? "px-3 py-1 rounded-md bg-primary"
                                  : "px-3 py-1 rounded-md bg-muted/60"
                              }
                            >
                              <Text
                                className={
                                  selected
                                    ? "text-xs font-semibold text-white"
                                    : "text-xs font-medium text-foreground"
                                }
                              >
                                {s.name}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                      <Text className="text-[11px] text-muted-foreground shrink-0">
                        {activeSheet.totalRows} baris · {colCount} kolom
                        {activeSheet.truncated ? " (maks 500)" : ""}
                      </Text>
                    </View>

                    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 10 }}>
                      <ScrollView horizontal showsHorizontalScrollIndicator>
                        <View className="border border-border rounded-lg overflow-hidden bg-card">
                          {/* Header huruf kolom A, B, C... */}
                          <View className="flex-row border-b border-border bg-muted/60">
                            <View className="w-11 px-2 py-1.5 border-r border-border items-center justify-center">
                              <Text className="text-[11px] font-semibold text-muted-foreground">#</Text>
                            </View>
                            {Array.from({ length: colCount }).map((_, cIdx) => (
                              <View
                                key={`col-${cIdx}`}
                                style={{ width: 150 }}
                                className="px-2.5 py-1.5 border-r border-border/70"
                              >
                                <Text className="text-[11px] font-semibold text-muted-foreground">
                                  {excelColLetter(cIdx)}
                                </Text>
                              </View>
                            ))}
                          </View>

                          {activeSheet.rows.map((row, rIdx) => (
                            <View
                              key={`row-${rIdx}`}
                              className={
                                rIdx === 0
                                  ? "flex-row border-b border-border bg-primary/5"
                                  : rIdx % 2 === 1
                                    ? "flex-row border-b border-border/60 bg-card"
                                    : "flex-row border-b border-border/60 bg-muted/20"
                              }
                            >
                              <View className="w-11 px-2 py-1.5 border-r border-border items-center justify-center bg-muted/30">
                                <Text className="text-[11px] text-muted-foreground">{rIdx + 1}</Text>
                              </View>
                              {Array.from({ length: colCount }).map((_, cIdx) => (
                                <View
                                  key={`cell-${rIdx}-${cIdx}`}
                                  style={{ width: 150 }}
                                  className="px-2.5 py-1.5 border-r border-border/50 justify-center"
                                >
                                  <Text
                                    selectable
                                    numberOfLines={3}
                                    className={
                                      rIdx === 0
                                        ? "text-xs font-semibold text-foreground"
                                        : "text-xs text-foreground"
                                    }
                                  >
                                    {row[cIdx] ?? ""}
                                  </Text>
                                </View>
                              ))}
                            </View>
                          ))}
                        </View>
                      </ScrollView>
                    </ScrollView>
                  </View>
                );
              })()
            ) : kind === "docx" && docxData ? (
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, alignItems: "center" }}>
                <View className="w-full max-w-3xl bg-card border border-border rounded-xl p-5 gap-3">
                  {docxData.blocks.length === 0 ? (
                    <Text className="text-xs text-muted-foreground text-center py-6">
                      Dokumen tidak berisi teks yang dapat ditampilkan.
                    </Text>
                  ) : (
                    docxData.blocks.map((block, idx) => {
                      if (block.type === "heading") {
                        return (
                          <Text key={`b-${idx}`} selectable className="text-base font-bold text-foreground mt-1">
                            {block.text}
                          </Text>
                        );
                      }
                      if (block.type === "paragraph") {
                        return (
                          <Text key={`b-${idx}`} selectable className="text-xs text-foreground leading-5">
                            {block.text}
                          </Text>
                        );
                      }
                      return (
                        <ScrollView key={`b-${idx}`} horizontal showsHorizontalScrollIndicator>
                          <View className="border border-border rounded-lg overflow-hidden my-1">
                            {block.rows.map((row, rIdx) => (
                              <View
                                key={`r-${rIdx}`}
                                className={
                                  rIdx === 0
                                    ? "flex-row border-b border-border bg-muted/50"
                                    : "flex-row border-b border-border/60 bg-card"
                                }
                              >
                                {row.map((cell, cIdx) => (
                                  <View
                                    key={`c-${cIdx}`}
                                    style={{ minWidth: 110, maxWidth: 260 }}
                                    className="px-2.5 py-1.5 border-r border-border/50"
                                  >
                                    <Text
                                      selectable
                                      className={
                                        rIdx === 0
                                          ? "text-xs font-semibold text-foreground"
                                          : "text-xs text-foreground"
                                      }
                                    >
                                      {cell}
                                    </Text>
                                  </View>
                                ))}
                              </View>
                            ))}
                          </View>
                        </ScrollView>
                      );
                    })
                  )}
                  {docxData.truncated ? (
                    <Text className="text-[11px] text-muted-foreground text-center pt-2">
                      Sebagian isi dipotong untuk pratinjau. Unduh dokumen untuk melihat lengkap.
                    </Text>
                  ) : null}
                </View>
              </ScrollView>
            ) : kind === "text" ? (
              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={{ padding: 16 }}
              >
                <View className="bg-card border border-border rounded-xl p-4">
                  <Text selectable className="font-mono text-xs text-foreground leading-5">
                    {textContent ?? ""}
                  </Text>
                </View>
              </ScrollView>
            ) : (
              <View className="flex-1 items-center justify-center gap-3 p-6">
                <View className="size-14 rounded-2xl bg-primary/10 items-center justify-center">
                  <FileText size={28} color={colors.primary} />
                </View>
                <Text className="text-sm font-semibold text-foreground text-center">
                  {resolvedName || "Berkas Lampiran"}
                </Text>
                <Text className="text-xs text-muted-foreground text-center max-w-xs">
                  Format berkas ini tidak mendukung pratinjau langsung. Anda dapat menyimpan atau membukanya di aplikasi lain.
                </Text>
                <Button onPress={handleDownloadOrShare} disabled={sharing} className="mt-1">
                  <Download size={15} color="#fff" />
                  <Text className="text-xs text-white font-semibold">
                    {sharing ? "Menyiapkan..." : "Simpan / Buka di Aplikasi Lain"}
                  </Text>
                </Button>
              </View>
            )}
          </View>
        </View>
      </View>
  );

  if (Platform.OS === "web" && typeof document !== "undefined") {
    const nodes = getWebPortalNodes();
    if (!nodes) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createPortal } = require("react-dom") as {
      createPortal: (children: React.ReactNode, container: Element) => React.ReactPortal;
    };
    return createPortal(modalInner, nodes.inner);
  }

  return (
    <Modal
      visible
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={handleClose}
    >
      {modalInner}
    </Modal>
  );
}
