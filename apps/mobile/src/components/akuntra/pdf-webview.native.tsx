import * as React from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { Text } from "@/components/ui/text";
import { getAccess } from "@/services/api";
import { colors } from "@/tokens";

export type PdfWebViewProps = {
  url: string;
  title?: string;
  onError?: (message: string) => void;
};

const PDF_JS_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0, user-scalable=yes" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; min-height: 100%; background: #e5e7eb; font-family: -apple-system, BlinkMacSystemFont, sans-serif; }
    #toolbar {
      position: sticky; top: 0; z-index: 10;
      display: flex; align-items: center; justify-content: space-between;
      padding: 8px 12px; background: #1f2937; color: #f9fafb; font-size: 13px;
    }
    #toolbar .btns { display: flex; gap: 6px; align-items: center; }
    #toolbar button {
      background: #374151; color: #fff; border: none; border-radius: 6px;
      padding: 5px 10px; font-size: 13px; font-weight: 600;
    }
    #toolbar button:active { background: #4b5563; }
    #status { padding: 24px 16px; text-align: center; color: #374151; font-size: 14px; }
    #pages { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 10px 8px 24px; }
    canvas { background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,0.18); max-width: 100%; height: auto; display: block; }
  </style>
</head>
<body>
  <div id="toolbar" style="display:none;">
    <span id="pageInfo">Halaman 0</span>
    <div class="btns">
      <button id="zoomOut">-</button>
      <span id="zoomLabel">100%</span>
      <button id="zoomIn">+</button>
    </div>
  </div>
  <div id="status">Memuat dokumen PDF...</div>
  <div id="pages"></div>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"
    onerror="window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({type:'error',message:'Gagal memuat viewer PDF. Periksa koneksi internet.'}))"></script>
  <script>
    (function() {
      var chunks = [];
      var pdfDoc = null;
      var scale = 1.0;
      var rendering = false;

      function post(obj) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify(obj));
        }
      }

      function base64ToUint8Array(b64) {
        var raw = atob(b64);
        var len = raw.length;
        var bytes = new Uint8Array(len);
        for (var i = 0; i < len; i++) bytes[i] = raw.charCodeAt(i);
        return bytes;
      }

      function renderAllPages() {
        if (!pdfDoc || rendering) return;
        rendering = true;
        var container = document.getElementById('pages');
        container.innerHTML = '';
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var containerW = Math.max(window.innerWidth - 16, 280);
        document.getElementById('zoomLabel').textContent = Math.round(scale * 100) + '%';

        var chain = Promise.resolve();
        for (var p = 1; p <= pdfDoc.numPages; p++) {
          (function(pageNum) {
            chain = chain.then(function() {
              return pdfDoc.getPage(pageNum).then(function(page) {
                var baseVp = page.getViewport({ scale: 1 });
                var fitScale = (containerW / baseVp.width) * scale;
                var vp = page.getViewport({ scale: fitScale * dpr });
                var canvas = document.createElement('canvas');
                canvas.width = Math.floor(vp.width);
                canvas.height = Math.floor(vp.height);
                canvas.style.width = Math.floor(vp.width / dpr) + 'px';
                canvas.style.height = Math.floor(vp.height / dpr) + 'px';
                container.appendChild(canvas);
                var ctx = canvas.getContext('2d');
                return page.render({ canvasContext: ctx, viewport: vp }).promise;
              });
            });
          })(p);
        }
        chain.then(function() {
          rendering = false;
          document.getElementById('status').style.display = 'none';
          document.getElementById('toolbar').style.display = 'flex';
          document.getElementById('pageInfo').textContent = pdfDoc.numPages + ' halaman';
          post({ type: 'rendered', pages: pdfDoc.numPages });
        }).catch(function(err) {
          rendering = false;
          post({ type: 'error', message: (err && err.message) || 'Gagal merender PDF' });
        });
      }

      document.getElementById('zoomIn').addEventListener('click', function() {
        if (scale < 2.5) { scale = Math.round((scale + 0.25) * 100) / 100; renderAllPages(); }
      });
      document.getElementById('zoomOut').addEventListener('click', function() {
        if (scale > 0.5) { scale = Math.round((scale - 0.25) * 100) / 100; renderAllPages(); }
      });

      window.__akuntraReceiveChunk = function(chunk) {
        chunks.push(chunk);
      };

      window.__akuntraFinishPdf = function() {
        if (!window.pdfjsLib) {
          post({ type: 'error', message: 'Viewer PDF tidak tersedia (offline).' });
          return;
        }
        try {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc =
            'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
          var b64 = chunks.join('');
          chunks = [];
          var data = base64ToUint8Array(b64);
          window.pdfjsLib.getDocument({ data: data }).promise.then(function(doc) {
            pdfDoc = doc;
            renderAllPages();
          }).catch(function(err) {
            post({ type: 'error', message: (err && err.message) || 'File PDF tidak valid atau rusak.' });
          });
        } catch (err) {
          post({ type: 'error', message: (err && err.message) || 'Gagal memproses PDF.' });
        }
      };

      window.addEventListener('load', function() {
        post({ type: 'ready' });
      });
    })();
  </script>
