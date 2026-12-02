import * as React from "react";
import { ActivityIndicator, Platform, Pressable, Text, View } from "react-native";

const CHUNK_RELOAD_KEY = "akuntra_chunk_reload_at";
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

function isChunkLoadError(error: unknown): boolean {
  const msg =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? `${error.name} ${error.message}`
        : String((error as { message?: unknown })?.message ?? "");
  return /loading module .* failed|loading chunk|chunkloaderror|failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module/i.test(
    msg,
  );
}

/** Reload otomatis 1x saat chunk JS lama sudah dihapus pasca-deploy, dengan cooldown agar tidak infinite loop saat offline. */
function tryAutoReloadForChunkError(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  try {
    const last = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || "0");
    const now = Date.now();
    if (now - last < CHUNK_RELOAD_COOLDOWN_MS) return false;
    window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
  } catch {
    // Jika sessionStorage diblokir (private mode), tetap reload sekali via fallback UI.
    return false;
  }
  window.location.reload();
  return true;
}

type State = {
  hasError: boolean;
  isChunkError: boolean;
  reloading: boolean;
  message: string;
};

export class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, isChunkError: false, reloading: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    const chunkErr = isChunkLoadError(error);
    return {
      hasError: true,
      isChunkError: chunkErr,
      reloading: false,
      message: error?.message || "Terjadi kesalahan tak terduga pada aplikasi.",
    };
  }

  private handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    if (isChunkLoadError(event.reason)) {
      if (tryAutoReloadForChunkError()) {
        event.preventDefault();
      }
    }
  };

  componentDidMount() {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.addEventListener("unhandledrejection", this.handleUnhandledRejection);
    }
  }

  componentWillUnmount() {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.removeEventListener("unhandledrejection", this.handleUnhandledRejection);
    }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[AppErrorBoundary]", error, info?.componentStack);
    if (isChunkLoadError(error) && tryAutoReloadForChunkError()) {
      this.setState({ reloading: true });
    }
  }

  private handleReload = () => {
    this.setState({ hasError: false, isChunkError: false, reloading: false, message: "" });
    if (Platform.OS === "web" && typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
      } catch {}
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.state.reloading) {
      return (
        <View className="flex-1 items-center justify-center bg-background p-6 gap-3">
          <ActivityIndicator size="large" />
          <Text className="text-sm font-medium text-muted-foreground">
            Memuat versi terbaru aplikasi...
          </Text>
        </View>
      );
    }

    return (
      <View className="flex-1 items-center justify-center bg-background p-6">
        <View className="w-full max-w-md rounded-2xl border border-border bg-card p-6 gap-3">
          <Text className="text-lg font-bold text-foreground">
            {this.state.isChunkError ? "Aplikasi Baru Saja Diperbarui" : "Terjadi Kesalahan Tampilan"}
          </Text>
          <Text className="text-sm text-muted-foreground">
            {this.state.isChunkError
              ? "Versi terbaru aplikasi sudah tersedia atau koneksi sedang terganggu. Muat ulang halaman untuk melanjutkan."
              : "Aplikasi mengalami gangguan saat menampilkan halaman ini. Data Anda tetap aman."}
          </Text>
          {this.state.message && !this.state.isChunkError ? (
            <View className="rounded-lg bg-muted p-3">
              <Text className="text-xs text-muted-foreground" numberOfLines={4}>
                {this.state.message}
              </Text>
            </View>
          ) : null}
          <Pressable
            onPress={this.handleReload}
            className="mt-2 items-center justify-center rounded-xl bg-primary py-3 px-4"
          >
            <Text className="text-sm font-semibold text-primary-foreground">Muat Ulang Aplikasi</Text>
          </Pressable>
        </View>
      </View>
    );
  }
}
