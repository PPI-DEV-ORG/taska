import * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { Text } from "@/components/ui/text";
import { getAccess } from "@/services/api";
import { colors } from "@/tokens";

export type PdfWebViewProps = {
  url: string;
  title?: string;
  onError?: (message: string) => void;
};

type PdfJsLib = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: { data: Uint8Array }) => {
    promise: Promise<{
      numPages: number;
      getPage: (n: number) => Promise<{
        getViewport: (opts: { scale: number }) => { width: number; height: number };
        render: (opts: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => {
          promise: Promise<void>;
        };
      }>;
    }>;
  };
};

declare global {
  interface Window {
    pdfjsLib?: PdfJsLib;
  }
}

function isMobileBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

let pdfJsLoadPromise: Promise<PdfJsLib> | null = null;
function loadPdfJs(): Promise<PdfJsLib> {
  if (typeof window !== "undefined" && window.pdfjsLib) {
    return Promise.resolve(window.pdfjsLib);
  }
  if (!pdfJsLoadPromise) {
    pdfJsLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
      script.async = true;
      script.onload = () => {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc =
            "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
          resolve(window.pdfjsLib);
        } else {
          reject(new Error("Viewer PDF tidak tersedia."));
        }
      };
      script.onerror = () => {
        pdfJsLoadPromise = null;
        reject(new Error("Gagal memuat viewer PDF. Periksa koneksi internet."));
      };
      document.head.appendChild(script);
    });
  }
  return pdfJsLoadPromise;
}

export function PdfWebView({ url, title, onError }: PdfWebViewProps) {
  const [prevUrl, setPrevUrl] = React.useState(url);
  const [blobUrl, setBlobUrl] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [pageCount, setPageCount] = React.useState<number>(0);
  if (prevUrl !== url) {
    setPrevUrl(url);
    setLoading(true);
    setBlobUrl(null);
    setPageCount(0);
  }
  const canvasHostRef = React.useRef<HTMLDivElement | null>(null);
  const onErrorRef = React.useRef(onError);
  const mobile = React.useMemo(() => isMobileBrowser(), []);

  React.useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  React.useEffect(() => {
    if (!url) return;
    let cancelled = false;
    let createdObjectUrl: string | null = null;

    (async () => {
      try {
        const token = getAccess();
        const headers: Record<string, string> | undefined = token
          ? { Authorization: `Bearer ${token}` }
          : undefined;
        const res = await fetch(url, { headers });
        if (!res.ok) {
          throw new Error(`Gagal memuat PDF (HTTP ${res.status})`);
        }
        const buf = await res.arrayBuffer();
        if (cancelled) return;

        if (!mobile) {
          // Blob URL bersifat same-origin sehingga tidak diblokir X-Frame-Options: SAMEORIGIN dari API.
          const blob = new Blob([buf], { type: "application/pdf" });
          createdObjectUrl = URL.createObjectURL(blob);
          setBlobUrl(createdObjectUrl);
          setLoading(false);
          return;
        }

        // Pada browser mobile (Chrome Android), <iframe> tidak punya PDF viewer bawaan -> render via PDF.js canvas.
        const pdfjs = await loadPdfJs();
        if (cancelled) return;
        const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
        if (cancelled) return;
        setPageCount(doc.numPages);

        const host = canvasHostRef.current;
        if (host) {
          host.innerHTML = "";
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const containerW = Math.max(host.clientWidth - 16, 280);
          for (let p = 1; p <= doc.numPages; p++) {
            if (cancelled) return;
            const page = await doc.getPage(p);
            const baseVp = page.getViewport({ scale: 1 });
            const fitScale = containerW / baseVp.width;
            const vp = page.getViewport({ scale: fitScale * dpr });
            const canvas = document.createElement("canvas");
            canvas.width = Math.floor(vp.width);
            canvas.height = Math.floor(vp.height);
            canvas.style.width = `${Math.floor(vp.width / dpr)}px`;
            canvas.style.height = `${Math.floor(vp.height / dpr)}px`;
            canvas.style.backgroundColor = "#fff";
            canvas.style.boxShadow = "0 1px 4px rgba(0,0,0,0.16)";
            canvas.style.display = "block";
            canvas.style.margin = "0 auto 10px";
            host.appendChild(canvas);
            const ctx = canvas.getContext("2d");
            if (ctx) {
              await page.render({ canvasContext: ctx, viewport: vp }).promise;
            }
          }
        }
        if (!cancelled) setLoading(false);
      } catch (e) {
        if (!cancelled) {
          setLoading(false);
          onErrorRef.current?.((e as Error)?.message || "Gagal memuat dokumen PDF.");
        }
      }
    })();

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [url, mobile]);

  return (
    <View style={{ flex: 1, width: "100%", height: "100%", position: "relative", backgroundColor: "#e5e7eb" }}>
      {mobile ? (
        <div
          style={{
            width: "100%",
            height: "100%",
            overflowY: "auto",
            padding: "10px 8px 24px",
            boxSizing: "border-box",
          }}
        >
          {pageCount > 0 ? (
            <div style={{ textAlign: "center", fontSize: 12, color: "#4b5563", marginBottom: 8 }}>
              {pageCount} halaman
            </div>
          ) : null}
          <div ref={canvasHostRef} style={{ width: "100%" }} />
        </div>
      ) : blobUrl ? (
        <iframe
          src={blobUrl}
          title={title || "Pratinjau PDF"}
          style={{
            width: "100%",
            height: "100%",
            border: "none",
            backgroundColor: "#f3f4f6",
          }}
        />
      ) : null}

      {loading ? (
        <View
          style={{
            position: "absolute",
            inset: 0,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(255,255,255,0.82)",
          }}
        >
          <ActivityIndicator size="large" color={colors.primary} />
          <Text className="text-xs text-muted-foreground mt-2">Memuat dokumen PDF...</Text>
        </View>
      ) : null}
    </View>
  );
}