</body>
</html>`;

export function PdfWebView({ url, onError }: PdfWebViewProps) {
  const webViewRef = React.useRef<React.ComponentRef<typeof WebView>>(null);
  const [prevUrl, setPrevUrl] = React.useState(url);
  const [loading, setLoading] = React.useState(true);
  const [base64Data, setBase64Data] = React.useState<string | null>(null);
  const [webViewReady, setWebViewReady] = React.useState(false);
  if (prevUrl !== url) {
    setPrevUrl(url);
    setLoading(true);
    setBase64Data(null);
    setWebViewReady(false);
  }
  const injectedRef = React.useRef(false);
  const onErrorRef = React.useRef(onError);
  React.useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const isAndroid = Platform.OS === "android";

  // Pada Android, unduh PDF ke cache privat aplikasi (tidak masuk folder Download HP)
  // lalu kirim ke WebView lokal secara bertahap agar tidak terkena batas ukuran Binder.
  React.useEffect(() => {
    injectedRef.current = false;
    if (!isAndroid || !url) return;
    let cancelled = false;
    let tempUri: string | null = null;

    (async () => {
      try {
        const FileSystem = await import("expo-file-system/legacy");
        let readUri = url;
        if (!url.startsWith("file://")) {
          const dir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
          if (!dir) throw new Error("Direktori cache perangkat tidak tersedia.");
          tempUri = `${dir}akuntra_preview_${Date.now()}.pdf`;
          const token = getAccess();
          const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
          const res = await FileSystem.downloadAsync(url, tempUri, headers ? { headers } : undefined);
          if (cancelled) return;
          if (res.status < 200 || res.status >= 300) {
            throw new Error(`Gagal memuat PDF (HTTP ${res.status})`);
          }
          readUri = res.uri;
        }
        const info = await FileSystem.getInfoAsync(readUri);
        if (info.exists && typeof info.size === "number" && info.size > 10 * 1024 * 1024) {
          throw new Error("Ukuran PDF melebihi 10 MB untuk pratinjau langsung. Gunakan tombol Unduh atau Buka di aplikasi PDF.");
        }
        const b64 = await FileSystem.readAsStringAsync(readUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        if (!cancelled) {
          setBase64Data(b64);
        }
      } catch (e) {
        if (!cancelled) {
          setLoading(false);
          onErrorRef.current?.((e as Error)?.message || "Gagal memuat dokumen PDF.");
        }
      } finally {
        if (tempUri) {
          import("expo-file-system/legacy")
            .then((fs) => fs.deleteAsync(tempUri!, { idempotent: true }))
            .catch(() => {});
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAndroid, url]);

  React.useEffect(() => {
    if (!isAndroid || !webViewReady || !base64Data || injectedRef.current) return;
    injectedRef.current = true;
    const wv = webViewRef.current;
    if (!wv) return;

    const CHUNK_SIZE = 200_000;
    for (let i = 0; i < base64Data.length; i += CHUNK_SIZE) {
      const slice = base64Data.slice(i, i + CHUNK_SIZE);
      wv.injectJavaScript(`window.__akuntraReceiveChunk(${JSON.stringify(slice)}); true;`);
    }
    wv.injectJavaScript("window.__akuntraFinishPdf(); true;");
  }, [isAndroid, webViewReady, base64Data]);

  const handleMessage = React.useCallback((event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as { type?: string; message?: string };
      if (msg.type === "ready") {
        setWebViewReady(true);
      } else if (msg.type === "rendered") {
        setLoading(false);
      } else if (msg.type === "error") {
        setLoading(false);
        onErrorRef.current?.(msg.message || "Gagal menampilkan PDF.");
      }
    } catch {
      // Abaikan pesan non-JSON dari WebView
    }
  }, []);

  if (!isAndroid) {
    const token = getAccess();
    const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
    return (
      <View style={{ flex: 1, width: "100%", height: "100%" }}>
        <WebView
          source={{ uri: url, headers }}
          style={{ flex: 1, backgroundColor: "#e5e7eb" }}
          onLoadEnd={() => setLoading(false)}
          onError={() => {
            setLoading(false);
            onErrorRef.current?.("Gagal memuat dokumen PDF.");
          }}
        />
        {loading ? (
          <View
            style={{
              position: "absolute",
              inset: 0,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(255,255,255,0.75)",
            }}
          >
            <ActivityIndicator size="large" color={colors.primary} />
            <Text className="text-xs text-muted-foreground mt-2">Memuat dokumen PDF...</Text>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, width: "100%", height: "100%" }}>
      <WebView
        ref={webViewRef}
        originWhitelist={["*"]}
        source={{ html: PDF_JS_HTML, baseUrl: "https://cdnjs.cloudflare.com" }}
        javaScriptEnabled
        domStorageEnabled
        onMessage={handleMessage}
        onError={() => {
          setLoading(false);
          onErrorRef.current?.("Gagal memuat viewer PDF.");
        }}
        style={{ flex: 1, backgroundColor: "#e5e7eb" }}
      />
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
